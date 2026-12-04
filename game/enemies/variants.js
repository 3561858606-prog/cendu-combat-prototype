import {behaviors} from './behaviors.js';
import {circleHit, distance, unit, wallHit} from './geometry.js';

export const VARIANTS = {
  eliteHound: {base:'hound', name:'裂步猎犬', color:'#ff987d', hp:88, damage:12, sense:310, leash:490, interval:1.6, timing:{windup:500,recover:430}, counter:'两次扑击分别锁向，第一次落地时留出第二次横移。'},
  eliteDrone: {base:'drone', name:'扇阵无人机', color:'#67ead2', hp:90, damage:10, interval:1.8, sense:340, leash:500, timing:{windup:880}, counter:'扇形三发之间有间隙，掩体可以截断全部弹道。'},
  eliteHeavy: {base:'heavy', name:'回震筑垒机', color:'#ffca77', hp:198, damage:24, interval:2.2, sense:280, leash:480, timing:{windup:950}, counter:'第一震落在内圈，延迟余震只击中外环，可以向内回穿。'},
  securityBoss: {base:'heavy',name:'中央安保机',color:'#ff8171',hp:1550,damage:22,range:190,speed:55,sense:410,leash:650,targetRadius:17,spacing:[25,19],padding:4,blastRadius:45,interval:.7,hitHeight:38,timing:{windup:1300,attack:360,recover:920,hit:300},counter:'轨道炮可打断，冲压红圈生效前离开。散热时打本体，或优先拆维修机。'},
  repairDrone: {base:'drone',name:'维修无人机',color:'#8ae7a0',hp:32,damage:0,speed:90,range:110,sense:300,leash:600,timing:{windup:900,recover:750},counter:'绿色维修光束可打断，单机全程最多修复三次。'}
};
export const bossRules = {cycle:['rail','crush','vent'], maxDrones:2, maxRepairs:3, repair:16, shellDefense:9, ventSeconds:3.8, railRange:224, railRadius:7, crushRange:118, sealRadius:20};
export const phaseName = {rail:'锁定与充能',crush:'冲压与封路',vent:'散热与维修'};

export function variantDef(catalog,id) {
  const variant=VARIANTS[id];
  if(!variant)throw Error('未知敌人变体 '+id);
  const base=catalog.types[variant.base];
  return {...base,...variant,timing:{...base.timing,...variant.timing}};
}

export function placeNearby(sim, anchor, def, distances=[46,66,88], offset=0) {
  for(const gap of distances)for(let i=0;i<20;i++) {
    const angle=(i+offset)*Math.PI/10,point={x:anchor.x+Math.cos(angle)*gap,y:anchor.y+Math.sin(angle)*gap};
    if(sim.free(point,def)&&sim.hasExit(point,def.padding)&&sim.visible(anchor,point))return point;
  }
  return null;
}

