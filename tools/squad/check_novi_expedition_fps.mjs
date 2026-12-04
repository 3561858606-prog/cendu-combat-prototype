import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import {measurePressure} from './pressure.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=fileURLToPath(new URL('../../验收/远征/诺薇/',import.meta.url));await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={browser:browser.version(),mode:process.env.HEADED==='1'?'headed':'headless',cpu:os.cpus()[0].model,memoryGiB:os.totalmem()/2**30,viewport:[1440,900],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});page.setDefaultTimeout(10000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
  await page.goto(process.env.MAP_URL||'http://127.0.0.1:4189/?seed=205');await page.bringToFront();
  await page.waitForFunction(()=>window.cityGame?.expedition?.store.writeAccess);
  await page.locator('.crew input[value=novi]').check();await page.click('[data-action=depart]');
  await page.waitForFunction(()=>cityGame.expedition.running);
  await page.evaluate(()=>{
    const x=cityGame.expedition,b=x.b,t=x.route.tasks[0],site=t.stops[0];Object.assign(b.p,{x:site.x,y:site.y});
    for(const a of b.party.members)Object.assign(a,b.party.spawnPoint(b.p,a.radius));b.renderer.follow(b.p,0,true);
  });
  await page.keyboard.press('f');if(await page.locator('[data-action=near-main]').isVisible())await page.click('[data-action=near-main]');
  await page.click('[data-action=start-objective]');await page.waitForFunction(()=>cityGame.expedition.route.tasks[0].status==='active');
  report.pressure=await page.evaluate(measurePressure,{expedition:true});
  await page.screenshot({path:out+'05_正式远征行动负载.png'});
  const pressure=report.pressure;
  assert.equal(pressure.activeEnemies[0],16);assert(pressure.effects[0]>=72);assert(pressure.peakDevices>0);
  assert.equal(pressure.operation.status,'active');assert(pressure.checkpoints.length>=2);
  assert(pressure.checkpoints.every(v=>v.ok&&v.nextRevision===v.revision+1));assert(pressure.simulationSteps>pressure.seconds*45);
  assert.deepEqual(report.errors,[]);report.passed=true;console.log(JSON.stringify(report,null,2));
}finally{await writeFile(out+'正式远征行动与自动存盘帧时间.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
