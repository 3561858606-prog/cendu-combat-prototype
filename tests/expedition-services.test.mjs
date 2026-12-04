import test from 'node:test';
import assert from 'node:assert/strict';
import {Expedition} from '../game/expedition/runtime.js';
import {ExpeditionStore} from '../game/expedition/store.js';
import {offerModifiers} from '../game/expedition/modifiers.js';

function withoutCompatibleGear(){
  const data=new Map(),store=new ExpeditionStore({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)});
  assert(store.start(27,[]));
  for(const slot of Object.keys(store.state.run.slots))assert(store.unequip(slot));
  const exp=Object.assign(Object.create(Expedition.prototype),{store,route:{mods:[],pending:[]},running:true,
    b:{p:{x:0,y:0},core:{opponents:()=>[]}},ui:{show(){}}});
  return exp;
}
test('无兼容改装时不扣休整次数和补给，任务改发已明示的材料一次',()=>{
  const x=withoutCompatibleGear(),site={id:'rest',x:0,y:0,service:1};
  assert(x.store.reward('supplies',{supply:8}));
  assert.deepEqual(offerModifiers([],27,[],{}),[]);
  assert.equal(x.service(site,'mod'),false);assert.equal(site.service,1);assert.equal(x.run.supply,8);
  assert(x.award('task',{modPick:1,materials:2}));assert.deepEqual(x.route.pending,[]);assert.equal(x.run.materials,5);
  assert(x.award('task',{modPick:1,materials:2}));assert.equal(x.run.materials,5);
});
