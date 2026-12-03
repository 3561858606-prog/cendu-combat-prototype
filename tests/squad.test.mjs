import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Combat,initialize} from '../game/combat/core.js';
import {heroBase,starter} from '../game/combat/catalog.js';
import {behaviors} from '../game/combat/behaviors.js';
import {EnemySystem} from '../game/enemies/simulation.js';
import {wallHit,distance} from '../game/enemies/geometry.js';
import {Party} from '../game/squad/party.js';
import {lia,landing,bestBeam,squadBehaviors} from '../game/squad/lia.js';

const step=1/60;
function fixture(){
  const events=[],walls=[];
  const world={points:()=>[],regions:[],solids:{query:()=>walls},navigation:()=>({w:64,h:64,edges:new Uint8Array(4096).fill(1)}),
    canSweep(x,y,xx,yy,pad=0){return wallHit(this,{x,y},{x:xx,y:yy},6+pad)===Infinity;},
    move(a,x,y){a.x+=x;a.y+=y;},findPath(){return [];}};
  const sim=new EnemySystem(world,{types:{},tables:{}},{});
  let party;
  const core=new Combat(world,(type,e)=>{events.push({type,...e});if(type==='hit')party.struck(e);party.notify(type,e);},{...behaviors,...squadBehaviors});
  const leader=core.add(initialize({id:'hero',faction:'party',facing:'right',x:80,y:128,hurt:()=>{}},heroBase,starter));sim.register(leader);
  party=new Party(core,sim,leader);
  const a=party.add(lia);Object.assign(a,{x:120,y:128});const point={x:300,y:128};
  function enemy(x=180,y=128){return core.add(initialize({x,y,id:'foe'+core.actors.size,faction:'machine',facing:'left'}, {hp:300,speed:0,radius:6}));}
  function run(seconds,withParty=false){for(let i=0;i<Math.round(seconds/step);i++){if(withParty)party.tick(step);core.tick(step);}}
  return {core,sim,world,events,leader,party,a,enemy,point,run,walls};
}
test('圣光脱战每五秒恢复，上限三层，实际起手落空也只消耗一次',()=>{
  const {core,party,a,run,point,enemy}=fixture();for(const k in a.auto)a.auto[k]=false;
  run(4.9,true);assert.equal(a.charges,0);run(.1,true);assert.equal(a.charges,1);run(14,true);assert.equal(a.charges,3);
  assert.deepEqual(a.grants,{});assert(party.cast(a,'primary',{point}));assert.equal(a.charges,3);
  run(.13);assert.equal(a.charges,2);run(.68);assert(party.cast(a,'primary',{point}));
  core.strike(enemy(),a,{damage:1});run(.2);assert.equal(a.charges,2);
});
test('扇形范围、朝向、同时命中、交替动作和0.8秒攻击节拍',()=>{
  const {a,party,point,enemy,events,run}=fixture(),first=enemy(148),edge=enemy(176),behind=enemy(96);
  assert(party.cast(a,'primary',{point}));run(.13);assert.deepEqual([first.hp,edge.hp,behind.hp],[275,300,300]);
  run(.65);assert(!party.cast(a,'primary',{point}));run(.03);a.charges=2;assert(party.cast(a,'primary',{point}));run(.13);
  assert.deepEqual([first.hp,edge.hp,behind.hp,a.charges],[235,260,300,1]);
  const casts=events.filter(e=>e.type==='release');assert.deepEqual(casts.map(e=>e.variant),[1,0]);assert.equal(casts[1].spec.range,54.6);
});
test('升龙斩再次校验落点，普通霸体击飞0.8秒，超级霸体、闪避、无敌遵守男主规则',()=>{
  for(const [armor,avoid,interrupt,damage] of [[0,null,true,55],[1,null,true,55],[2,null,false,55],[0,'dodging',false,0],[0,'invulnerable',false,0]]){
    const {a,party,enemy,run,core}=fixture(),t=enemy(199);t.armor=armor;if(avoid)t[avoid]=true;
    assert(party.cast(a,'rise',{target:t}));run(.1);assert.equal(t.hp,300-damage);assert.equal(!!t.effects.airborne,interrupt);
    assert.deepEqual([t.x,t.y],[199,128]);assert(distance(a,t)>=a.radius+t.radius);assert.equal(a.facing,'right');assert(a.cooldowns.holyRise>7.9);
    if(interrupt){core.strike(a,t,{damage:1,knock:21});assert.equal(t.x,199);run(.74);assert(t.effects.airborne);run(.08);assert(!t.effects.airborne);}
  }
});
test('墙、拥挤、过远、失效目标和释放前死亡均不会付出升龙斩冷却',()=>{
  for(const condition of ['wall','crowd','far','moved','dead','removed','ally']){
    const {a,party,leader,core,enemy,run,walls,events}=fixture(),t=enemy(200);
    if(condition==='wall')walls.push({x:161,y:80,w:2,h:100});
    if(condition==='crowd')for(let i=0;i<12;i++)enemy(200+Math.cos(i*Math.PI/6)*15,128+Math.sin(i*Math.PI/6)*15);
    if(condition==='far')t.x=255;
    const ok=party.cast(a,'rise',{target:condition==='ally'?leader:t});
    if(['moved','dead','removed'].includes(condition)){assert(ok);if(condition==='moved')t.x=375;if(condition==='dead')t.hp=0;if(condition==='removed')core.actors.delete(t);}
    else assert.equal(ok,false,condition);
    run(.2);assert(!a.cooldowns.holyRise,condition);assert.equal(a.x,120);assert(!events.some(e=>e.type==='blink'));
  }
});
test('光束锁向、六段独立命中、两目标、墙后遮挡，最后一段后停止',()=>{
  const {core,a,point,party,enemy,run,walls,events}=fixture(),t=enemy(168),u=enemy(200,139),outside=enemy(170,155),blocked=enemy(234);
  walls.push({x:216,y:85,w:3,h:85});assert(party.cast(a,'beam',{point}));run(.30);assert.equal(t.hp,300);run(.04);
  assert.equal(t.hp,285);const dir={...a.action.u};a.aim={x:-1,y:0};u.dodging=true;run(.20);u.dodging=false;run(1.25);
  assert.deepEqual([t.hp,u.hp,outside.hp,blocked.hp],[210,225,300,300]);
  const pulses=events.filter(e=>e.type==='beamPulse');assert.deepEqual(pulses.map(e=>e.index),[1,2,3,4,5,6]);assert(pulses.every(e=>e.u.x===dir.x&&e.spec.range===96));
  assert(Math.abs(pulses.at(-1).spec.width-27)<1e-6);assert(a.cooldowns.holyBeam>13);
});
test('光束释放前中断免CD，释放后中断保留CD并立即停止后续段',()=>{
  for(const early of [true,false]){const {a,party,core,enemy,point,run,events}=fixture(),t=enemy(175);
    assert(party.cast(a,'beam',{point}));run(early?.15:.60);const seen=events.filter(e=>e.type==='beamPulse').length,before=t.hp;
    core.strike(t,a,{damage:2});run(2);assert.equal(t.hp,before);assert.equal(events.filter(e=>e.type==='beamPulse').length,early?0:2);
    assert.equal(!!a.cooldowns.holyBeam,!early);assert.equal(seen,early?0:2);
  }
});
test('瞄准独占对应技能，取消、受控、连续下令、敌人死亡及自动开关',()=>{
  const {core,a,enemy,run,party,point}=fixture(),t=enemy(190);
  a.auto.primary=false;a.auto.beam=false;t.state='windup';
  assert(party.aim('rise'));party.think(a);assert(!a.action);assert(party.reserved(a,'rise'));
  party.cancel();party.think(a);assert.equal(a.action.id,'holyRise');assert(!party.confirm(point,t));run(.5);
  a.auto.rise=false;a.cooldowns.holyRise=0;assert(party.aim('rise'));t.hp=0;assert(!party.confirm(point,t));assert(!a.cooldowns.holyRise);
  t.hp=300;party.aim('rise');core.strike(t,a,{damage:1});assert.equal(party.aiming,null);assert(!party.aim('rise'));run(.3);
  assert(party.aim('beam'));assert(party.confirm(point));assert(!party.confirm(point));assert(!party.cast(a,'rise',{target:t}));
});
test('AI优先伙伴威胁，放弃无收益的光束，打断普通预警，保留超霸体和危险追击',()=>{
  const {a,party,enemy,leader}=fixture(),danger=enemy(124,108),other=enemy(148,128);
  danger.state='windup';danger.target=leader;other.state='idle';
  assert(party.targetScore(a,danger)>party.targetScore(a,other));
  other.hp=0;danger.armor=2;party.think(a);assert.notEqual(a.action?.id,'holyRise');assert.notEqual(a.action?.id,'holyBeam');
  a.action=null;danger.armor=1;party.think(a);assert.equal(a.action?.id,'holyRise');
  a.action=null;a.hp=15;a.x=239;party.think(a);assert.equal(a.target,null);assert(distance(a.goal,leader)<50);
});
test('光束候选角度按直线多目标和高价值目标计分，远程切入必须有收益',()=>{
  const {a,party,enemy}=fixture(),t=enemy(180,132),n=enemy(210,138);
  assert(bestBeam(party,a,[t,n]).score>=2);party.think(a);assert.equal(a.action?.id,'holyBeam');
  a.action=null;n.hp=0;t.y=a.y;t.x=208;t.def={behavior:'ranged'};party.think(a);assert.equal(a.action?.id,'holyRise');
});
test('跟随、驻守、撤退、阵型、阵亡、危险休息区及安全复活',()=>{
  const {a,party,core,leader,enemy,run}=fixture(),point={x:155,y:150};for(const k in a.auto)a.auto[k]=false;
  assert(party.order(a,'move',{point}));run(.8,true);assert.equal(a.order.kind,'guard');assert(distance(a,point)<8);
  const pos=party.slot(a);party.formation='rear';assert(party.slot(a).x<pos.x);
  a.x=400;party.order(a,'follow');party.think(a);assert(a.returning);assert(!a.target);
  const foe=enemy(152);party.order(a,'retreat');party.think(a);assert.equal(a.target,null);
  core.strike(foe,a,{damage:999});assert(!a.hp);const rest={kind:'Rest',p:{useX:leader.x,useY:leader.y,radius:42}};
  assert(!party.rest(rest));foe.x=480;assert(!party.rest({...rest,kind:'Door'}));assert(party.rest(rest));assert.equal(a.hp,96);assert.equal(a.auto.beam,false);
  core.strike(foe,a,{damage:999});leader.hp=0;assert(!party.rest(rest));assert(!party.cast(a,'beam',{point}));
});
test('仅测试的单技能队友独立资源、技能成本、组队加成、羁绊事件、集火与退队',()=>{
  const {core,leader,party,a,enemy,run}=fixture(),observed=[];
  const support={id:'test-medic',name:'测试节点',base:{hp:44,speed:70,radius:4},resources:{cells:{max:2,start:2}},
    bindings:{aid:'pulse'},skills:{pulse:{name:'修复',kind:'heal',aim:'self',heal:10,cost:{cells:1},windup:.15,cooldown:2,commitOnRelease:true}},
    bonuses:{leader:{defense:3}},onPartyEvent(p,owner,type){observed.push(type);},decide(p,m){m.goal=null;return true;}};
  const b=party.add(support);assert.deepEqual(Object.keys(b.bindings),['aid']);assert.equal(b.pools.cells,2);assert.equal(leader.stats.defense,3);
  const t=enemy();assert(party.order(a,'focus',{target:t}));assert.equal(b.order.target,t);assert.equal(leader.marked,t);
  b.hp=20;assert(party.cast(b,'aid',{}));assert.equal(b.pools.cells,2);core.strike(t,b,{damage:1});run(.30);assert.equal(b.pools.cells,2);
  party.select(b);assert(party.aim('aid'));run(.2);assert.equal(b.pools.cells,1);assert(b.cooldowns.pulse);assert(observed.includes('release'));
  party.remove(b);assert.equal(leader.stats.defense||0,0);assert(!core.actors.has(b));assert(observed.includes('join')&&observed.includes('leave'));
});
test('超级霸体的震地范围使用敌人锁定圆心，队友主动离开命中圈',()=>{
  const {a,party,enemy}=fixture(),heavy=enemy(140);heavy.armor=2;heavy.type='heavy';heavy.state='windup';
  heavy.lock={center:{x:137,y:128}};heavy.def={blastRadius:46};party.think(a);
  assert(!a.action);assert(a.goal&&distance(a.goal,heavy.lock.center)>heavy.def.blastRadius);
});
test('角色模块可注册独立技能行为，连续选择无效技能会撤销旧瞄准',()=>{
  const {core,party,a,run,leader}=fixture();
  const probe={id:'test-observer',base:{hp:10,speed:40,radius:3},bindings:{ping:'scan'},skills:{scan:{kind:'localScan',aim:'self',cooldown:1,commitOnRelease:true}},behaviors:{localScan({actor}){actor.scans=(actor.scans||0)+1;}}};
  const b=party.add(probe);assert(party.cast(b,'ping',{}));assert.equal(b.scans,1);assert.equal(b.cooldowns.scan,1);
  assert.equal(core.behaviors.localScan,undefined);assert(party.aim('beam'));a.cooldowns.holyRise=2;
  assert(!party.aim('rise'));assert(!party.aiming);run(.05);assert(leader.hp>0);
});
test('通用控制器可使用自定义普攻键自主索敌出手，不要求主操作名或专属决策',()=>{
  const {party,core,a,enemy,run}=fixture();
  const basic={id:'probe',name:'测试探头',base:{hp:48,radius:4,speed:75},bindings:{ray:'testRay'},basicAttack:'ray',
    skills:{testRay:{kind:'area',aim:'direction',shape:'rect',range:75,width:10,damage:4,cooldown:.4,windup:.05,recovery:.16}}};
  const bot=party.add(basic),t=enemy(bot.x+42,bot.y);for(const key in a.auto)a.auto[key]=false;
  party.think(bot);assert.equal(bot.action.id,'testRay');run(.08);assert.equal(t.hp,296);assert.equal(core.actors.has(bot),true);
});
test('生命危急的同伴提升邻近威胁评分，手动集火光束仍覆盖指定目标',()=>{
  const {a,party,leader,enemy}=fixture(),friend=party.add({id:'ward',base:{hp:55,speed:60,radius:5},bindings:{}});
  Object.assign(leader,{x:40,y:40});Object.assign(friend,{x:180,y:164});
  const urgent=enemy(182,166),elsewhere=enemy(165,86),third=enemy(205,76);
  const normal=party.targetScore(a,urgent);friend.hp=5;
  assert(party.targetScore(a,urgent)>normal+.5);assert(party.targetScore(a,urgent)>party.targetScore(a,elsewhere));
  const directed=bestBeam(party,a,[urgent,elsewhere,third],a,urgent);
  assert(directed.score>=1);
  const dx=urgent.x-a.x,dy=urgent.y-a.y;
  assert(Math.abs(dx*directed.u.y-dy*directed.u.x)<=lia.skills.holyBeam.width/2+urgent.radius+.01);
});
