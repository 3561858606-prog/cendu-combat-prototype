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
    action:null,dash:null,invulnerable:false,dodging:false,armor:base.armor||0,passiveTime:0,marked:null,aim:{x:1,y:0}});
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
  add(a){this.actors.add(a);return a;}
  opponents(a){return [...this.actors].filter(b=>b!==a&&b.faction!==a.faction&&b.hp>0);}
  clear(a,b){return wallHit(this.world,a,b)===Infinity;}
  move(a,dx,dy){this.world.move(a,dx,dy);}
  strike(source,target,spec){
    const out={hit:false,loss:0,absorbed:0,interrupt:false,killed:false};
    if(target.hp<=0||target.invulnerable||target.dash?.invulnerable||((target.dash||target.dodging)&&!spec.ignoreDodge))return out;
    out.hit=true;
    const damage=Math.max(0,(spec.damage??0)-(target.stats?.defense||0));
    out.absorbed=Math.min(target.shield,damage);target.shield-=out.absorbed;
    out.loss=Math.min(target.hp,damage-out.absorbed);target.hp-=out.loss;
    const armor=armorLevel(target);
    out.interrupt=spec.interrupt!==false&&(spec.breakPower||0)>=armor;
    if(out.interrupt){target.action=null;target.stagger=rules.hitTime;}
    if(spec.knock&&out.interrupt&&source&&!target.effects.airborne){
      const u=direction(source,target);this.move(target,u.x*spec.knock,u.y*spec.knock);
    }
    for(const [key,duration] of Object.entries(spec.status||{})){
      if(!statuses[key]||((key==='stun'||key==='airborne')&&!out.interrupt))continue;
      target.effects[key]={remaining:Math.max(target.effects[key]?.remaining||0,duration),pulse:target.effects[key]?.pulse??statuses[key].period,source};
    }
    if(!target.hp){out.killed=true;target.action=null;target.dash=null;target.effects={};}
    if(source?.hp>0&&spec.trigger!==false&&source.passiveTime<=0){
      for(const id of Object.values(source.gear)) {
        const bonus=items[id]?.onHit,g=bonus&&source.grants[bonus.resource];
        if(g){source.pools[bonus.resource]=Math.min(g.max,source.pools[bonus.resource]+bonus.gain);source.passiveTime=bonus.interval;}
      }
    }
    this.emit('hit',{source,target,...out});return out;
  }
  use(actor,binding,request={}){return this.cast(actor,actor.bindings[binding],request);}
  cast(a,id,request={}){
    const spec=a.template?.skills?.[id]||skills[id],behavior=this.behavior(a,spec);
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
    const effect={actor:a,id:k.id,origin:{x:center.x,y:center.y},u:k.u,point:k.point,spec:s};
    if(this.behavior(a,s)({combat:this,actor:a,action:k,hit,effect})===false)return fail();
    if(s.commitOnRelease){
      for(const [key,v] of Object.entries(s.cost||{}))a.pools[key]-=v;
      a.cooldowns[k.id]=Math.max(0,(s.cooldown||0)-(s.cadenceFromStart?k.age:0));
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
    for(const b of this.bullets){
      const len=Math.min(b.left,b.spec.speed*dt),end={x:b.x+b.u.x*len,y:b.y+b.u.y*len};
      let fraction=wallHit(this.world,b,end,b.spec.radius),victim;
      for(const t of this.opponents(b.owner)){
        const impact=circleHit(b,end,t,b.spec.radius+t.radius);
        if(impact<fraction){fraction=impact;victim=t;}
      }
      b.x+=b.u.x*len*Math.min(1,fraction);b.y+=b.u.y*len*Math.min(1,fraction);b.left-=len;
      if(fraction!==Infinity){b.left=0;if(victim)this.strike(b.owner,victim,b.spec);this.emit('impact',{x:b.x,y:b.y});}
    }
    this.bullets=this.bullets.filter(b=>b.left>0);
    for(const z of this.zones){if((z.wait-=dt)<=0){this.area(z.owner,z,z.u,z.spec);z.wait+=z.spec.period;}z.left-=dt;}
    this.zones=this.zones.filter(z=>z.left>0);
  }
}
