import {behaviors} from './behaviors.js';
import {items,slots,skills,statuses,rules} from './catalog.js';
import {distance,unit,wallHit,circleHit} from '../enemies/geometry.js';

export class FixedClock {
  constructor(){this.remainder=0;}
  advance(seconds,step){
    this.remainder+=Math.max(0,Math.min(seconds,.25));
    while(this.remainder+1e-10>=rules.step){this.remainder-=rules.step;step(rules.step);}
  }
}
export function initialize(actor,base,loadout={}){
  actor.base={...base};actor.bonuses={};actor.hp=base.hp;actor.radius=base.radius;
  Object.assign(actor,{gear:{},pools:{},cooldowns:{},effects:{},shield:0,shieldTime:0,shieldSkill:null,stagger:0,deadTime:0,
    gearCharge:{},runTraits:{},gearTraits:{},modifyRunSkill:null,action:null,dash:null,invulnerable:false,dodging:false,armor:base.armor||0,passiveTime:0,marked:null,aim:{x:1,y:0}});
  configure(actor,loadout);
  return actor;
}
// Derive all effective values afresh. Keep inactive pools and cooldowns in reserve.
export function configure(a,next){
  const seen=new Set(),stats={...a.base},grants=structuredClone(a.template?.resources||{}),bindings={...a.template?.bindings};
  for(const modifier of Object.values(a.bonuses))for(const [key,value] of Object.entries(modifier))stats[key]=(stats[key]||0)+value;
  for(const [slot,id] of Object.entries(next)){
    if(!Object.hasOwn(slots,slot))return false;
    if(!id)continue;
    const item=items[id];
    if(!item||item.slot!==slots[slot]||seen.has(id))return false;
    seen.add(id);
    for(const [key,v] of Object.entries(item.stats||{}))stats[key]=(stats[key]||0)+v;
    Object.assign(bindings,item.bindings);
    if(item.skill)bindings[slot]=item.skill;
    for(const [key,p] of Object.entries(item.resources||{})){
      const old=grants[key]||{};
      grants[key]={max:Math.max(old.max||0,p.max),regen:Math.max(old.regen||0,p.regen||0),start:p.start};
    }
  }
  for(const id of seen)for(const [key,v] of Object.entries(items[id].regen||{}))if(grants[key])grants[key].regen+=v;
  const traits=Object.fromEntries([...seen].filter(id=>items[id].trait).map(id=>[items[id].trait,true]));
  if(grants.ammo&&(traits.pierce||a.runTraits?.pierce)){
    grants.ammo.max=Math.max(1,grants.ammo.max-2);grants.ammo.start=Math.min(grants.ammo.start,grants.ammo.max);
  }
  a.gearTraits=traits;
  for(const key of Object.keys(a.gearCharge||{}))if(!hasTrait(a,key))delete a.gearCharge[key];
  for(const [key,g] of Object.entries(grants))a.pools[key]=Math.min(g.max,a.pools[key]??g.start);
  if(a.action&&!Object.values(bindings).includes(a.action.id))a.action=null;
  if(a.dash&&next.mobility!==a.gear.mobility)a.dash=null;
  if(a.shieldSkill&&!Object.values(bindings).includes(a.shieldSkill)){a.shield=0;a.shieldTime=0;a.shieldSkill=null;}
  if(next.optic!==a.gear.optic)a.marked=null;
  a.gear={...next};a.grants=grants;a.bindings=bindings;a.stats=stats;a.hp=Math.min(a.hp,stats.hp);
  return true;
}
// Stable source keys allow a formation or bond provider to replace its own contribution.
export function setBonuses(a,source,values){
  if(!source||!a.base)return false;
  if(values&&Object.entries(values).some(([k,v])=>!['hp','power','speed','defense'].includes(k)||!Number.isFinite(v)))return false;
  const next={...a.bonuses};if(values)next[source]={...values};else delete next[source];
  const sum=Object.values(next).reduce((hp,v)=>hp+(v.hp||0),a.base.hp);
  if(sum<=0)return false;
  a.bonuses=next;return configure(a,a.gear);
}
export function armorLevel(a){return Math.max(a.armor||0,a.action?.spec.armor||0,a.reactionArmor?.()||0);}
export function heal(a,amount){
  if(a.hp<=0)return 0;
  const before=a.hp;a.hp=Math.min(a.stats.hp,a.hp+Math.max(0,amount));return a.hp-before;
}
export function shapeHit(shape,origin,u,target){
  const dx=target.x-origin.x,dy=target.y-origin.y,r=target.radius||0;
  const forward=dx*u.x+dy*u.y,side=Math.abs(dx*u.y-dy*u.x);
  if(shape.shape==='rect')return Math.hypot(Math.max(-forward,forward-shape.range,0),Math.max(0,side-shape.width/2))<=r;
  const d=Math.hypot(dx,dy);
  if(d>shape.range+r)return false;
  if(shape.shape!=='sector'||d<=r)return true;
  const half=shape.angle/2,theta=Math.atan2(side,forward);
  if(theta<=half)return true;
  const along=Math.min(shape.range,Math.max(0,d*Math.cos(theta-half)));
  return Math.hypot(forward-along*Math.cos(half),side-along*Math.sin(half))<=r;
}
function direction(a,p){
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||distance(a,p)<.001)return {...(a.aim||{x:1,y:0})};
  return unit(a,p);
}
const hasTrait=(a,key)=>!!(a.gearTraits?.[key]||a.runTraits?.[key]);
const chargeDamage={interruptShot:12,shieldCounter:10,dashShot:9};
function grantFeedback(actor){
  if(actor.hp<=0||actor.passiveTime>0)return;
  for(const id of Object.values(actor.gear)){
    const bonus=items[id]?.onHit,g=bonus&&actor.grants[bonus.resource];
    if(g){actor.pools[bonus.resource]=Math.min(g.max,actor.pools[bonus.resource]+bonus.gain);actor.passiveTime=bonus.interval;}
  }
}
// Use the expanded wall face that the projectile actually hit, including angled shots on thin walls.
function reflected(world,point,r,u){
  const fuzz=.002,norm={x:false,y:false};
  for(const q of world.solids.query(point.x-r-fuzz,point.y-r-fuzz,2*(r+fuzz),2*(r+fuzz))){
    const left=q.x-r,right=q.x+q.w+r,top=q.y-r,bottom=q.y+q.h+r;
    if(point.x<left-fuzz||point.x>right+fuzz||point.y<top-fuzz||point.y>bottom+fuzz)continue;
    if((u.x>0&&Math.abs(point.x-left)<fuzz)||(u.x<0&&Math.abs(point.x-right)<fuzz))norm.x=true;
    if((u.y>0&&Math.abs(point.y-top)<fuzz)||(u.y<0&&Math.abs(point.y-bottom)<fuzz))norm.y=true;
  }
  return norm.x||norm.y?{x:norm.x?-u.x:u.x,y:norm.y?-u.y:u.y}:null;
}
const cooldown=(a,id)=>a.cooldowns[id]||0;
export class Combat {
  constructor(world,events=()=>{},implementations=behaviors){
    this.behaviors=implementations;this.world=world;this.emit=events;this.actors=new Set();this.bullets=[];this.zones=[];this.time=0;
  }
  behavior(a,spec){return a.template?.behaviors?.[spec?.kind]||this.behaviors[spec?.kind];}
  heal(a,amount){return heal(a,amount);}
  command(a,id,target){
    if(!this.actors.has(a)||a.hp<=0||!items[a.gear.optic]?.commands?.includes(id)||!this.opponents(a).includes(target))return false;
    a.marked=target;this.emit("command",{actor:a,id,target});return true;
  }
  add(a){
    if(a.id==null&&a.ballisticId==null)a.ballisticId='unregistered-'+(this.nextBallisticId=(this.nextBallisticId||0)+1);
    this.actors.add(a);return a;
  }
  opponents(a){return [...this.actors].filter(b=>b!==a&&b.faction!==a.faction&&b.hp>0);}
  clear(a,b){return wallHit(this.world,a,b)===Infinity;}
  move(a,dx,dy){this.world.move(a,dx,dy);}
  strike(source,target,spec){
    const out={hit:false,loss:0,absorbed:0,interrupt:false,killed:false};
    if(target.hp<=0||target.invulnerable||target.dash?.invulnerable||((target.dash||target.dodging)&&!spec.ignoreDodge))return out;
    out.hit=true;
    const damage=Math.max(0,(spec.damage??0)-(target.stats?.defense||0));
    const fieldAbsorbed=Math.min(damage,Math.max(0,target.fieldAbsorb?.(damage,source)||0));
    const personalAbsorbed=Math.min(target.shield,damage-fieldAbsorbed);
    target.shield-=personalAbsorbed;out.absorbed=fieldAbsorbed+personalAbsorbed;
    out.loss=Math.min(target.hp,damage-out.absorbed);target.hp-=out.loss;
    const armor=armorLevel(target);
    out.interrupt=spec.interrupt!==false&&!(fieldAbsorbed>0&&fieldAbsorbed>=damage-1e-8)&&(spec.breakPower||0)>=armor;
    const effectiveInterrupt=out.interrupt&&!!((target.action&&!target.action.released)||target.state==='windup');
    if(out.interrupt){target.action=null;target.stagger=rules.hitTime;}
    if(spec.knock&&out.interrupt&&source&&!target.effects.airborne){
      const u=direction(source,target);this.move(target,u.x*spec.knock,u.y*spec.knock);
    }
    for(const [key,duration] of Object.entries(spec.status||{})){
      if(!statuses[key]||((key==='stun'||key==='airborne')&&!out.interrupt))continue;
      target.effects[key]={remaining:Math.max(target.effects[key]?.remaining||0,duration),pulse:target.effects[key]?.pulse??statuses[key].period,source};
    }
    if(!target.hp){out.killed=true;target.action=null;target.dash=null;target.effects={};}
    const triggered=spec.trigger!==false;
    if(triggered&&out.absorbed>0&&target.hp>0&&hasTrait(target,'shieldCounter'))target.gearCharge.shieldCounter=true;
    if(triggered&&source?.hp>0){
      grantFeedback(source);
      if(source.template){
        for(const ally of this.actors){
          if(ally===source||ally.hp<=0||ally.faction!==source.faction)continue;
          if(effectiveInterrupt&&hasTrait(ally,'interruptShot'))ally.gearCharge.interruptShot=true;
          if(ally.marked===target&&(out.loss>0||out.absorbed>0))grantFeedback(ally);
        }
      }
    }
    this.emit('hit',{source,target,...out,effectiveInterrupt,triggered,fieldAbsorbed,personalAbsorbed});
    return {...out,effectiveInterrupt};
  }
  use(actor,binding,request={}){return this.cast(actor,actor.bindings[binding],request);}
  cast(a,id,request={}){
    const base=a.template?.skills?.[id]||skills[id],spec=base&&(a.modifyRunSkill?.(id,base)??base),behavior=this.behavior(a,spec);
    if(!spec||!behavior||!Object.values(a.bindings).includes(id)||!this.actors.has(a)||a.hp<=0||a.stagger>0||a.effects.stun||a.effects.airborne||a.dash||cooldown(a,id)>0)return false;
    if(a.action&&spec.kind!=='dash')return false;
    const point=request.point||request.target||a,target=request.target;
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return false;
    if(spec.aim==='lock'&&(!this.actors.has(target)||target.hp<=0||target.faction===a.faction||distance(a,target)>spec.castRange||!this.clear(a,target)))return false;
    if(spec.aim==='position'&&(distance(a,point)>spec.castRange||!this.clear(a,point)))return false;
    if(behavior.canStart&&!behavior.canStart(this,a,request))return false;
    if(spec.kind==='refill'&&(!a.grants[spec.resource]||a.pools[spec.resource]>=a.grants[spec.resource].max))return false;
    for(const [key,v] of Object.entries(spec.cost||{}))if(!a.grants[key]||a.pools[key]<v)return false;
    if(!spec.commitOnRelease){
      for(const [key,v] of Object.entries(spec.cost||{}))a.pools[key]-=v;
      a.cooldowns[id]=spec.cooldown||0;
    }
    const action={id,spec,u:direction(a,point),point:{x:point.x,y:point.y},target,age:0,released:false,power:a.stats.power||0};
    a.action=action;
    this.emit('cast',{actor:a,action});
    if(!spec.windup)this.release(a,action);
    return true;
  }
  release(a,k){
    const fail=()=>{if(k.spec.commitOnRelease)a.action=null;};
    k.released=true;
    const s=k.spec,hit={...s,damage:(s.damage||0)+k.power};
    let center=a;
    if(s.aim==='position')center=k.point;
    if(s.aim==='lock'){
      if(!this.actors.has(k.target)||k.target.hp<=0||k.target.faction===a.faction)return fail();
      center=k.target;
    }
    if(center!==a&&(distance(a,center)>s.castRange||!this.clear(a,center)))return fail();
    if(s.commitOnRelease&&Object.entries(s.cost||{}).some(([key,v])=>!a.grants[key]||a.pools[key]<v))return fail();
    if(s.kind==='projectile'){
      if(hasTrait(a,'pierce'))hit.pierces=Math.max(2,hit.pierces||0);
      if(hasTrait(a,'ricochet'))hit.bounces=Math.max(1,hit.bounces||0);
    }
    if(k.id===a.bindings.primary){
      const charges=Object.keys(a.gearCharge||{}).filter(key=>hasTrait(a,key)&&chargeDamage[key]);
      if(charges.length){
        hit.damage+=Math.max(...charges.map(key=>chargeDamage[key]));
        for(const key of charges)delete a.gearCharge[key];
      }
    }
    const effect={actor:a,id:k.id,origin:{x:center.x,y:center.y},u:k.u,point:k.point,spec:s};
    if(this.behavior(a,s)({combat:this,actor:a,action:k,hit,effect})===false)return fail();
    if(s.commitOnRelease){
      for(const [key,v] of Object.entries(s.cost||{}))a.pools[key]-=v;
      a.cooldowns[k.id]=Math.max(0,(s.cooldown||0)-(s.cadenceFromStart?k.age:0));
    }
    if(s.kind==='dash'&&hasTrait(a,'dashShot'))a.gearCharge.dashShot=true;
    if(k.id==='emp'&&hasTrait(a,'empEcho')){
      const spec={shape:'circle',range:hit.range+24,damage:9,trigger:false,interrupt:false};
      this.zones.push({...effect.origin,owner:a,u:k.u,spec,kind:'echo',left:.36,wait:.36});
    }
    this.emit('release',effect);
  }
  area(a,origin,u,s){
    for(const t of this.opponents(a))if(shapeHit(s,origin,u,t)&&this.clear(origin,t))this.strike(a,t,s);
  }
  speed(a){return (a.effects.stun||a.effects.airborne||a.stagger>0||a.hp<=0||a.dash)?0:(a.effects.slow?statuses.slow.speed:1)*(a.action?.spec.move??1);}
  tick(dt){
    this.time+=dt;
    for(const a of this.actors){
      if(a.hp<=0){a.deadTime+=dt;continue;}
      for(const k of Object.keys(a.cooldowns))a.cooldowns[k]=Math.max(0,a.cooldowns[k]-dt);
      for(const [k,g] of Object.entries(a.grants))a.pools[k]=Math.min(g.max,a.pools[k]+(g.regen||0)*dt);
      a.passiveTime=Math.max(0,a.passiveTime-dt);a.stagger=Math.max(0,a.stagger-dt);
      a.shieldTime=Math.max(0,a.shieldTime-dt);if(!a.shieldTime)a.shield=0;
      for(const [id,fx] of Object.entries(a.effects)){
        fx.remaining-=dt;
        const def=statuses[id];
        if(def.period&&(fx.pulse-=dt)<=1e-8&&fx.remaining>=-1e-8){
          fx.pulse+=def.period;this.strike(fx.source,a,{damage:def.damage,interrupt:false,trigger:false});
        }
        if(fx.remaining<=0)delete a.effects[id];
      }
      if(!a.hp)continue;
      if(a.dash){const d=a.dash,travel=d.speed*Math.min(dt,d.left);this.move(a,d.u.x*travel,d.u.y*travel);d.left-=dt;if(d.left<1e-8)a.dash=null;}
      const k=a.action;
      if(k){k.age+=dt;if(!k.released&&k.age+1e-8>=(k.spec.windup||0))this.release(a,k);
        if(a.action===k&&k.released)this.behavior(a,k.spec).tick?.(this,a,k);
        if(a.action===k&&k.age+1e-8>=(k.spec.windup||0)+(k.spec.recovery||0))a.action=null;}
    }
    for(const b of this.bullets)this.advanceBullet(b,dt);
    this.bullets=this.bullets.filter(b=>b.left>0);
    for(const z of this.zones){
      if((z.wait-=dt)<=1e-8){
        if(z.kind==='echo'){
          if(z.owner.hp>0){
            this.area(z.owner,z,z.u,z.spec);
            this.emit('echo',{origin:{x:z.x,y:z.y},u:z.u,spec:z.spec});
          }
          z.left=0;continue;
        }
        this.area(z.owner,z,z.u,z.spec);z.wait+=z.spec.period;
      }
      z.left-=dt;
    }
    this.zones=this.zones.filter(z=>z.left>0);
  }
  advanceBullet(b,dt){
    let remaining=Math.min(b.left,b.spec.speed*dt);
    while(remaining>1e-8&&b.left>0){
      const end={x:b.x+b.u.x*remaining,y:b.y+b.u.y*remaining};
      let fraction=wallHit(this.world,b,end,b.spec.radius),victim;
      for(const t of this.opponents(b.owner)){
        if(b.struck?.includes(t.id??t.ballisticId))continue;
        const at=circleHit(b,end,t,b.spec.radius+t.radius);
        if(at<fraction){fraction=at;victim=t;}
      }
      const travel=remaining*Math.min(1,fraction);
      b.x+=b.u.x*travel;b.y+=b.u.y*travel;b.left-=travel;remaining-=travel;
      if(fraction===Infinity)return;
      this.emit('impact',{x:b.x,y:b.y});
      if(victim){
        this.strike(b.owner,victim,b.spec);
        if(b.pierces>0){(b.struck??=[]).push(victim.id??victim.ballisticId);b.pierces--;continue;}
      }else if(b.bounces>0){
        const u=reflected(this.world,b,b.spec.radius,b.u);
        if(u){
          b.u=u;b.bounces--;
          const nudge=Math.min(.005,b.left);
          b.x+=u.x*nudge;b.y+=u.y*nudge;b.left-=nudge;remaining=Math.max(0,remaining-nudge);
          continue;
        }
      }
      b.left=0;
    }
  }
}
