import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Combat,initialize} from '../game/combat/core.js';
import {heroBase,starter} from '../game/combat/catalog.js';
import {EnemySystem} from '../game/enemies/simulation.js';
import {wallHit} from '../game/enemies/geometry.js';
import {Party} from '../game/squad/party.js';
import {quantum} from '../game/squad/novi.js';

const step=1/60;
function fixture(ids=['lia','novi']){
  const events=[],walls=[];
  const world={points:()=>[],regions:[],solids:{query:()=>walls},navigation:()=>({w:64,h:64,edges:new Uint8Array(4096).fill(1)}),
    canSweep(x,y,xx,yy,pad=0){return wallHit(this,{x,y},{x:xx,y:yy},5+pad)===Infinity;},move(a,x,y){a.x+=x;a.y+=y;},findPath:()=>[]};
  const sim=new EnemySystem(world,{types:{},tables:{}},{});let p;
  const core=new Combat(world,(type,e)=>{events.push({type,...e});if(type==='hit')p.struck(e);p.notify(type,e);});
  const leader=core.add(initialize({id:'cendu',faction:'party',facing:'right',x:90,y:110,hurt:()=>{}},heroBase,starter));sim.register(leader);
  p=new Party(core,sim,leader);assert(p.setRoster(ids));const a=p.members.find(m=>m.id==='novi'),lia=p.members.find(m=>m.id==='lia');
  if(a)Object.assign(a,{x:115,y:110});if(lia)Object.assign(lia,{x:100,y:130});
  for(const m of p.members){for(const k in m.auto)m.auto[k]=false;p.order(m,'guard',{point:{x:m.x,y:m.y}});}
  const enemy=(id=1,x=180,y=116)=>core.add(initialize({id,faction:'machine',facing:'left',x,y},{hp:500,speed:0,radius:6}));
  const run=(seconds,active=true)=>{for(let i=0;i<Math.round(seconds/step);i++){if(active)p.tick(step);core.tick(step);}};
  const cast=(key,point,target)=>{assert(p.cast(a,key,{point,target}),key);run(.50);};
  return {p,a,lia,leader,sim,core,enemy,run,cast,events,walls};
}
test('两底盘共用供能，回收保留耐久和寿命，前摇内非法落点不付费',()=>{
  const {p,a,core,sim,cast,run,walls}=fixture();
  assert.equal(a.pools.energy,85);assert(!p.ready(a,'recall'));assert(!p.ready(a,'overclock'));
  const point={x:141,y:108};
  assert(p.cast(a,'deploy',{point}));walls.push({x:134,y:103,w:15,h:8});run(.32);
  assert(!a.cooldowns.quantumDeploy);assert(a.pools.energy>85);assert.equal(sim.targets.size,3);
  walls.length=0;cast('deploy',point);assert.equal(sim.targets.size,4);
  const d=a.quantum.slots[0],receiver=sim.targets.get(d.id);receiver.hurt(22);
  const rem=d.life;cast('recall',point);const packedLife=d.life;assert.equal(d.hp,42);assert(packedLife<=rem);
  run(4);assert.equal(d.life,packedLife);cast('deploy',point);
  assert.equal(d.hp,42);assert(d.life<packedLife);assert.equal(receiver.hurt(100).hit,false);assert.equal(d.hp,42);
  cast('screen',{x:99,y:96});assert.equal(sim.targets.size,5);assert(!p.ready(a,'deploy'));
  run(2);cast('overclock');const duration=a.quantum.boost;assert(duration>4&&duration<5);
  // Recalling one device does not refresh the fixed overclock clock.
  cast('recall',point);assert(a.quantum.boost<duration);assert(!p.cast(a,'overclock',{}));
  run(5);assert.equal(a.quantum.boost,0);assert(a.cooldowns.quantumOverclock>10);
});
test('屏障按实际防御消耗单一耐久，无敌不扣盾，场内引导保护与范围边界',()=>{
  const {a,p,lia,leader,core,enemy,cast,run,walls}=fixture(),t=enemy(),point={x:112,y:138};
  cast('screen',point);const d=a.quantum.slots[0],before=lia.hp;
  assert(p.cast(lia,'beam',{point:t}));run(.33);assert(lia.action?.beam);
  leader.invulnerable=true;assert(!core.strike(t,leader,{damage:20}).hit);assert.equal(d.hp,64);
  const hit=core.strike(t,lia,{damage:16});assert.equal(hit.absorbed,16);assert(!hit.interrupt);assert(lia.action?.beam);assert.equal(lia.hp,before);assert.equal(d.hp,48);
  walls.push({x:104,y:124,w:4,h:30});assert.equal(core.strike(t,lia,{damage:6}).absorbed,0);walls.length=0;
  leader.invulnerable=false;leader.x=330;assert.equal(core.strike(t,leader,{damage:18}).absorbed,0);
  assert.equal(core.strike(t,lia,{damage:70}).absorbed,48);assert.equal(d.hp,0);assert.equal(d.kind,null);assert(d.repair>0);
});
test('自主部署、集火排位、有效打断羁绊、冷却与分射互斥边界',()=>{
  const {a,p,lia,core,enemy,cast,run,events}=fixture(),t=enemy(41,190,115),t2=enemy(42,175,132);
  a.auto.deploy=true;p.think(a);assert.equal(a.action?.id,'quantumDeploy');run(.45);
  a.auto.deploy=false;p.order(a,'attack',{target:t2});const slot=a.quantum.slots[0];
  slot.fire=0;run(.02);assert.equal(slot.lastTarget,t2.id);
  t.state='idle';const en=a.pools.energy;core.strike(lia,t,{damage:1});assert.equal(a.pools.energy,en);
  t.state='windup';core.strike(lia,t,{damage:1});assert.equal(a.pools.energy,Math.min(en+6,100));
  core.strike(lia,t,{damage:1});assert.equal(events.filter(e=>e.type==='squadBond').length,1);
  p.setTactics(['novi_focus','novi_spread','lia_lance','lia_fan']);p.setTactics(p.tactics);
  assert.deepEqual(p.tactics,['lia_fan','novi_spread']);assert.equal(lia.template.skills.holyBeam.width,27*1.7);
  core.bullets=[];slot.fire=0;run(.02);assert.equal(core.bullets.length,2);assert(core.bullets.every(b=>b.spec.damage===9));
  p.setTactics(['novi_focus']);slot.fire=0;core.bullets=[];run(.02);assert.equal(core.bullets[0].spec.damage,18);
  p.setTactics(['novi_economy']);assert.equal(a.template.skills.quantumScreen.cost.energy,21);assert.equal(lia.template.skills.holyBeam.width,27);
});
test('瞄准优先、队员独立命令、撤下装置与重组阵容',()=>{
  const {p,a,lia,leader,enemy,core,cast,run}=fixture(),t=enemy();
  p.select(a);for(const k in a.auto)a.auto[k]=true;
  assert(p.aim('screen'));p.think(a);assert(!a.action);assert.equal(p.aiming.key,'screen');assert(p.confirm({x:123,y:136}));run(.46);
  p.order(lia,'guard',{point:lia});p.order(a,'attack',{target:t});assert.equal(lia.order.kind,'guard');assert.equal(a.order.target,t);
  const slots=a.quantum.slots;assert.equal(leader.stats.defense,1);assert(p.setRoster(['lia']));assert.equal(slots.filter(d=>d.kind).length,0);assert.equal(leader.stats.defense||0,0);
  assert(p.setRoster([]));assert(!p.selected);assert(p.setRoster(['novi']));assert.equal(p.members.length,1);assert.equal(p.selected.id,'novi');
  assert(!p.setRoster(['lia','lia']));assert(!p.setRoster(['phantom']));
});
test('JSON读档恢复设备耐久、供能、锁定敌人、进行中的前摇及冷却；同一快照多次还原不复制',()=>{
  const f=fixture(),t=f.enemy(47);f.cast('deploy',{x:138,y:115});f.run(.3);
  const q=f.a.quantum.slots[0];f.sim.targets.get(q.id).hurt(17);f.p.setTactics(['novi_economy']);f.p.order(f.a,'attack',{target:t});
  assert(f.p.cast(f.a,'primary',{target:t}));f.run(.04,false);f.a.goal=t;
  const data=JSON.parse(JSON.stringify(f.p.snapshot()));const clean=fixture([]),t2=clean.enemy(47);
  clean.core.time=f.core.time;
  for(let i=0;i<2;i++)assert(clean.p.restore(data));
  const a=clean.p.members.find(m=>m.id==='novi');assert.equal(a.order.target,t2);assert.equal(a.action.target,t2);assert.deepEqual(a.goal,{x:t.x,y:t.y});
  assert.equal(clean.sim.targets.size,4);assert.equal(a.quantum.slots[0].hp,47);assert.equal(a.quantum.slots[0].life,q.life);
  assert.deepEqual(a.pools,f.a.pools);assert.deepEqual(a.cooldowns,f.a.cooldowns);assert.deepEqual(clean.p.tactics,f.p.tactics);
  clean.run(.65,false);assert(t2.hp<500);
});
