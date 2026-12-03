import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Combat,initialize,configure,heal,FixedClock,shapeHit,setBonuses} from '../game/combat/core.js';
import {heroBase,starter,skills,rules} from '../game/combat/catalog.js';
const forward={x:1,y:0},point={x:180,y:0};
function setup(walls=[]){
  const events=[],core=new Combat({solids:{query:()=>walls},move(a,x,y){a.x+=x;a.y+=y;}},(type,d)=>events.push({type,...d}));
  const actor=(faction,x=0,gear={})=>core.add(initialize({x,y:0,faction},heroBase,gear));
  return {core,events,a:actor('party',0,starter),actor};
}
function advance(c,s){for(let i=0;i<Math.ceil(s*60-1e-8);i++)c.tick(rules.step);}
test('装备原子替换、可选资源、被动不叠加及羁绊来源覆盖',()=>{
  const {a}=setup();const speed=a.stats.speed;
  a.pools.ammo=3;
  for(let i=0;i<20;i++){assert(configure(a,{...a.gear,weapon:'sword'}));assert(!a.grants.ammo);configure(a,{...a.gear,weapon:'pistol'});}
  assert.equal(a.pools.ammo,3);assert.equal(a.stats.speed,speed);assert.equal(a.grants.energy.regen,9);
  assert(!configure(a,{...a.gear,p2:'lining'}));assert.equal(a.gear.p2,'feedback');
  assert(!configure(a,{...a.gear,weapon:'emp'}));assert.equal(a.bindings.primary,'bolt');
  setBonuses(a,'formation',{speed:4});setBonuses(a,'formation',{speed:7});assert.equal(a.stats.speed,speed+7);
  setBonuses(a,'formation',null);assert.equal(a.stats.speed,speed);
});
test('弹药成本只扣一次，装备切换保留冷却、打断装填并保留余弹',()=>{
  const {a,core}=setup();assert(core.use(a,'primary',{point}));assert(!core.use(a,'primary',{point}));assert.equal(a.pools.ammo,7);
  advance(core,.05);assert.equal(core.bullets.length,1);configure(a,{...a.gear,weapon:'sword'});configure(a,{...a.gear,weapon:'pistol'});assert(!core.use(a,'primary',{point}));
  advance(core,.3);assert(core.use(a,'special'));advance(core,.4);configure(a,{...a.gear,weapon:'sword'});advance(core,1);assert.equal(a.pools.ammo,7);
  configure(a,{...a.gear,weapon:'pistol'});assert(core.use(a,'special'));advance(core,1);assert.equal(a.pools.ammo,8);assert(!core.use(a,'special'));
  a.pools.ammo=0;assert(!core.use(a,'primary',{point}));
});
test('普通 / 超级霸体只保护受击反应，不影响伤害，分级破霸体',()=>{
  const {core,a,actor}=setup(),t=actor('enemy',40);
  for(const [armor,breakPower,expected] of [[0,0,true],[1,0,false],[1,1,true],[2,1,false],[2,2,true]]){
    t.armor=armor;let before=t.hp;const r=core.strike(a,t,{damage:7,breakPower,status:{stun:1}});
    assert.equal(r.loss,7);assert.equal(t.hp,before-7);assert.equal(r.interrupt,expected);assert.equal(!!t.effects.stun,expected);t.effects={};
  }
});
test('闪避、无视闪避、无敌独立；护盾吸收、续时、移除与治疗',()=>{
  const {core,a,actor}=setup(),enemy=actor('enemy',40);
  a.dodging=true;assert(!core.strike(enemy,a,{damage:30}).hit);assert(core.strike(enemy,a,{damage:10,ignoreDodge:true}).hit);
  a.invulnerable=true;assert(!core.strike(enemy,a,{damage:30,ignoreDodge:true}).hit);a.invulnerable=false;a.dodging=false;
  advance(core,.2);assert(core.use(a,'q'));assert.equal(a.shield,42);const r=core.strike(enemy,a,{damage:50});
  assert.deepEqual([r.absorbed,r.loss],[42,8]);assert.equal(heal(a,1000),18);advance(core,6);
  assert(core.use(a,'q'));configure(a,{...a.gear,aux:'brace',q:'mend'});assert.equal(a.shield,0);assert(a.grants.mana);
  advance(core,1);a.hp=55;assert(core.use(a,'q'));advance(core,.4);assert.equal(a.hp,80);
});
test('定点持续区域、定期伤害、减速；锁定与敌我检查，多个调用方共享技能',()=>{
  const {a,core,actor}=setup(),npc=actor('ally-machine',-20,{q:'seeker',e:'field'}),victim=actor('party',30);
  const friend=actor('ally-machine',20);assert(!core.use(npc,'q',{target:friend}));assert(!core.use(npc,'e',{point:{x:500,y:0}}));
  assert(core.use(npc,'q',{target:victim}));advance(core,.3);assert.equal(victim.hp,76);
  assert(core.use(npc,'e',{point:{x:42,y:0}}));advance(core,.25);assert.equal(core.zones.length,1);assert(victim.effects.slow);
  const wounded=victim.hp;advance(core,3);assert(victim.hp<wounded-12);assert.equal(friend.hp,100);
  assert(!core.zones.length);advance(core,2);assert(!victim.effects.slow&&!victim.effects.burn);
  assert(core.command(a,'mark',npc));configure(a,{...a.gear,optic:''});assert(!a.marked&&!core.command(a,'mark',npc));
});
test('圆、扇与矩形按目标半径包含边缘，范围技单次释放仅结算一次',()=>{
  const origin={x:0,y:0};assert(shapeHit(skills.cleave,origin,forward,{x:50,y:0,radius:4}));assert(!shapeHit(skills.cleave,origin,forward,{x:-15,y:0,radius:3}));
  assert(shapeHit(skills.thrust,origin,forward,{x:86,y:14,radius:2}));assert(!shapeHit(skills.thrust,origin,forward,{x:91,y:17,radius:5}));
  const {a,core,actor}=setup(),one=actor('enemy',35),two=actor('enemy',49);configure(a,{...a.gear,weapon:'sword'});
  assert(core.use(a,'primary',{point}));assert.equal(one.hp,100);advance(core,.1);assert.equal(one.hp,100);
  advance(core,.3);assert.equal(one.hp,74);assert.equal(two.hp,74);assert.equal(one.x,47);
});
test('扫掠弹道用最早交点，薄墙、贴墙枪口和贴身目标均不能跳过',()=>{
  const wall={x:17,y:-100,w:1,h:200};
  const {core,a,actor}=setup([wall]),behind=actor('enemy',25);
  core.use(a,'primary',{point});advance(core,.8);assert.equal(behind.hp,100);assert(!core.bullets.length);
  core.muzzle=()=>({x:29,y:0});core.use(a,'primary',{point});advance(core,.4);assert.equal(behind.hp,100);
  const near=actor('enemy',9);core.use(a,'primary',{point});advance(core,.4);assert.equal(near.hp,83);assert.equal(behind.hp,100);
});
test('死亡、取消前摇、击杀事件只触发一次；死亡后不能动作或复活治疗',()=>{
  const {core,a,actor,events}=setup(),foe=actor('enemy',15);core.use(a,'primary',{point});core.strike(foe,a,{damage:8});advance(core,.5);assert(!core.bullets.length);
  assert(core.strike(foe,a,{damage:999}).killed);assert(!core.strike(foe,a,{damage:999}).hit);
  assert.equal(events.filter(e=>e.killed).length,1);assert.equal(heal(a,99),0);assert(!core.use(a,'q'));
});
test('武器移动倍率、命中充能、耐力/冷却上限、无敌型冲刺',()=>{
  const {core,a,actor}=setup(),t=actor('enemy',45);a.pools.energy=30;core.use(a,'primary',{point});assert.equal(core.speed(a),.85);
  core.strike(a,t,{damage:2});core.strike(a,t,{damage:2});assert.equal(a.pools.energy,33);
  configure(a,{...a.gear,weapon:'sword',mobility:'blink'});assert(core.use(a,'primary',{point}));assert.equal(core.speed(a),.45);
  assert(core.use(a,'dash',{point}));assert(!core.strike(t,a,{damage:100,ignoreDodge:true}).hit);
  assert(!core.use(a,'dash',{point}));advance(core,1);assert(Math.abs(a.x-65.6)<.001);assert(a.pools.stamina<=70);
});
test('30 / 60 / 120 / 144 Hz 的同一输入轨迹产生完全一致的结果',()=>{
  function replay(hz){
    const {core,a,actor}=setup(),t=actor('enemy',100),clock=new FixedClock();let tick=0;
    for(let i=0;i<hz*4;i++)clock.advance(1/hz,dt=>{
      if(tick%21===0)core.use(a,'primary',{point:t});if(tick===165)core.use(a,'special');
      if(tick===200)core.use(a,'dash',{point});core.tick(dt);tick++;
    });
    return [tick,a.x,t.hp,a.pools.ammo,a.pools.stamina,core.bullets.length,a.cooldowns.bolt];
  }
  const reference=replay(60);assert.equal(reference[0],240);assert.equal(reference[2],0);for(const hz of [30,120,144])assert.deepEqual(replay(hz),reference);
});
test('定点和锁定可组合区域行为；前摇中离开施法范围会落空',async()=>{
  const {items}=await import('../game/combat/catalog.js');
  const {core,a,actor}=setup(),nearActor=actor('enemy',14),nearPoint=actor('enemy',124);
  skills.testPulse={kind:'area',aim:'position',shape:'circle',range:14,castRange:130,damage:9,windup:.1};
  items.testEmitter={slot:'active',skill:'testPulse'};
  try{
    configure(a,{...a.gear,q:'testEmitter'});
    assert(core.use(a,'q',{point:{x:127,y:0}}));advance(core,.2);assert.equal(nearPoint.hp,91);assert.equal(nearActor.hp,100);
    skills.testPulse.aim='lock';assert(core.use(a,'q',{target:nearPoint}));nearPoint.x=200;
    advance(core,.2);assert.equal(nearPoint.hp,91);
  }finally{delete skills.testPulse;delete items.testEmitter;}
});
