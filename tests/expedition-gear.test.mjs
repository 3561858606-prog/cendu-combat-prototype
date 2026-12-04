import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ExpeditionStore} from '../game/expedition/store.js';
import {gearCatalog,economy,lootPool,instanceStats,salvageValue,compareItems} from '../game/expedition/gear.js';
import {Combat,initialize,configure} from '../game/combat/core.js';
import {heroBase,starter} from '../game/combat/catalog.js';

class MemoryStorage {
  entries=new Map();
  getItem(key){return this.entries.get(key)??null;}
  setItem(key,value){this.entries.set(key,value);}
}
function fixtures(walls=[]){
  const events=[],combat=new Combat({solids:{query:()=>walls},move(a,x,y){a.x+=x;a.y+=y;}},(type,e)=>events.push({type,...e}));
  const actor=(id,faction,x,y=0,gear={})=>combat.add(initialize({id,faction,x,y},heroBase,gear));
  const hero=actor('cendu','party',0,0,starter);
  const advance=seconds=>{for(let i=0;i<Math.ceil(seconds*60);i++)combat.tick(1/60);};
  return {combat,hero,events,actor,advance};
}
test('12 个随机掉落条目、15 件原有装备、每种来源稳定去重、图鉴跨失败保留',()=>{
  const s=new ExpeditionStore(new MemoryStorage());
  assert.equal(lootPool.length,12);assert.equal(s.inventory().length,15);
  assert.equal(new Set(lootPool).size,12);
  assert(s.start(21,['lia','novi']));const before=s.state.revision;
  const sources=['enemy-42','chest-sw','station:relay','boss'];
  for(const id of sources){assert(s.pickup(id,'reflector'));assert(!s.pickup(id,'reflector'));}
  assert.equal(s.state.run.loot.length,4);assert.equal(s.state.revision,before+4);
  assert(s.reward('payout',{materials:7,supply:8}));assert(s.settle('death'));
  assert(s.state.profile.discovered.includes('reflector'));assert.equal(s.inventory().length,15);
  assert.equal(s.state.profile.materials,3);assert.equal(s.state.lastReport.lost.length,4);assert.equal(s.state.lastReport.discardedSupply,8);assert.equal(s.state.run,null);
  assert(!s.settle('death'));assert.equal(s.state.profile.materials,3);
});
test('三档稳定强化、装备独立属性、拆解代价和已装备保护',()=>{
  const s=new ExpeditionStore(new MemoryStorage()),{hero}=fixtures();
  s.start(0,[]);s.reward('bank',{materials:40,equipment:[{def:'reflector',quality:'rare'}]});const runId=s.state.run.id;
  const rifle=s.state.run.loot[0];assert(!s.smelt(rifle.uid));assert(!s.upgrade(rifle.uid));
  assert(s.equip(rifle.uid,'weapon'));assert(s.apply(hero));assert.equal(hero.stats.power,instanceStats(rifle).power);
  assert(s.settle('victory',runId));assert(!s.smelt(rifle.uid));
  for(let i=0;i<3;i++)assert(s.upgrade(rifle.uid));assert(!s.upgrade(rifle.uid));assert.equal(s.state.profile.materials,14);
  assert.equal(s.inventory().find(i=>i.uid===rifle.uid).rank,3);
  assert(s.apply(hero));assert.equal(hero.stats.power,(3+2)*2);assert(s.unequip('weapon'));assert(s.smelt(rifle.uid));
  assert.equal(s.state.profile.materials,14+salvageValue({...rifle,rank:3}));assert(!s.smelt(rifle.uid));
});
test('在途换装与丢弃、失败保护、试验武器到期和跨局过期回调',()=>{
  const s=new ExpeditionStore(new MemoryStorage());
  s.start(8,[]);const first=s.state.run.id;assert(s.equip('camp-sword','weapon'));assert(!s.discard('camp-pistol'));
  s.reward('case',{equipment:[{def:'penetrator',quality:'rare'},{def:'reflector',temporary:true}]});
  const [mag,trial]=s.state.run.loot;assert(s.equip(trial.uid,'weapon'));assert(!s.equip(mag.uid,'weapon'));
  assert(s.equip(mag.uid,'p1'));assert(!s.discard(mag.uid));assert(s.unequip('p1'));assert(s.discard(mag.uid));assert(!s.pickup('case','penetrator'));
  assert(s.settle('abandon',first));assert.equal(s.loadout().weapon,'pistol');
  s.start(12,[]);assert(!s.settle('extract',first));s.reward('trial',{equipment:[{def:'aftershock',temporary:true}]});
  assert(s.equip(s.state.run.loot[0].uid,'p2'));assert(s.settle('extract'));assert(!s.inventory().some(i=>i.temporary));assert.equal(s.loadout().p2,'');
});
test('检查点同步战利品、断写/配额回滚、过期标签冲突，拒绝未知版本',()=>{
  const disk=new MemoryStorage(),s=new ExpeditionStore(disk),stale=new ExpeditionStore(disk);
  assert(s.start(10,['lia']));assert(!stale.start(20,[]));assert.match(stale.error,/过期/);
  const world={phase:'active',bossHP:23},snapshot=()=>structuredClone(world);s.captureWorld=snapshot;
  assert(s.reward('seeded',{materials:5},r=>{r.stage=2;}));assert.equal(s.state.run.stage,2);
  const after=new ExpeditionStore(disk);assert.equal(after.state.run.world.bossHP,23);assert(!after.reward('seeded',{materials:5}));
  assert(!after.reward('conditional',{materials:9},()=>false));assert.equal(after.state.run.materials,5);
  const committed=JSON.stringify(s.state);disk.setItem=()=>{throw Error('quota');};assert(!s.reward('rejected',{materials:700}));assert.equal(JSON.stringify(s.state),committed);
  assert(!s.settle('victory'));assert(s.state.run);
  const bad=new MemoryStorage();bad.setItem('key',JSON.stringify({version:999}));const future=new ExpeditionStore(bad,'key');
  assert(!future.start(1,[]));assert.equal(bad.getItem('key'),'{"version":999}');
});
test('反射步枪扫掠墙面后命中回程目标，穿透三敌不得二次击中',()=>{
  const wall={x:80,y:-500,w:5,h:1000};
  const {combat,hero,actor,advance,events}=fixtures([wall]);
  const bounce=actor(1,'machine',5,38),behind=actor(2,'machine',110,18);
  configure(hero,{...hero.gear,weapon:'reflector'});
  assert(combat.use(hero,'primary',{point:{x:80,y:20}}));advance(1);
  assert.equal(behind.hp,100);assert(bounce.hp<100);assert.equal(events.filter(e=>e.target===bounce).length,1);assert.equal(combat.bullets.length,0);
  const lane=fixtures(),targets=[30,55,80,105].map((x,i)=>lane.actor(i+10,'machine',x));
  configure(lane.hero,{...lane.hero.gear,p1:'penetrator'});assert.equal(lane.hero.grants.ammo.max,6);
  lane.combat.use(lane.hero,'primary',{point:{x:120,y:0}});lane.advance(.5);
  assert.deepEqual(targets.map(t=>t.hp),[83,83,83,100]);assert.deepEqual(lane.events.filter(e=>e.type==='hit').map(e=>e.target.id),[10,11,12]);
});
test('有效打断、冲刺、实际护盾吸收才蓄能，消耗一次且多个来源不相乘',()=>{
  const {combat,hero,actor,advance,events}=fixtures();
  const ally=actor('lia','party',-30);ally.template={};const t=actor(1,'machine',45);
  configure(hero,{...hero.gear,weapon:'sword',optic:'relayScope',p1:'coupler',p3:'capacitor'});
  combat.strike(ally,t,{damage:1});assert(!hero.gearCharge.interruptShot);
  t.state='windup';t.armor=2;combat.strike(ally,t,{damage:1});assert(!hero.gearCharge.interruptShot);
  t.armor=0;combat.strike(ally,t,{damage:1});assert(hero.gearCharge.interruptShot);
  assert(events.at(-1).effectiveInterrupt);
  hero.shield=8;combat.strike(t,hero,{damage:0});assert(!hero.gearCharge.shieldCounter);
  combat.strike(t,hero,{damage:4});assert(hero.gearCharge.shieldCounter);advance(.4);
  assert(combat.use(hero,'dash',{point:t}));assert(hero.gearCharge.dashShot);advance(.45);
  hero.x=0;const before=t.hp;assert(combat.use(hero,'primary',{point:t}));advance(.4);
  assert.equal(before-t.hp,38);assert.deepEqual(hero.gearCharge,{});
});
test('追加脉冲只一次、无二级触发，屏障完全拦截保护引导，技能钩子使用真实成本',()=>{
  const {hero,actor,combat,events,advance}=fixtures(),target=actor(1,'machine',110);
  configure(hero,{...hero.gear,p1:'aftershock'});hero.modifyRunSkill=(id,spec)=>id==='emp'?{...spec,cost:{energy:11}}:spec;
  const energy=hero.pools.energy;combat.use(hero,'e');assert.equal(hero.pools.energy,energy-11);
  advance(.35);assert.equal(target.hp,100);advance(2);assert.equal(target.hp,91);assert.equal(events.filter(e=>e.type==='echo').length,1);
  assert.equal(events.find(e=>e.target===target).triggered,false);
  hero.action={released:false,spec:{}};hero.fieldAbsorb=()=>8;hero.shield=3;const hit=combat.strike(target,hero,{damage:8});
  assert.equal(hit.loss,0);assert.equal(hit.absorbed,8);assert(!hit.interrupt);assert(hero.action);
  const next=combat.strike(target,hero,{damage:15});assert.equal(next.loss,4);assert(!hero.action);
});

test('装备比较同时汇总实例属性与原有固定属性，展示替换差额',()=>{
  const standard={quality:'common',rank:0};
  const armor={...standard,def:'brace'},shield={...standard,def:'emitter'},enhanced={...armor,rank:1};
  assert.match(compareItems(enhanced,shield),/生命上限 \+29/);
  assert.match(compareItems(shield,armor),/生命上限 -24/);
  assert.match(compareItems(armor,null),/空槽/);
});
