// Runtime actor identities (including sources of in-flight shots) are encoded as ids.
// Shared map definitions, navigation services and executable callbacks are rebuilt on load.
const staticFields=new Set(['id','type','variant','def','brain','zone','base','template','gear','stats','grants','bindings','bonuses','fieldAbsorb']);
function encode(value,identities){
  if(value==null||typeof value!=='object')return value;
  if(identities.has(value))return {$actor:value.id};
  if(value instanceof Set)return {$set:[...value].map(v=>encode(v,identities))};
  if(Array.isArray(value))return value.map(v=>encode(v,identities));
  return Object.fromEntries(Object.entries(value).filter(([,v])=>typeof v!=='function').map(([k,v])=>[k,encode(v,identities)]));
}
function decode(value,lookup){
  if(value==null||typeof value!=='object')return value;
  if(Object.hasOwn(value,'$actor'))return lookup(value.$actor)||null;
  if(value.$set)return new Set(value.$set.map(v=>decode(v,lookup)));
  if(Array.isArray(value))return value.map(v=>decode(v,lookup));
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decode(v,lookup)]));
}
function fields(a,identities){
  return Object.fromEntries(Object.entries(a).filter(([k,v])=>!staticFields.has(k)&&typeof v!=='function')
    .map(([k,v])=>[k,encode(v,identities)]));
}
export function captureBattle(b){
  const {sim,core}=b, enemies=new Set(sim.enemies);
  // A projectile may outlive the enemy's death animation.
  for(const shot of sim.shots)enemies.add(shot.source);
  const ids=new Set([...core.actors,...sim.targets.values(),...enemies]);
  return {version:1,time:core.time,simTime:sim.time,rng:b.randomState,steps:b.steps,kills:b.kills,
    remainder:b.clock.remainder,hitstop:b.hitstop,nextId:sim.nextId,nextWake:sim.nextWake,hero:fields(b.p,ids),heroGear:{...b.p.gear},
    party:b.party.snapshot(),enemies:[...enemies].map(e=>({id:e.id,type:e.type,variant:e.variant,orphan:!sim.enemies.includes(e),
      zone:e.zone?.point.p.key,state:fields(e,ids)})),shots:encode(sim.shots,ids),bullets:encode(core.bullets,ids),
    areas:encode(core.zones,ids),hazards:encode(sim.hazards||[],ids),spawner:sim.spawner.zones.map(z=>({key:z.point.p.key,roster:z.roster,quota:z.quota,next:z.next,sequence:z.sequence})),
    spawnTimer:sim.spawner.timer};
}
export function restoreBattle(b,s){
  if(!s||s.version!==1)throw Error('战场存档版本无法读取');
  const {sim,core}=b;
  for(const e of sim.enemies)core.actors.delete(e);
  sim.enemies=[];sim.shots=[];sim.effects=[];core.bullets=[];core.zones=[];
  const byId=new Map([[b.p.id,b.p]]);
  for(const e of s.enemies){
    const zone=sim.spawner.zones.find(z=>z.point.p.key===e.zone);
    const add=e.variant?sim.addVariant.bind(sim,e.variant):sim.add.bind(sim,e.type);
    const actor=add({x:e.state.x,y:e.state.y},zone);
    actor.id=e.id;byId.set(e.id,actor);
    if(e.orphan){core.actors.delete(actor);sim.enemies.pop();}
  }
  const lookup=id=>byId.get(id)||sim.targets.get(id)||[...core.actors].find(a=>a.id===id);
  core.time=s.time;sim.time=s.simTime;
  b.party.restore(s.party,lookup);
  Object.assign(b.p,decode(s.hero,lookup));if(s.heroGear)b.p.gear={...s.heroGear};
  for(const e of s.enemies)Object.assign(byId.get(e.id),decode(e.state,lookup));
  sim.shots=decode(s.shots,lookup);core.bullets=decode(s.bullets,lookup);core.zones=decode(s.areas,lookup);
  sim.hazards=decode(s.hazards,lookup);
  for(const z of sim.spawner.zones){
    const saved=s.spawner.find(v=>v.key===z.point.p.key);
    if(saved)Object.assign(z,{quota:saved.quota,sequence:saved.sequence,next:saved.next,roster:saved.roster});
  }
  sim.spawner.timer=s.spawnTimer;sim.nextId=s.nextId;sim.nextWake=s.nextWake;
  b.clock.remainder=Math.max(0,s.remainder);b.kills=s.kills;b.steps=s.steps;b.hitstop=s.hitstop;b.randomState=s.rng;
  b.squadPanel.rebuild();b.renderer.follow(b.p,0,true);
}
