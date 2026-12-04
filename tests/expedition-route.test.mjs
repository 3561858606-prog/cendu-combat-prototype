import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoute,startStage,tickStage,finishStage,canChallenge,canExtract} from '../game/expedition/routes.js';
const keys='neon industry alley plaza market market-lower junction-west junction-east junction-north junction-south canal-bridge base lab'.split(' ');
const make=seed=>createRoute(seed,keys.map((k,i)=>({p:{key:k},name:k,x:i*100,y:0})),[]);
test('种子重放一致，两个任务、事件与地点组合可变',()=>{
 const r=make(71);assert.deepEqual(r,make(71));assert.notDeepEqual(r.tasks,make(81593).tasks);
 assert.equal(new Set(r.events.map(e=>e.type)).size,4);assert.equal(new Set(r.objectives).size,2);
});
test('主目标由真实敌人、站点和回收驱动；提前撤离、首领和领奖分别解锁',()=>{
 const r=make(93);assert.ok(!canExtract(r)&&!canChallenge(r));assert.equal(startStage(r,1,()=>[1]),false);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++){
  assert.equal(startStage(r,i,()=>[]),false);assert.ok(startStage(r,i,()=>[12]));assert.equal(finishStage(r),null);
  assert.ok(!tickStage(r,30,()=>true,true));assert.ok(tickStage(r,30,()=>false,true));
  assert.equal(finishStage(r),j?'objective':'leg');assert.equal(finishStage(r),null);
  if(j)assert.ok(canExtract(r));assert.equal(canChallenge(r),i===1&&j===1);
 }
 assert.equal(r.completed,2);assert.deepEqual(r,JSON.parse(JSON.stringify(r)));
});
