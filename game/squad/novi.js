// A chassis keeps its durability and service time across packing and redeployment.
import {distance,unit,clearWalk} from '../enemies/geometry.js';

const icon=id=>'art/squad/novi/icons/'+id+'.png';
export const quantum={
  capacity:2, integrity:64, service:40, energy:{max:100,start:85,regen:3.4},
  turret:{range:148,damage:12,interval:1.14,speed:270,radius:1.5},
  field:{radius:43}, boost:{duration:5,rate:1.75,range:1.18},
  recallRadius:16, repairDelay:22, repairCost:14,
  bond:{interruptWindow:2.5,cooldown:5,energy:6}
};
const placement={aim:'position',castRange:105,commitOnRelease:true,windup:.20,recovery:.21,move:.3};
export const novi={
  id:'novi',name:'量子博士 · 诺薇',art:'novi',
  base:{hp:82,speed:145,radius:5,power:0},resources:{energy:quantum.energy},
  ai:{sense:177,leash:245,guardRange:150,formationOffset:27,think:.22,lowHp:.26,protection:1.15},
  bonuses:{leader:{defense:1}},bindings:{primary:'quantumBolt',deploy:'quantumDeploy',screen:'quantumScreen',recall:'quantumRecall',overclock:'quantumOverclock'},
  keys:{KeyZ:'deploy',KeyX:'screen',KeyK:'recall',KeyH:'overclock'},
  skills:{
    quantumBolt:{kind:'quantumBolt',name:'浮游武装',icon:icon('bolt'),aim:'lock',castRange:145,range:158,speed:300,radius:1.6,damage:12,cooldown:.86,windup:.10,recovery:.17,move:.65,interrupt:false,commitOnRelease:true},
    quantumDeploy:{...placement,kind:'quantumDeploy',name:'部署浮游炮',icon:icon('turret'),cost:{energy:24},cooldown:4},
    quantumScreen:{...placement,kind:'quantumScreen',name:'构筑屏障',icon:icon('field'),cost:{energy:28},cooldown:6},
    quantumRecall:{...placement,castRange:215,windup:.08,recovery:.12,kind:'quantumRecall',name:'回收指定装置',icon:icon('recall'),cooldown:1.2},
    quantumOverclock:{aim:'self',kind:'quantumOverclock',name:'系统超频',icon:icon('boost'),cost:{energy:30},cooldown:19,windup:.24,recovery:.24,move:.3,commitOnRelease:true}
  },
  describeStatus(a){
    const q=a.quantum;if(!q)return '';
    const state=q.slots.map(d=>d.hp<=0?'维修 '+Math.ceil(d.repair)+'s':(d.kind==='turret'?'炮':d.kind==='field'?'盾':'备')+Math.ceil(d.hp)).join(' / ');
    return state+(q.boost>0?'　超频 '+q.boost.toFixed(1)+'s':'');
  },
  canPrepare(a,key){
    if(key==='recall')return a.quantum.slots.some(d=>d.kind);
    if(key==='overclock')return boostable(null,a);
    return !['deploy','screen'].includes(key)||!!available(a);
  },
  decide:decideNovi,onTick:tickNovi,onPartyEvent:partyEvent
};
function freshSlot(i){return {id:'novi:'+i,hp:quantum.integrity,life:quantum.service,kind:null,x:0,y:0,fire:0,repair:0,lastTarget:null};}
function initializeQuantum(a){
  a.quantum={boost:0,bondCD:0,window:0,mark:null,slots:Array.from({length:quantum.capacity},(_,i)=>freshSlot(i))};
}
function unregister(p,d){
  const receiver=p.sim.targets.get(d.id);if(!receiver)return;
  p.sim.targets.delete(d.id);receiver.hp=0;
  for(const enemy of p.sim.enemies)if(enemy.target===receiver){enemy.target=null;enemy.scan=0;}
}
function pack(p,a,d,reason){
  if(!d.kind)return false;
  const kind=d.kind;unregister(p,d);d.kind=null;d.lastTarget=null;
  p.core.emit('devicePack',{actor:a,origin:{x:d.x,y:d.y},kind,reason});return true;
}
function destroy(p,a,d){
  d.hp=0;d.repair=quantum.repairDelay;pack(p,a,d,'destroy');
}
function register(p,a,d){
  const receiver={id:d.id,x:d.x,y:d.y,hp:d.hp,faction:a.faction,radius:5};
  receiver.hurt=(amount,source)=>{
    if(!d.kind||!a.hp||p.sim.targets.get(d.id)!==receiver||amount<=0)return {hit:false,loss:0};
    const loss=Math.min(amount,d.hp);d.hp-=loss;receiver.hp=d.hp;
    if(d.hp<=0)destroy(p,a,d);
    return {hit:true,loss,absorbed:0};
  };
  p.sim.register(receiver);
}
export function restoreQuantum(p,a,data){
  for(const d of a.quantum?.slots||[])unregister(p,d);
  if(data)a.quantum=structuredClone(data);else initializeQuantum(a);
  for(const d of a.quantum.slots)if(d.kind&&d.hp>0)register(p,a,d);
}
function available(a){return a.quantum.slots.find(d=>!d.kind&&d.hp>0&&d.life>0);}
function nearest(a,point){return a.quantum.slots.filter(d=>d.kind).sort((l,r)=>distance(l,point)-distance(r,point))[0];}
function canPlace(combat,a,req){
  const p=req.point;if(!p||!available(a)||!combat.clear(a,p))return false;
  if(a.quantum.slots.some(d=>d.kind&&distance(d,p)<12))return false;
  return a.squad.sim.free(p,{targetRadius:5,padding:0})&&a.squad.sim.hasExit(p,0);
}
function build(kind){
  const deploy=({combat,actor:a,action})=>{
    if(!canPlace(combat,a,action))return false;
    const d=available(a);
    Object.assign(d,{...action.point,kind,fire:Math.max(.36,d.fire),lastTarget:null});
    register(a.squad,a,d);combat.emit('deviceBuild',{actor:a,origin:action.point,kind});
  };
  deploy.canStart=canPlace;return deploy;
}
function recallable(core,a,{point}){
  if(!point)return false;
  const d=nearest(a,point);return !!d&&distance(d,point)<=quantum.recallRadius;
}
function recall({actor:a,action}){
  if(!recallable(null,a,action))return false;
  return pack(a.squad,a,nearest(a,action.point),'recall');
}
recall.canStart=recallable;
function boostable(core,a){return a.quantum.boost<=0&&a.quantum.slots.some(d=>d.kind==='turret'||d.kind==='field');}
function boost({combat,actor:a}){
  if(!boostable(combat,a))return false;
  a.quantum.boost=quantum.boost.duration;combat.emit('deviceBoost',{actor:a});
}
boost.canStart=boostable;
function shot(core,a,origin,target,spec){
  if(!target?.hp||!core.clear(origin,target))return false;
  const u=unit(origin,target);
  core.bullets.push({x:origin.x,y:origin.y,u,owner:a,left:spec.range,spec});
  core.emit('quantumShot',{actor:a,origin:{x:origin.x,y:origin.y},u});return true;
}
function quantumBolt({combat,actor:a,action,hit}){
  return shot(combat,a,a,action.target,hit);
}
novi.behaviors={quantumBolt,quantumDeploy:build('turret'),quantumScreen:build('field'),quantumRecall:recall,quantumOverclock:boost};

