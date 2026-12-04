import {initialize,setBonuses} from '../combat/core.js';
import {skills} from '../combat/catalog.js';
import {distance,direction,unit} from '../enemies/geometry.js';

import {roster,changeTactics,partySnapshot,restoreParty} from './roster.js';
import {absorbField} from './novi.js';

const defaults={aggression:1,protection:1,chase:1,survival:1,independence:1,formation:1,sense:150,leash:230,returnRange:45,guardRange:60,lowHp:.3,allyCritical:.38,think:.2,targetStick:1,formationOffset:28};
const forward={front:[0,1],back:[0,-1],left:[-1,0],right:[1,0]};
const follow=()=>({kind:'follow'});
export class Party{
  constructor(core,sim,leader){Object.assign(this,{core,sim,leader,members:[],selected:null,aiming:null,formation:'vanguard',nextSlot:0,tactics:[]});leader.fieldAbsorb=damage=>absorbField(this,leader,damage);}
  setRoster(ids){
    if(!Array.isArray(ids)||ids.some(id=>!Object.hasOwn(roster,id))||new Set(ids).size!==ids.length)return false;
    for(const member of [...this.members])if(!ids.includes(member.id))this.remove(member);
    for(const id of ids)if(!this.members.some(a=>a.id===id)&&!this.add(roster[id]))return false;
    this.members.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));this.setTactics(this.tactics);return true;
  }
  setTactics(ids){changeTactics(this,ids);}
  snapshot(){return partySnapshot(this);}
  restore(data,resolveActor){return restoreParty(this,data,resolveActor);}
  spawnPoint(anchor,radius=6){
    for(const gap of [21,33,48,67,86])for(let i=0;i<16;i++){
      const ang=(i+this.members.length*3)*Math.PI/8,p={x:anchor.x+Math.cos(ang)*gap,y:anchor.y+Math.sin(ang)*gap};
      if(this.sim.free(p,{targetRadius:radius,padding:0})&&this.sim.hasExit(p,0)&&this.core.clear(anchor,p))return p;
    }
    return null;
  }
  add(def){
    if(!def.id||this.members.some(a=>a.id===def.id)||!def.base||!def.bindings)throw Error('队友的标识、基础属性与动作绑定必须有效');
    const spot=this.spawnPoint(this.leader,def.base.radius);if(!spot)return null;
    const a=initialize({id:def.id,template:def,faction:this.leader.faction,...spot},def.base);
    Object.assign(a,{cfg:{...defaults,...def.ai},facing:'front',walking:false,stride:0,order:follow(),goal:null,returning:false,target:null,
      decideIn:0,stickyUntil:0,auto:Object.fromEntries(Object.keys(def.bindings).map(k=>[k,true])),
      route:[],routeUntil:0,navIndex:++this.nextSlot,nav:{padding:def.padding??0,speed:def.base.speed},
      charges:0,chargeTime:0,swing:0,hurtAt:-10,revivedAt:-10});
    a.fieldAbsorb=damage=>absorbField(this,a,damage);
    a.hurt=(damage,source)=>this.core.strike(source,a,{damage});
    this.core.add(a);a.unregister=this.sim.register(a);this.members.push(a);this.selected??=a;this.bonuses(a,true);
    this.notify('join',{actor:a});
    return a;
  }
  notify(type,event){
    for(const member of this.members){
      if(member.hp>0||event.actor===member||event.target===member)member.template.onPartyEvent?.(this,member,type,event);
    }
  }
  bonuses(a,enabled){
    const values=a.template.bonuses?.leader;
    if(values)setBonuses(this.leader,'member:'+a.id,enabled?values:null);
  }
  remove(a){
    if(!this.members.includes(a))return;
    this.notify('leave',{actor:a});this.bonuses(a,false);a.unregister();this.core.actors.delete(a);this.members=this.members.filter(m=>m!==a);
    if(this.selected===a)this.select(this.members[0]||null);
    if(this.aiming?.actor===a)this.cancel();
  }
  select(a){if(a!==null&&!this.members.includes(a))return false;this.cancel();this.selected=a;return true;}
  cancel(){this.aiming=null;}
  reserved(a,key){return this.aiming?.actor===a&&this.aiming.key===key;}
  ready(a,key){
    const id=a?.bindings[key],spec=a?.template.skills?.[id]||skills[id];
    const funded=spec&&Object.entries(spec.cost||{}).every(([k,v])=>a.grants[k]&&a.pools[k]>=v);
    return !!(funded&&a.template.canPrepare?.(a,key)!==false&&a.hp>0&&this.leader.hp>0&&!a.effects.stun&&!a.effects.airborne&&a.stagger<=0&&!a.dash&&!a.action&&!(a.cooldowns[id]>0));
  }
  cast(a,key,req){
    if(!this.ready(a,key))return false;
    const ok=this.core.use(a,key,req);
    if(ok){const u=a.action?.u||a.aim;a.facing=direction(u.x,u.y);a.aim=u;a.goal=null;}
    return ok;
  }
  aim(key){
    this.cancel();
    const a=this.selected;if(!a||a.hp<=0||this.leader.hp<=0)return false;
    if(a.bindings[key]&&!this.ready(a,key))return false;
    const spec=a.template.skills?.[a.bindings[key]]||skills[a.bindings[key]];
    if(spec?.aim==='self'){this.cancel();return this.cast(a,key,{});}
    if(!a.bindings[key]&&!['attack','focus','move','guardPoint'].includes(key))return false;
    this.aiming={actor:a,key};return true;
  }
  confirm(point,target){
    const aim=this.aiming;if(!aim)return false;
    const {actor:a,key}=aim;
    if(a.hp<=0||this.leader.hp<=0){this.cancel();return false;}
    let ok;
    if(a.bindings[key])ok=this.cast(a,key,{point,target});
    else ok=this.order(a,key==='guardPoint'?'guard':key,{point,target});
    this.cancel();return ok;
  }
  order(a,kind,{target,point}={}){
    if(!a||a.hp<=0||this.leader.hp<=0||!this.members.includes(a))return false;
    if(['attack','focus'].includes(kind)&&(!this.core.actors.has(target)||target.hp<=0||target.faction===a.faction))return false;
    if(['move','guard'].includes(kind)){
      point=point||a;if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||!this.sim.world.canSweep(point.x,point.y,point.x,point.y,a.nav.padding))return false;
      const from=this.sim.gridPoint(a,a.nav.padding,true),to=this.sim.gridPoint(point,a.nav.padding,true);
      if(!from||!to||(!this.core.clear(a,point)&&!this.sim.world.findPath(from.x,from.y,to.x,to.y,a.nav.padding).length))return false;
    }
    if(!['move','guard','attack','follow','retreat','focus'].includes(kind))return false;
    for(const m of kind==='focus'?this.members:[a]){
      if(!m.hp)continue;
      m.order={kind,point:point&&{x:point.x,y:point.y},target};m.goal=null;m.target=null;m.returning=false;m.decideIn=0;m.route=[];m.routeUntil=0;
    }
    if(kind==='focus')this.core.command(this.leader,'mark',target);
    return true;
  }
  slot(a){
    const p=this.leader,[dx,dy]=forward[p.facing]||forward.front,i=this.members.indexOf(a);
    const offset=a.cfg.formationOffset*a.cfg.formation;
    const fore=this.formation==='rear'?-offset:this.formation==='line'?0:offset;
    const side=(i%2?-1:1)*(this.formation==='line'?29:13)*(1+Math.floor(i/2));
    const t={x:p.x+dx*fore-dy*side,y:p.y+dy*fore+dx*side};
    if(this.sim.world.canSweep(t.x,t.y,t.x,t.y,a.nav.padding))return t;
    return this.sim.gridPoint(t,a.nav.padding)||p;
  }
  targetScore(a,t){
    const cfg=a.cfg,others=[this.leader,...this.members].filter(o=>o!==a&&o.hp>0);
    let risk=0;
    for(const ally of others){
      const proximity=Math.max(0,1-distance(ally,t)/110);
      const weight=(ally.hp/ally.stats.hp<cfg.allyCritical?1.65:1)*(ally===this.leader?1.22:1);
      risk=Math.max(risk,(proximity+(t.target===ally&&t.state==='windup'?1:0))*weight);
    }
    return cfg.aggression*(1-distance(a,t)/cfg.sense)+cfg.protection*risk+(a.target===t&&this.core.time<a.stickyUntil ? .65 : 0);
  }
  think(a){
    const c=a.cfg,p=this.leader,o=a.order,slot=this.slot(a),anchor=o.kind==='guard'?o.point:p;
    if(o.kind==='move'){if(distance(a,o.point)<7){a.order={kind:'guard',point:o.point};a.goal=null;}else a.goal=o.point;return;}
    if(o.kind==='retreat'){a.target=null;a.goal=slot;if(distance(a,slot)<10){a.order=follow();a.goal=null;}return;}
    if(distance(a,anchor)>c.leash*c.chase*c.independence)a.returning=true;
    if(a.returning&&distance(a,anchor)<c.returnRange)a.returning=false;
    const low=a.hp/a.stats.hp<c.lowHp*c.survival;
    if(a.returning||(low&&distance(a,p)>c.returnRange)){a.target=null;a.goal=o.kind==='guard'?o.point:slot;return;}
    const limit=o.kind==='guard'?c.guardRange:low?c.returnRange:c.leash*c.chase*c.independence;
    let near=this.core.opponents(a).filter(e=>distance(e,a)<=c.sense&&distance(e,anchor)<=limit);
    // Budget angle searches on the closest candidates; a forced target stays eligible.
    near.sort((l,r)=>distance(l,a)-distance(r,a));near=near.slice(0,10);
    let t=o.target;
    if(t&&(!this.core.actors.has(t)||!t.hp||distance(p,t)>c.leash*c.chase)){a.order=follow();t=null;}
    if(!t)t=near.sort((l,r)=>this.targetScore(a,r)-this.targetScore(a,l))[0];
    if(a.target!==t){a.target=t;a.stickyUntil=this.core.time+c.targetStick;}
    if(!t){a.goal=o.kind==='guard'?o.point:slot;return;}
    a.aim=unit(a,t);
    if(a.template.decide?.(this,a,t,near))return;
    if(o.kind==='guard'&&distance(t,o.point)>c.guardRange){a.goal=o.point;return;}
    const basic=a.template.basicAttack||(a.bindings.primary?'primary':null);
    const spec=a.template.skills?.[a.bindings[basic]]||skills[a.bindings[basic]];
    if(basic&&spec&&distance(a,t)<=(spec.castRange??spec.range??0)+t.radius&&this.core.clear(a,t)){
      a.goal=null;
      if(a.auto[basic]&&!this.reserved(a,basic))this.cast(a,basic,{point:t,target:t});
      return;
    }
    a.goal=t;
  }
  tick(dt){
    for(const a of this.members){
      a.walking=false;if(!a.hp||!this.leader.hp)continue;
      a.template.onTick?.(this,a,dt);
      if(a.action||!this.core.speed(a))continue;
      a.decideIn-=dt;if(a.decideIn<=0){a.decideIn=a.cfg.think;this.think(a);}
      if(!a.goal||a.action||distance(a,a.goal)<5)continue;
      const x=a.x,y=a.y;a.nav.speed=a.stats.speed*(distance(a,this.leader)>105&&(!a.target||a.returning)?1.62:1);
      this.sim.navigate(a,a.goal,dt*this.core.speed(a));
      const moved=Math.hypot(a.x-x,a.y-y);a.walking=moved>.01;a.stride+=moved;
    }
  }
  struck(e){
    const a=e.target;if(!this.members.includes(a))return;
    a.hurtAt=this.core.time;if(e.killed){this.bonuses(a,false);a.target=null;a.goal=null;a.order=follow();}
    if((e.interrupt||e.killed)&&this.aiming?.actor===a)this.cancel();
  }
  rest(point){
    if(point?.kind!=='Rest'||!this.leader.hp)return false;
    const at={x:point.p.useX,y:point.p.useY};
    if(distance(at,this.leader)>(point.p.radius||45)||this.core.opponents(this.leader).some(e=>distance(e,at)<95))return false;
    let changed=false;
    for(const a of this.members)if(!a.hp){
      const p=this.spawnPoint(at,a.radius);if(!p)continue;
      const auto=a.auto;initialize(a,a.template.base);Object.assign(a,p,{auto,deadTime:0,charges:0,chargeTime:0,goal:null,target:null,order:follow(),returning:false,route:[],routeUntil:0,decideIn:0,revivedAt:this.core.time});
      this.bonuses(a,true);this.core.emit('revive',{actor:a});changed=true;
    }
    return changed;
  }
}
