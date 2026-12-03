// Deterministic fixed-step checks using the shipped Tiled maps and the runtime AI.
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {World,properties} from "../game/world.js";
import {gunPose,shotHeight} from "../game/enemies/turret.js";
import {EnemySystem} from "../game/enemies/simulation.js";
import {distance,inside} from "../game/enemies/geometry.js";
const read=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),"utf8"));
const catalog=await read("../game/enemies/catalog.json"),atlas=await read("../art/enemies/atlas.json");
async function load(name) {
  const map=await read("../maps/"+name+".tmj"),tiles=new Map(),byKey=new Map();
  for(const ref of map.tilesets) {
    const set=await read("../maps/"+ref.source),rows=new Map(set.tiles.map(t=>[t.id,t]));
    for(let i=0;i<set.tilecount;i++) {
      const raw=rows.get(i)||{},p=properties(raw),gid=ref.firstgid+i;
      const tile={p,gid,w:raw.imagewidth||set.tilewidth,h:raw.imageheight||set.tileheight,boxes:raw.objectgroup?.objects||[]};
      tiles.set(gid,tile);if(p.key)byKey.set(p.key,tile);
    }
  }
  return new World(map,{tiles,byKey},[],0);
}
const arena=await load("arena"),city=await load("city"),sample=await load("sample");
const view={x:0,y:0,w:10000,h:10000},step=1/60,report={};
function rng(seed=17) {return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function make(world=arena,spawning=false) {
  const log=[],sim=new EnemySystem(world,catalog,atlas,{random:rng(),onEvent:(event,d)=>log.push({at:sim.time,event,state:d.state,id:d.enemy?.id,target:d.target?.id})});
  if(!spawning)sim.spawner.zones=[];
  return {sim,log};
}
function target(sim,x,y,id="test",hp=1000) {
  const t={id,faction:"party",x,y,hp,radius:7,hurt(n){this.hp=Math.max(0,this.hp-n);}};
  sim.register(t);return t;
}
function run(sim,seconds,test=()=>{},camera=view) {
  for(let i=0;i<Math.round(seconds/step);i++){sim.tick(step,camera);test(i);}
}
function expectAttack(type,d,dodge=false) {
  const {sim,log}=make(),e=sim.add(type,{x:144,y:320}),t=target(sim,144+d,320);
  sim.tick(step,view);assert.equal(e.state,"windup");assert.equal(t.hp,1000);
  if(dodge)t.y+=type==="heavy"?72:45;
  const hp=t.hp;
  while(e.state==="windup") {sim.tick(step,view);if(e.state==="windup")assert.equal(t.hp,hp);}
  assert.equal(e.state,"attack");
  const active=log.find(i=>i.state==="attack").at,windup=log.find(i=>i.state==="windup").at;
  assert(Math.abs((active-windup)*1000-e.def.timing.windup)<=17);
  if(type==="drone"){assert.equal(sim.shots.length,1);assert.equal(t.hp,hp);}
  if(type==="heavy")assert.equal(t.hp,dodge?hp:hp-e.def.damage);
  run(sim,type==="drone"?.94:.42);
  assert.equal(t.hp,hp-(dodge?0:e.def.damage),type+" dodge="+dodge);
  return {windupMs:Math.round((active-windup)*1000),firstDamageMs:log.find(i=>i.event==="damage")?Math.round((log.find(i=>i.event==="damage").at-windup)*1000):null,amount:hp-t.hp};
}
for(const [type,d] of [["hound",62],["drone",127],["heavy",40]]) {
  report[type]={stationary:expectAttack(type,d),sidestep:expectAttack(type,d,true)};
}
{
  const {sim,log}=make();const drone=sim.add("drone",{x:178,y:265}),t=target(sim,310,265);
  sim.tick(step,view);assert.equal(drone.state,"windup");
  // Round the end of the real barricade during the fixed aim. The shot would intersect the final foot circle.
  const {start,u}=drone.lock, finalX=398,finalY=start.y+(finalX-start.x)*u.y/u.x;
  for(const next of [{x:310,y:252},{x:398,y:252},{x:finalX,y:finalY}]) {
    while(distance(t,next)>.05) {
      const d=distance(t,next),f=Math.min(1,185*step/d);
      assert(sim.moveBody(t,(next.x-t.x)*f,(next.y-t.y)*f,0,t.radius));sim.tick(step,view);
    }
  }
  run(sim,1.1);
  assert.equal(t.hp,1000);assert.equal(sim.shots.length,0);assert.equal(log.filter(i=>i.event==="damage").length,0);
  report.cover={blocked:true,cover:"arena / barricade"};
}
{
  // A wall slides between muzzle and victim after launch. It must win even in one long projectile step.
  const w=await load("arena"),{sim}=make(w),e=sim.add("drone",{x:140,y:325}),t=target(sim,260,325);
  sim.tick(step,view);while(!sim.shots.length)sim.tick(step,view);
  w.solids.insert({x:207,y:302,w:1,h:50});sim.projectiles(.9);assert.equal(t.hp,1000);assert.equal(sim.shots.length,0);
  report.cover.thinWallPixels=1;
}
{
  const {sim}=make(),e=sim.add("hound",{x:145,y:324}),a=target(sim,212,324,"cendu"),b=target(sim,178,324,"ally");
  sim.tick(step,view);assert.equal(e.target,b);
  sim.hit(e,4,a);assert.equal(e.state,"hit");assert.equal(e.lock,null);
  b.hp=0;run(sim,.4);assert.equal(e.target,a);
  const h=sim.add("heavy",{x:206,y:351});run(sim,.12);assert.equal(h.state,"windup");sim.hit(h,1,a);assert.equal(h.state,"windup");
  let drops=0;const dropEvent=event=>{drops++;assert.equal(event.detail.table,catalog.types.hound.loot);};
  sim.world.addEventListener("enemy:drop",dropEvent);
  sim.hit(e,10000,a);sim.hit(e,10000,a);run(sim,1);assert.equal(drops,1);assert(!sim.enemies.includes(e));
  sim.world.removeEventListener("enemy:drop",dropEvent);
  report.targeting={nearest:"ally",switched:"cendu",interrupt:true,armoredWindup:true,uniqueDrops:drops};
}
{
  const {sim}=make();const t=target(sim,160,310);
  const d=sim.add("drone",{x:200,y:310});sim.tick(step,view);assert.equal(d.state,"retreat");const before=distance(d,t);
  run(sim,.55);assert(distance(d,t)>before+24);
  t.x=900;run(sim,6);
  assert(!d.target);t.x=510;run(sim,5);assert(distance(d,d.home)<55);
  const states=new Set();run(sim,5,()=>states.add(d.state));assert(states.has("patrol")&&states.has("idle"));
  report.patrol={retreat:true,rejoinedHome:true,observed:[...states]};
}
{
  report.paths={};
  for(const type of Object.keys(catalog.types)) {
    const {sim}=make();const e=sim.add(type,{x:362,y:231}),goal={x:364,y:299};let lateral=0;
    for(let i=0;i<600 && distance(e,goal)>4;i++) {
      sim.time+=step;sim.routeBudget=2;sim.navigate(e,goal,step);
      lateral=Math.max(lateral,Math.abs(e.x-362));
      assert(arena.canSweep(e.x,e.y,e.x,e.y,e.def.padding));
    }
    assert(distance(e,goal)<=4,type+" detour "+JSON.stringify({x:e.x,y:e.y}));assert(lateral>24);
    report.paths[type]={distanceToGoal:+distance(e,goal).toFixed(2),maxDetour:+lateral.toFixed(2)};
  }
}
{
  const {sim}=make();const t=target(sim,444,327,"party",100000);
  for(let i=0;i<24;i++){
    const x=175+(i%6)*25,y=292+Math.floor(i/6)*26;
    sim.add(["hound","drone","heavy"][i%3],{x,y});
  }
  let peak=0,minGap=Infinity;run(sim,8,()=>{
    peak=Math.max(peak,sim.enemies.filter(e=>!e.sleep).length);
    for(const [i,e] of sim.enemies.entries()) {
      assert(arena.canSweep(e.x,e.y,e.x,e.y,e.def.padding));
      for(const other of sim.enemies.slice(i+1)) minGap=Math.min(minGap,distance(e,other)-e.radius-other.radius);
    }
  });
  assert.equal(peak,catalog.rules.activeLimit);assert(minGap>-.001);
  t.x=2800;run(sim,.3);assert(sim.enemies.every(e=>e.sleep));
  t.x=350;run(sim,.4);assert(sim.enemies.some(e=>!e.sleep));
  report.crowd={residents:24,peakActive:peak,minEdgeGap:+minGap.toFixed(4),sleepAndWake:true};
}
{
  report.maps={};
  for(const [id,w] of [["arena",arena],["city",city],["sample",sample]]) {
    const {sim}=make(w,true);const t=target(sim,0,0,"observer",1e5);
    const sets={};
    for(const z of sim.spawner.zones) {
      const q=z.point;t.x=q.x-230;t.y=q.y;
      const camera={x:t.x-70,y:t.y-50,w:140,h:100};
      let last=-Infinity,count=0;
      for(let i=0;i<1800 && count<z.quota;i++) {
        sim.time+=.25;sim.spawner.tick(.25,camera,[t]);
        const spawned=sim.enemies.filter(e=>e.zone===z);
        if(spawned.length>count) {
          assert(sim.time-last+1e-6>=z.interval);last=sim.time;count=spawned.length;
          for(const e of spawned) {
            assert(inside(q,e));assert(!inside(camera,e,catalog.rules.spawnMargin));
            assert(sim.spawner.allowed(e,e.def.padding));assert(sim.hasExit(e,e.def.padding));
          }
        }
      }
      assert.equal(count,z.quota,id+"/"+q.name);sets[q.p.key]=count;
      sim.enemies=[];for(const zone of sim.spawner.zones)zone.next=sim.time;
    }
    const q=sim.spawner.zones[0];sim.enemies=[];t.x=q.point.x;t.y=q.point.y;
    for(let i=0;i<40;i++){sim.time+=.25;sim.spawner.tick(.25,view,[t]);}assert.equal(sim.enemies.length,0);
    const safe=sim.spawner.safe[0];assert(!sim.spawner.allowed({x:safe.x+safe.w-1,y:safe.y+10},4));
    assert(!sim.spawner.allowed({x:safe.x+safe.w+4,y:safe.y+10},4));
    report.maps[id]=sets;
  }
}
{
  const {sim}=make(arena,true);const z=sim.spawner.zones[0];sim.spawner.zones=[z];
  const t=target(sim,220,320),camera={x:120,y:260,w:120,h:100};
  sim.tick(step,camera);assert.equal(sim.enemies.length,1);
  const e=sim.enemies[0];sim.hit(e,9999);run(sim,1,()=>{},camera);assert.equal(sim.enemies.length,0);
  run(sim,z.interval-1,()=>{},camera);assert.equal(sim.enemies.length,0);
  run(sim,1,()=>{},camera);assert.equal(sim.enemies.length,1);
  report.respawn={quota:1,interval:z.interval,afterDeath:true};
}
{
  const {sim}=make();const e=sim.add("drone",{x:194,y:330});
  const t=target(sim,310,287);sim.tick(step,view);assert.equal(e.state,"windup");
  const lock=e.lock;t.y+=50;while(!sim.shots.length)sim.tick(step,view);
  const socket=gunPose(atlas,e,e.facing,"attack",0,t,lock.row);
  assert.equal(socket.row,lock.row);assert.equal(distance(sim.shots[0],socket.start),0);
  const fx=sim.effects.find(f=>f.name==="muzzle");assert.equal(distance(fx,socket.start),0);assert.equal(fx.height,shotHeight);
  report.turret={orientationSteps:32,lockedRow:lock.row,socketErrorPixels:0};
}
{
  const {sim}=make(arena,true);const z=sim.spawner.zones[0],safe=sim.spawner.safe[0];
  z.point={...z.point,x:safe.x+16,y:safe.y+20,w:70,h:100};sim.spawner.zones=[z];
  const t=target(sim,300,60);run(sim,8,()=>{},{x:230,y:0,w:140,h:100});
  assert.equal(sim.enemies.length,0);report.safeRegionAttempts={seconds:8,spawned:0};
}
{
  report.autonomousDetours={};
  for(const type of ["hound","heavy"]) {
    const {sim,log}=make();const t=target(sim,363,294);const e=sim.add(type,{x:362,y:234});
    assert(!sim.visible(e,t));
    let lateral=0;
    for(let i=0;i<480 && t.hp===1000;i++){sim.tick(step,view);lateral=Math.max(lateral,Math.abs(e.x-362));}
    assert(t.hp<1000 && lateral>24,JSON.stringify({type,hp:t.hp,lateral,x:e.x,y:e.y,state:e.state,events:log.slice(-8)}));
    assert(log.some(i=>i.state==="chase"));
    report.autonomousDetours[type]={maxDetour:+lateral.toFixed(2),firstHitSeconds:+sim.time.toFixed(2)};
  }
}
{
  const w=await load("arena"),{sim}=make(w);
  const e=sim.add("heavy",{x:154,y:318}),primary=target(sim,175,318),secondary=target(sim,180,338,"other"),covered=target(sim,153,347,"covered");
  w.solids.insert({x:142,y:333,w:18,h:2});
  sim.tick(step,view);while(e.state==="windup")sim.tick(step,view);
  assert.equal(primary.hp,968);assert.equal(secondary.hp,968);assert.equal(covered.hp,1000);
  report.slamTargets={simultaneousHits:2,protectedByCover:1};
}
await writeFile(process.env.ENEMY_REPORT||new URL("../验收/战斗/敌人回归.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