function axisLock(sim,e,target,range) {
  const start={x:e.x,y:e.y},u=unit(start,target);
  const far={x:e.x+u.x*range,y:e.y+u.y*range};
  const t=Math.min(1,wallHit(sim.world,start,far,1));
  return {start,u,end:{x:e.x+u.x*range*t,y:e.y+u.y*range*t}};
}
function turn(u,angle) {
  return {x:u.x*Math.cos(angle)-u.y*Math.sin(angle),y:u.x*Math.sin(angle)+u.y*Math.cos(angle)};
}
const twinHound={
  ...behaviors.pounce,
  lock(sim,e,t) {
    const lock=behaviors.pounce.lock(sim,e,t);
    e.challenge.second=!e.challenge.second;
    return lock;
  },
  afterRecover(sim,e) {
    if(!e.challenge.second||!e.target?.hp||!sim.visible(e,e.target)||distance(e,e.target)>e.def.range+18)return false;
    // Relock on the visible new lane. The second pounce gets its own full tell.
    sim.face(e,e.target.x-e.x,e.target.y-e.y);sim.set(e,'windup');e.lock=this.lock(sim,e,e.target);return true;
  }
};
const fanDrone={
  ...behaviors.ranged,
  lock(sim,e,t) {
    const lock=behaviors.ranged.lock(sim,e,t);
    lock.rays=[-.23,0,.23].map(angle=>{
      const u=turn(lock.u,angle),d=e.def.projectileLife*e.def.projectileSpeed;
      const far={x:lock.start.x+u.x*d,y:lock.start.y+u.y*d};
      const k=Math.min(1,wallHit(sim.world,lock.start,far,2));
      return {u,end:{x:lock.start.x+u.x*d*k,y:lock.start.y+u.y*d*k}};
    });
    return lock;
  },
  strike(sim,e) {
    if(!sim.visible(e,e.lock.start))return;
    for(const {u} of e.lock.rays){
      const angle=Math.atan2(u.y,u.x);
      sim.shots.push({...e.lock.start,u,angle,source:e,life:e.def.projectileLife,age:0});
    }
    sim.effect('muzzle',e.lock.start,Math.atan2(e.lock.u.y,e.lock.u.x),16);
  }
};
const ringHeavy={
  ...behaviors.slam,
  strike(sim,e) {
    behaviors.slam.strike(sim,e);
    sim.hazards.push({...e.lock.center,kind:'ring',radius:85,inner:e.def.blastRadius+4,warm:.93,left:1.06,wait:.93,period:2,damage:18,owner:e.id});
  }
};
function bossPhase(e){return bossRules.cycle[e.challenge.next%bossRules.cycle.length];}
const security={
  choose(sim,e,t,d) {
    if(sim.time<e.challenge.ventUntil)return 'hold';
    const phase=bossPhase(e);
    return d<=(phase==='crush'?bossRules.crushRange:e.def.range) && sim.visible(e,t)?'windup':'chase';
  },
  lock(sim,e,t) {
    const phase=bossPhase(e);
    e.challenge.phase=phase;e.challenge.next++;
    if(phase==='rail')return {...axisLock(sim,e,t,bossRules.railRange),rail:true};
    if(phase==='crush'){
      const center={x:t.x,y:t.y},u=unit(e,t);
      const seals=[-1,1].map(sign=>({x:center.x-sign*u.y*48,y:center.y+sign*u.x*48}))
        .filter(q=>sim.world.canSweep(q.x,q.y,q.x,q.y,0)&&sim.visible(center,q));
      return {center,seals};
    }
    e.challenge.ventUntil=sim.time+bossRules.ventSeconds;
    if(e.challenge.summoned<bossRules.maxDrones){
      const def=variantDef(sim.catalog,'repairDrone'),place=placeNearby(sim,e,def,[40,57,74]);
      if(place){
        const drone=sim.addVariant('repairDrone',place);
        drone.challenge.parent=e.id;e.challenge.summoned++;
      }
    }
    return {vent:true};
  },
  strike(sim,e) {
    const lock=e.lock,phase=e.challenge.phase;
    if(phase==='rail'){
      sim.effect('muzzle',e,Math.atan2(lock.u.y,lock.u.x),23);
      for(const t of sim.opponents(e))
        if(circleHit(lock.start,lock.end,t,bossRules.railRadius+t.radius)!==Infinity&&sim.visible(e,t))sim.damage(e,t);
      return;
    }
    if(phase==='crush'){
      behaviors.slam.strike(sim,e);
      for(const q of lock.seals)sim.hazards.push({...q,kind:'seal',radius:bossRules.sealRadius,inner:0,warm:.8,left:5,wait:.8,period:1.25,damage:12,owner:e.id});
      return;
    }
  }
};
const repair={
  choose(){return 'windup';},
  lock(){return {repair:true};},
  strike(sim,e) {
    const boss=sim.enemies.find(t=>t.id===e.challenge.parent&&t.hp>0);
    if(!boss||e.challenge.repairs>=bossRules.maxRepairs||distance(e,boss)>115||!sim.visible(e,boss))return;
    if(boss.hp>=boss.def.hp)return;
    boss.hp=Math.min(boss.def.hp,boss.hp+bossRules.repair);e.challenge.repairs++;sim.effect('pulse',boss,0,0,20);
  }
};
const brains={eliteHound:twinHound,eliteDrone:fanDrone,eliteHeavy:ringHeavy,securityBoss:security,repairDrone:repair};
export function installVariant(sim,e,id) {
  e.variant=id;e.challenge={next:0,phase:null,ventUntil:0,summoned:0,repairs:0,second:false};
  e.brain=brains[id];
  if(id==='securityBoss'){
    if(e.stats)Object.defineProperty(e.stats,'defense',{
      configurable:true,enumerable:true,get:()=>sim.time<e.challenge.ventUntil?0:bossRules.shellDefense
    });
    e.reactionArmor=()=> {
      if(e.state==='windup'&&e.challenge.phase==='crush'&&e.age>.33)return 2;
      if(e.state==='attack'&&e.challenge.phase==='crush')return 2;
      return sim.time<e.challenge.ventUntil||e.state==='recover'?0:1;
    };
  }
}
export function updateRepair(sim,e,dt) {
  const boss=sim.enemies.find(t=>t.id===e.challenge.parent && t.hp>0);
  if(!boss||e.challenge.repairs>=bossRules.maxRepairs){
    // Decommissioning is not a kill; never emit a second loot event.
    e.finished=true;return;
  }
  if(['windup','attack','recover','hit','death'].includes(e.state))return false;
  if(distance(e,boss)>102||!sim.visible(e,boss)){sim.set(e,'chase');sim.navigate(e,boss,dt);return true;}
  if(sim.time>=e.ready&&boss.hp<boss.def.hp){sim.set(e,'windup');e.lock={repair:true};}
  return true;
}
export function tickHazards(sim,dt) {
  for(const h of sim.hazards) {
    h.left-=dt;h.warm-=dt;h.wait-=dt;
    if(h.wait>0||h.left<0)continue;
    h.wait+=h.period;
    const owner=sim.enemies.find(e=>e.id===h.owner&&e.hp>0);
    if(!owner)continue;
    sim.effect('pulse',h,0,0,h.radius);
    for(const target of sim.opponents(owner)) {
      const d=distance(h,target);
      if(d<=h.radius+target.radius&&d+(target.radius||0)>=h.inner&&sim.visible(h,target))target.hurt(h.damage,owner);
    }
  }
  sim.hazards=sim.hazards.filter(h=>h.left>0&&sim.enemies.some(e=>e.id===h.owner&&e.hp>0));
}
