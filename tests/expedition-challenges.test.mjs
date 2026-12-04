import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Combat, initialize, armorLevel} from '../game/combat/core.js';
import {starter,heroBase,skills} from '../game/combat/catalog.js';
import {EnemySystem} from '../game/enemies/simulation.js';
import {VARIANTS} from '../game/enemies/variants.js';
import {wallHit} from '../game/enemies/geometry.js';
import {MODIFIERS,offerModifiers,applyModifiers} from '../game/expedition/modifiers.js';
import {EVENT_TYPES,createEvent,chooseEvent,tickEvent,eventMarks,eventHint} from '../game/expedition/challenges.js';

const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const catalog=json('../game/enemies/catalog.json'),atlas=json('../art/enemies/atlas.json');
function fixture(){
  const walls=[],rewards=[],events=[],signals=[],world={regions:[],points:()=>[],solids:{query:()=>walls},
    navigation:()=>({w:128,h:128,edges:Array(16384).fill(1)}),findPath:()=>[],
    canSweep(x,y,xx,yy,pad){return wallHit(this,{x,y},{x:xx,y:yy},pad||0)===Infinity;},emit(){},move(a,dx,dy){a.x+=dx;a.y+=dy;}};
  const sim=new EnemySystem(world,catalog,atlas,{random:()=>.1,onEvent:(type,data)=>signals.push({type,data})});
  const core=new Combat(world,(type,e)=>{events.push({type,...e});if(type==='hit'&&e.target.def)sim.react(e.target,e.source,e.interrupt);});
  sim.onSpawn=e=>{initialize(e,{hp:e.def.hp,radius:e.radius,speed:e.def.speed});core.add(e);};
  const p=core.add(initialize({x:440,y:350,id:'cendu',facing:'right',faction:'party'},heroBase,starter));
  p.hurt=(amount,source)=>core.strike(source,p,{damage:amount});sim.register(p);
  const battle={sim,core,p,party:{members:[]}};
  const ctx={battle,reward:(key,reward)=>{assert(!rewards.some(r=>r.key===key));rewards.push({key,reward});return true;}};
  const frame=(sec=1/60)=>{const n=Math.round(sec*60);for(let i=0;i<n;i++){core.tick(1/60);sim.tick(1/60,{x:0,y:0,w:800,h:600},[p]);}};
  return {walls,sim,core,p,ctx,battle,events,rewards,signals,frame};
}
test('精英猎犬两次独立预警，可通过控制取消第二跳',()=>{
  for(const cut of [false,true]){
    const {sim,p,frame,signals,core}=fixture();p.invulnerable=true;
    const e=sim.addVariant('eliteHound',{x:p.x-58,y:p.y});frame(.1);
    assert.equal(e.state,'windup');
    if(cut)core.strike(p,e,{damage:1,status:{stun:2}});
    frame(1.25);
    const windups=signals.filter(s=>s.type==='state'&&s.data.state==='windup');
    assert.equal(windups.length,cut?1:2);
  }
});
test('扇阵预警三条射线，筑垒机余震只打外圈，伤害遵守无敌',()=>{
  const {sim,p,frame}=fixture();const d=sim.addVariant('eliteDrone',{x:p.x-130,y:p.y});frame(.1);
  assert.equal(d.lock.rays.length,3);frame(.7);assert.equal(sim.shots.length,0);
  frame(.17);assert.equal(sim.shots.length,3);
  const f=fixture(),h=f.sim.addVariant('eliteHeavy',{x:f.p.x-34,y:f.p.y});f.frame(1.03);
  assert.equal(f.p.hp,76);const {x,y}=h.lock.center;assert.equal(f.sim.hazards.length,1);
  Object.assign(f.p,{x:x+76,y});f.frame(1);assert.equal(f.p.hp,58);
  const g=fixture();g.p.invulnerable=true;g.sim.addVariant('eliteHeavy',{x:g.p.x-34,y:g.p.y});g.frame(2.2);assert.equal(g.p.hp,100);
});
test('中央安保机依次锁定、冲压和散热，躲开预警可以零伤，维修全场最多两机',()=>{
  const {sim,p,frame,core}=fixture(),b=sim.addVariant('securityBoss',{x:p.x-80,y:p.y});
  frame(.1);assert.equal(b.challenge.phase,'rail');assert.equal(armorLevel(b),1);
  p.y+=35;frame(1.4);assert.equal(p.hp,100);
  while(b.challenge.phase!=='crush')frame(1/60);
  assert.equal(armorLevel(b),1);frame(.45);assert.equal(armorLevel(b),2);
  const hp=b.hp,result=core.strike(p,b,{damage:12,breakPower:1});assert.equal(b.hp,hp-3);assert(!result.interrupt);
  p.invulnerable=true;frame(1);assert(sim.hazards.length>0);assert.equal(p.hp,100);
  const phases=new Set();
  for(let i=0;i<60*65;i++){frame();if(b.state==='windup')phases.add(b.challenge.phase);}
  assert.deepEqual([...phases].sort(),['crush','rail','vent']);
  assert.equal(b.challenge.summoned,2);assert(b.hp<=b.def.hp);
});
test('冲压路障仅在成型后阻止进入，占圈单位能退出，撤场后可通行',()=>{
  const {sim,p}=fixture(),barrier={kind:'seal',x:p.x+24,y:p.y,radius:15,warm:.5,left:4};
  sim.hazards=[barrier];
  assert(sim.moveBody(p,4,0,0,p.radius));barrier.warm=0;
  assert(!sim.moveBody(p,4,0,0,p.radius));assert(sim.moveBody(p,-4,0,0,p.radius));
  barrier.left=0;assert(sim.moveBody(p,5,0,0,p.radius));
});
test('维修机不能无限恢复或死亡后结算第二份掉落',()=>{
  const {sim,core,p,frame,signals}=fixture(),b=sim.addVariant('securityBoss',{x:p.x-75,y:p.y});
  b.hp=200;p.invulnerable=true; b.challenge.summoned=2;
  const drone=sim.addVariant('repairDrone',{x:b.x-40,y:b.y});drone.challenge.parent=b.id;
  frame(15);assert.equal(b.hp,248);assert(!sim.enemies.includes(drone));
  assert.equal(signals.filter(e=>e.type==='drop').length,0);
  const d=sim.addVariant('repairDrone',{x:b.x-40,y:b.y});d.challenge.parent=b.id;
  core.strike(p,d,{damage:99});frame(1);
  assert.equal(signals.filter(e=>e.type==='drop').length,1);
});
test('6类事件明示奖励及风险，安全选项仅能领取一次，远程触发无效',()=>{
  for(const [type,def] of Object.entries(EVENT_TYPES)){
    const {ctx,p,rewards}=fixture();const e=createEvent('a',type,p,1);
    for(const c of def.choices)assert(c.risk&&c.reward&&c.label);
    let id=def.choices[0].id;if(type==='repair'){id='patch';p.hp=60;}
    p.x+=100;assert.equal(chooseEvent(e,id,ctx),false);p.x-=100;
    assert(chooseEvent(e,id,ctx));assert.equal(e.status,'complete');
    assert.equal(chooseEvent(e,id,ctx),false);assert.equal(tickEvent(e,1,ctx),false);
    assert.equal(rewards.length,type==='repair'?0:1);
  }
});
test('电网同步命中敌我，失败不发奖励；双中继可以由一人顺序接通，中途进度可读档',()=>{
  const f=fixture(),{ctx,p,sim}=f,e=createEvent('grid1','grid',p,3);
  const target=sim.add('hound',{x:p.x+9,y:p.y});chooseEvent(e,'tap',ctx);
  tickEvent(e,3,ctx);assert.equal(p.hp,88);assert.equal(target.hp,36);
  p.x+=151;tickEvent(e,1,ctx);assert.equal(e.status,'failed');assert.equal(f.rewards.length,0);
  const g=fixture(),r=createEvent('relay1','relay',g.p,4);
  assert(chooseEvent(r,'link',g.ctx));assert.equal(eventMarks(r).length,2);
  g.sim.enemies[0].x=r.x;g.sim.enemies[0].y=r.y;tickEvent(r,1,g.ctx);assert.equal(r.marks[0].progress,0);
  g.sim.enemies[0].x+=90;tickEvent(r,4,g.ctx);
  const restored=JSON.parse(JSON.stringify(r));
  Object.assign(g.p,{x:r.marks[1].x,y:r.marks[1].y});tickEvent(restored,4,g.ctx);
  assert.equal(restored.status,'complete');assert.equal(g.rewards[0].reward.modPick,1);
});
test('信标可脱离追击；试验武器仅发一次，击破指定精英后才有正式奖励',()=>{
  for(const type of ['beacon','trial']){
    const f=fixture(),{p,ctx,sim,core,rewards}=f,e=createEvent(type,type,p,2);
    assert(chooseEvent(e,type==='trial'?'accept':'broadcast',ctx));assert.equal(e.status,'active');assert(eventHint(e));
    assert.equal(e.units.length,type==='trial'?1:3);assert.equal(rewards.length,1);
    const copy=structuredClone(e);assert(!chooseEvent(copy,copy.choice,ctx));
    if(type==='trial'){
      assert(rewards[0].reward.equipment[0].temporary);assert.equal(sim.enemies[0].variant,'eliteHeavy');
      core.strike(p,sim.enemies[0],{damage:900});assert.equal(e.status,'active');
    }else p.x+=223;
    tickEvent(e,.01,ctx);assert.equal(e.status,'complete');assert.equal(rewards.length,2);
  }
});
test('改装抽取按种子和队伍过滤，专属互斥；实际技能前摇、耗能、命中范围、弹容量与换装后还原',()=>{
  const f=fixture(),{p,battle,core}=f;
  assert.equal(Object.keys(MODIFIERS).length,18);assert.equal(Object.keys(VARIANTS).length,5);
  const first=offerModifiers([],100,[],starter,18);
  assert(!first.some(id=>id.startsWith('novi_')||id.startsWith('lia_')||id==='squad_relay'||id==='sweep'));
  assert.deepEqual(first,offerModifiers([],100,[],starter,18));assert.notDeepEqual(first,offerModifiers([],101,[],starter,18));
  assert(!offerModifiers(['lia_lance','quickstep'],2,['lia','novi'],starter,18).some(id=>['lia_fan','overdrive','quickstep'].includes(id)));
  applyModifiers(battle,['sabot','quickstep','dense_guard']);assert.equal(p.grants.ammo.max,6);
  assert(core.use(p,'dash',{point:{x:p.x+15,y:p.y}}));assert.equal(p.pools.stamina,75);
  assert(Math.abs(p.dash.duration-.14)<.001);assert.equal(skills.step.duration,.2);core.tick(.2);
  assert(core.use(p,'q'));assert.equal(p.shield,65);assert.equal(p.shieldTime,1.5);
  applyModifiers(battle,[]);assert.equal(p.grants.ammo.max,8);assert.deepEqual(p.runTraits,{});
});
