// Use one fresh Chromium profile and two documents on the same local origin.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext(),url=new URL('art/combat/atlas.json',process.env.MAP_URL||'http://127.0.0.1:4189/').href;
  const create=async()=>{
    const p=await context.newPage();await p.goto(url);
    await p.evaluate(async()=>{const {ExpeditionStore}=await import('/game/expedition/store.js');window.store=new ExpeditionStore();});return p;
  };
  const first=await create();await first.waitForFunction(()=>store.writeAccess);
  assert(await first.evaluate(()=>store.start(7,['lia','novi'])));
  const second=await create();
  const busy=await second.evaluate(()=>[store.reward('chest',{materials:7}),store.error]);
  assert.equal(busy[0],false);assert.match(busy[1],/另一游戏窗口/);
  const claims=await first.evaluate(()=>[store.reward('chest',{materials:7}),store.reward('chest',{materials:7}),store.settle('extract')]);
  assert.deepEqual(claims,[true,false,true]);await first.close();
  await second.waitForFunction(()=>store.writeAccess);
  const stale=await second.evaluate(()=>[store.settle('death'),store.error]);assert.match(stale[1],/过期/);
  await second.close();const resumed=await create();await resumed.waitForFunction(()=>store.writeAccess);
  const restored=await resumed.evaluate(()=>({materials:store.state.profile.materials,run:store.state.run,outcome:store.state.lastReport.outcome}));
  assert.deepEqual(restored,{materials:7,run:null,outcome:'extract'});
  const report={browser:browser.version(),secondTabWrite:busy,firstTabRewardRepeatSettlement:claims,staleTabSettlement:stale,reopened:restored};
  await writeFile(new URL('../../验收/远征/存档双标签实测.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  console.log(report);
}finally{await browser.close();}
