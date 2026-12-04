import {test} from 'node:test';
import assert from 'node:assert/strict';
import {operationOptions,beginOperation,operationMarks,interactOperation,tickOperation,operationHint} from '../game/expedition/operations.js';

const anchors=[[0,0],[0,1200],[2000,600],[1900,3000],[3100,500],[1200,2200],[600,2800]];
function fixture(type='cipher',stage=0,mode='mapped',seed=170){
  const p={x:0,y:0,hp:100};
  const world={anchors:anchors.map(([x,y],i)=>({x,y,name:'站'+i})),
    findPath:(x,y,tx,ty)=>[{x,y},{x:tx,y},{x:tx,y:ty}]};
  const battle={p,world,core:{clear:()=>true},sim:{gridPoint:q=>({x:q.x,y:q.y}),enemies:[]}};
  const calls=[],ctx={battle,spawn:(types,point)=>{calls.push({types,point});return types.map((_,i)=>calls.length*100+i);}};
  const t={type,stage,stops:[{x:0,y:0},{x:600,y:2800}]};
  assert(beginOperation(t,seed,ctx,mode));return {p,t,ctx,calls};
}
const touch=(p,mark)=>Object.assign(p,{x:mark.x,y:mark.y});
function act(t,ctx,mark){
  touch(ctx.battle.p,mark);
  return interactOperation(t,mark.id,ctx);
}
function finish(t,ctx,dt=.5){
  let elapsed=0;
  while(!t.operation.ready&&elapsed<900){
    const marks=operationMarks(t),aim=marks[0];
    if(aim)act(t,ctx,aim);
    tickOperation(t,dt,ctx);elapsed+=dt;
  }
  assert(t.operation.ready,operationHint(t));return elapsed;
}
test('六种阶段均可单人完成，短线和测绘线的距离、伏击与真实耗时有别',()=>{
  assert.equal(operationOptions().length,2);
  for(const type of ['cipher','salvage','uplink'])for(const stage of [0,1]){
    const normal=fixture(type,stage),raid=fixture(type,stage,'breach');
    assert(normal.t.operation.length>raid.t.operation.length*1.2);
    const elapsed=finish(normal.t,normal.ctx),fast=finish(raid.t,raid.ctx);
    assert(fast<elapsed);assert(elapsed>100&&elapsed<500);
    assert(raid.calls.some(c=>c.types.some(type=>type.startsWith('elite'))));
    assert.equal(operationMarks(normal.t).length,0);
    const count=normal.calls.length;for(let i=0;i<15;i++)tickOperation(normal.t,1,normal.ctx);
    assert.equal(normal.calls.length,count);
  }
});
test('种子可重放，不同路线有差异；读档恢复设备、加速和伏兵只消耗一次',()=>{
  const a=fixture('salvage',0),b=fixture('salvage',0);
  assert.deepEqual(a.t.operation,b.t.operation);
  assert.notDeepEqual(a.t.operation.path,fixture('salvage',0,'mapped',290).t.operation.path);
  const g=operationMarks(a.t)[0];assert(!interactOperation(a.t,g.id,a.ctx));
  touch(a.p,g);
  assert(interactOperation(a.t,g.id,a.ctx));assert(!interactOperation(a.t,g.id,a.ctx));
  for(let i=0;i<100;i++)tickOperation(a.t,1/30,a.ctx);
  const saved=JSON.parse(JSON.stringify(a.t));b.t.operation=saved.operation;b.calls.push(...a.calls);
  touch(b.p,a.p);assert(!interactOperation(b.t,g.id,b.ctx));
  const elapsedA=finish(a.t,a.ctx),elapsedB=finish(b.t,b.ctx);
  assert.equal(elapsedA,elapsedB);assert.deepEqual(a.t.operation,b.t.operation);
});
test('护送需要清除近处威胁才能维修，加速器不能重复使用',()=>{
  const {t,ctx,p}=fixture('salvage',1),op=t.operation;
  const enemies=ctx.battle.sim.enemies;
  for(let i=0;i<60;i++){enemies[0]={...op.device,hp:10};tickOperation(t,1,ctx);}
  assert(op.jammed);const held=op.travel;
  touch(p,op.device);assert(!interactOperation(t,op.prefix+'device',ctx));
  enemies.length=0;assert(interactOperation(t,op.prefix+'device',ctx));assert(!op.jammed);
  tickOperation(t,1,ctx);assert(op.travel>held);
  const booster=operationMarks(t).find(m=>m.kind==='boost');assert(act(t,ctx,booster));const left=op.boostLeft;
  assert(!interactOperation(t,booster.id,ctx));assert.equal(left,op.boostLeft);
});
test('错过前置截获场仍可在终点拦截；未部署阵列可停在门前并从存档继续',()=>{
  const trap=fixture('cipher',1);
  for(let i=0;i<800;i++)tickOperation(trap.t,1,trap.ctx);
  assert(!trap.t.operation.ready);const target=operationMarks(trap.t).find(m=>m.kind==='station');
  assert.equal(target.index,1);assert(act(trap.t,trap.ctx,target));tickOperation(trap.t,1,trap.ctx);assert(trap.t.operation.ready);
  const array=fixture('uplink',0);for(let i=0;i<800;i++)tickOperation(array.t,1,array.ctx);
  assert(array.t.operation.stalled);assert(Math.abs(array.t.operation.travel-array.t.operation.gates[0].at)<.1);
  const copy=JSON.parse(JSON.stringify(array.t));finish(copy,array.ctx);assert(copy.operation.ready);
});
test('沿线干扰可交火取材或手动绕开，能源柜先开再战；同一段至多两笔机会奖励',()=>{
  for(const bypass of [false,true]){
    const {t,ctx}=fixture('salvage',1),op=t.operation,[jam,cabinet]=op.incidents,payments=[];
    let nextId=50;
    ctx.spawn=(types,point)=>types.map(type=>{
      const id=nextId++;ctx.battle.sim.enemies.push({...point,id,type,hp:5});return id;
    });
    ctx.reward=(key,reward)=>{payments.push({key,reward});return true;};
    op.travel=jam.at-100;const before=op.travel;
    tickOperation(t,1,ctx);assert.equal(jam.foes.length,2);assert.equal(jam.state,'fighting');
    assert(op.travel-before<op.speed);
    if(bypass){assert(act(t,ctx,operationMarks(t).find(m=>m.kind==='detour')));assert.equal(jam.state,'bypassed');}
    for(const foe of ctx.battle.sim.enemies)foe.hp=0;tickOperation(t,.1,ctx);
    assert.equal(payments.length,bypass?0:1);
    op.gates[0].activated=true;op.travel=cabinet.at;
    tickOperation(t,.1,ctx);assert.equal(cabinet.state,'available');
    assert(act(t,ctx,operationMarks(t).find(m=>m.kind==='cache')));
    assert.equal(cabinet.foes.length,2);assert.equal(cabinet.state,'fighting');
    assert(!interactOperation(t,cabinet.id,ctx));
    for(const foe of ctx.battle.sim.enemies)foe.hp=0;
    for(let i=0;i<12;i++)tickOperation(t,.2,ctx);
    assert.equal(cabinet.state,'claimed');assert.equal(payments.length,bypass?1:2);
    assert.equal(payments.at(-1).reward.supply,4);
    assert.equal(op.encounters.length,2);
    assert(fixture('salvage',1,'breach').t.operation.incidents.length===0);
  }
});