export function absorbField(p,ally,amount){
  const a=p.members.find(m=>m.id==='novi');if(!a?.hp||!a.quantum||amount<=0)return 0;
  let used=0;
  const rate=p.tactics.includes('novi_economy')?.75:1;
  const radius=quantum.field.radius*(a.quantum.boost>0?quantum.boost.range:1);
  for(const d of a.quantum.slots){
    if(d.kind!=='field'||distance(d,ally)>radius||!p.core.clear(d,ally))continue;
    const take=Math.min(amount-used,d.hp*rate);
    d.hp=Math.max(0,d.hp-take/rate);used+=take;
    const receiver=p.sim.targets.get(d.id);if(receiver)receiver.hp=d.hp;
    p.core.emit('fieldAbsorb',{actor:a,target:ally,origin:{x:d.x,y:d.y},amount:take});
    if(d.hp<=1e-8)destroy(p,a,d);
    if(used>=amount)break;
  }
  return used;
}
function turretRange(a){return quantum.turret.range*(a.squad.tactics.includes('novi_focus')?.8:1)*(a.quantum.boost>0?quantum.boost.range:1);}
function fireTurret(p,a,d){
  const range=turretRange(a);
  const near=p.core.opponents(a).filter(t=>distance(d,t)<=range+t.radius&&p.core.clear(d,t));
  if(!near.length){d.fire=.18;return;}
  const locked=['focus','attack'].includes(a.order.kind)?a.order.target?.id:null;
  const rank=t=>t.id===locked?0:a.quantum.window>0&&t.id===a.quantum.mark?1:2;
  near.sort((l,r)=>rank(l)-rank(r)||distance(d,l)-distance(d,r));
  const spread=p.tactics.includes('novi_spread'),focus=p.tactics.includes('novi_focus');
  for(const t of near.slice(0,spread?2:1)){
    const damage=quantum.turret.damage*(spread?.75:focus&&t.id===d.lastTarget?1.5:1);
    shot(p.core,a,d,t,{...quantum.turret,range,damage,interrupt:false,trigger:false});
  }
  d.lastTarget=near[0].id;
  d.fire=quantum.turret.interval/(a.quantum.boost>0?quantum.boost.rate:1);
}
function tickNovi(p,a,dt){
  const q=a.quantum;
  if(q.boost>0&&a.cooldowns.quantumBolt>0)a.cooldowns.quantumBolt=Math.max(0,a.cooldowns.quantumBolt-dt*(quantum.boost.rate-1));
  q.boost=Math.max(0,q.boost-dt);q.bondCD=Math.max(0,q.bondCD-dt);q.window=Math.max(0,q.window-dt);
  for(const d of q.slots){
    if(!d.kind){
      // A destroyed or exhausted chassis needs a full workshop cycle and real energy.
      if(d.hp<=0){
        d.repair=Math.max(0,d.repair-dt);
        const reserved=p.aiming?.actor===a?a.template.skills[a.bindings[p.aiming.key]]?.cost?.energy||0:0;
        if(!d.repair&&a.pools.energy>=quantum.repairCost+reserved){
          a.pools.energy-=quantum.repairCost;
          Object.assign(d,freshSlot(Number(d.id.split(':')[1])));p.core.emit('deviceRepair',{actor:a,slot:d.id});
        }
      }
      continue;
    }
    d.life=Math.max(0,d.life-dt);
    if(!d.life){destroy(p,a,d);continue;}
    if(d.kind==='turret'&&(d.fire-=dt)<=0)fireTurret(p,a,d);
  }
}
function partyEvent(p,a,type,e){
  if(type==='join'&&e.actor===a){a.squad=p;initializeQuantum(a);}
  if(type==='leave'&&e.actor===a||type==='hit'&&e.target===a&&e.killed){
    for(const d of a.quantum.slots)pack(p,a,d,'disconnect');a.quantum.boost=0;
  }
  if(type==='hit'&&e.effectiveInterrupt&&e.source?.id==='lia'&&e.target.hp>0&&a.quantum.bondCD<=0){
    const q=a.quantum;q.window=quantum.bond.interruptWindow;q.bondCD=quantum.bond.cooldown;q.mark=e.target.id;
    a.pools.energy=Math.min(a.grants.energy.max,a.pools.energy+quantum.bond.energy);
    p.core.emit('squadBond',{actor:a,target:e.target,id:'crossfire'});
  }
}
function auto(p,a,key){return a.auto[key]&&p.aiming?.actor!==a&&p.ready(a,key);}
function deployPoint(p,a,center,enemies,kind){
  let best=null,score=-Infinity;
  for(const r of [15,29,43])for(let i=0;i<8;i++){
    const angle=(i+.5)*Math.PI/4,point={x:center.x+Math.cos(angle)*r,y:center.y+Math.sin(angle)*r};
    if(distance(a,point)>placement.castRange||!canPlace(p.core,a,{point}))continue;
    const coverage=enemies.filter(e=>distance(point,e)<turretRange(a)&&p.core.clear(point,e)).length;
    const gap=Math.min(...enemies.map(e=>distance(e,point)));
    const value=kind==='field'?-distance(point,center)+Math.min(gap,60)*.1:coverage*30+Math.min(gap,90)*.32-distance(a,point)*.12;
    if(value>score){best=point;score=value;}
  }
  return best;
}
function decideNovi(p,a,t,near){
  const q=a.quantum,dist=distance(a,t),o=a.order;
  if(o.kind==='guard'&&distance(a,o.point)>20){a.goal=o.point;return true;}
  if(!p.core.clear(a,t)&&['attack','focus'].includes(o.kind)){a.goal=t;return true;}
  const field=q.slots.find(d=>d.kind==='field'),turret=q.slots.find(d=>d.kind==='turret');
  if(auto(p,a,'screen')&&available(a)){
    const ally=[p.leader,...p.members].filter(m=>m.hp>0&&(!field||distance(m,field)>quantum.field.radius)).find(m=>
      near.some(e=>e.state==='windup'&&(e.target===m||e.lock?.center&&distance(e.lock.center,m)<(e.def?.blastRadius||25)))||
      (m.action?.id==='holyBeam'||m.hp<m.stats.hp*.55)&&near.some(e=>distance(e,m)<82));
    const point=ally&&deployPoint(p,a,ally,near,'field');
    if(point&&p.cast(a,'screen',{point}))return true;
  }
  if(turret&&auto(p,a,'overclock')&&(near.filter(e=>distance(e,turret)<turretRange(a)).length>=2||q.window>0||t.variant==='securityBoss'))
    if(p.cast(a,'overclock',{}))return true;
  if(auto(p,a,'deploy')&&available(a)&&(!turret||near.length>=3&&a.pools.energy>57)){
    const point=deployPoint(p,a,a,near,'turret');if(point&&p.cast(a,'deploy',{point}))return true;
  }
  if(auto(p,a,'recall')){
    const old=q.slots.find(d=>d.kind&&distance(d,a)<205&&(distance(d,t)>turretRange(a)+12||d.hp<15&&dist<50));
    if(old&&p.cast(a,'recall',{point:old}))return true;
  }
  if(dist<41&&o.kind!=='guard'){
    const away=unit(t,a);
    for(const turn of [0,.8,-.8]){
      const c=Math.cos(turn),s=Math.sin(turn),point={x:a.x+35*(away.x*c-away.y*s),y:a.y+35*(away.x*s+away.y*c)};
      if(distance(point,p.leader)<a.cfg.leash&&clearWalk(p.core.world,a,point,0)&&p.sim.free(point,{targetRadius:a.radius,padding:0})){a.goal=point;return true;}
    }
  }
  if(dist<=a.template.skills.quantumBolt.castRange&&p.core.clear(a,t)){
    a.goal=null;if(auto(p,a,'primary'))p.cast(a,'primary',{target:t});return true;
  }
  // A short lateral route establishes sightlines around nearby props.
  if(o.kind!=='guard'&&!p.core.clear(a,t)){
    const u=unit(a,t);
    for(const side of [-1,1]){
      const point={x:a.x+u.x*20+u.y*32*side,y:a.y+u.y*20-u.x*32*side};
      if(clearWalk(p.core.world,a,point,0)&&p.core.clear(point,t)){a.goal=point;return true;}
    }
  }
  if(o.kind==='guard'){a.goal=o.point;return true;}
  return false;
}
