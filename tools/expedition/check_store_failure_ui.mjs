// Fault-inject exactly one origin-storage write. Navigation, pickup, error handling and reload use the shipped UI.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const action=id=>page.locator('[data-action="'+id+'"]').click();
  const waitScreen=id=>page.waitForFunction(id=>window.cityGame?.expedition?.screen===id,id);
  const getRaw=()=>page.evaluate(()=>localStorage.getItem(cityGame.expedition.store.key));
  const openBox=async()=>{
    await page.keyboard.press('f');
    if(await page.evaluate(()=>cityGame.expedition.screen==='nearby'))await action('near-box-0');
    await waitScreen('box');
  };
  await page.goto(new URL('?seed=170',process.env.MAP_URL||'http://127.0.0.1:4189/').href);await waitScreen('camp');
  await action('depart');
  // Walk on real map collision with the fixed-step simulation; do not set coordinates or reward state.
  const distance=await page.evaluate(()=>{
    const {battle:b,expedition:x,world:w}=cityGame,p=b.p,goal=x.route.boxes[0];
    const start=b.sim.gridPoint(p,0,true),end=b.sim.gridPoint(goal,0),path=w.findPath(start.x,start.y,end.x,end.y,0);
    const gap=(a,c)=>Math.hypot(a.x-c.x,a.y-c.y);
    for(let f=0;gap(p,goal)>18&&f<60*40;f++){
      while(path.length>1&&gap(p,path[0])<7)path.shift();
      while(path.length>1&&w.canSweep(p.x,p.y,path[1].x,path[1].y,0))path.shift();
      const next=w.canSweep(p.x,p.y,goal.x,goal.y,0)?goal:path[0];if(!next)break;
      const d=gap(p,next)||1;b.tick(1/60,(next.x-p.x)/d,(next.y-p.y)/d,true);
    }
    return gap(p,goal);
  });
  assert(distance<39);
  await page.keyboard.press('Escape');await action('save-exit');await waitScreen('camp');await action('continue');await waitScreen('');
  await openBox();
  const before=await getRaw(),baseline=JSON.parse(before),choice=await page.evaluate(()=>cityGame.expedition.route.boxes[0].options[0]);
  assert(!baseline.run.world.route.boxes[0].opened);assert(!baseline.run.claims.includes('box-0'));
  await page.evaluate(()=>{
    const key=cityGame.expedition.store.key,put=Storage.prototype.setItem;let once=true;
    sessionStorage.setItem('expedTest-failures','0');sessionStorage.setItem('expedTest-lateWrites','0');
    Storage.prototype.setItem=function(k,v){
      if(this===localStorage&&k===key){
        if(once){once=false;sessionStorage.setItem('expedTest-failures','1');throw new DOMException('实验注入的一次存档配额异常','QuotaExceededError');}
        if(cityGame.expedition.persistenceBlocked)sessionStorage.setItem('expedTest-lateWrites',String(Number(sessionStorage.getItem('expedTest-lateWrites'))+1));
      }
      return put.call(this,k,v);
    };
    addEventListener('pagehide',()=>sessionStorage.setItem('expedTest-pagehide','yes'),{once:true});
  });
  await action('loot-'+choice);await waitScreen('storage');
  const frozen=await page.evaluate(()=>({steps:cityGame.battle.steps,flag:cityGame.expedition.persistenceBlocked,box:cityGame.expedition.route.boxes[0].opened,message:document.querySelector('#expBody').textContent}));
  assert(frozen.flag);assert(!frozen.box);assert.match(frozen.message,/配额/);
  for(const key of ['Escape','g','f','ArrowDown'])await page.keyboard.press(key);
  await page.waitForTimeout(300);await waitScreen('storage');assert.equal(await page.evaluate(()=>cityGame.battle.steps),frozen.steps);
  assert.equal(await getRaw(),before);
  await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'重新读取存档'}).click()]);
  await waitScreen('camp');assert.equal(await getRaw(),before);
  const audit=await page.evaluate(()=>({pagehide:sessionStorage.getItem('expedTest-pagehide'),failures:Number(sessionStorage.getItem('expedTest-failures')),lateWrites:Number(sessionStorage.getItem('expedTest-lateWrites'))}));
  assert.deepEqual(audit,{pagehide:'yes',failures:1,lateWrites:0});
  await action('continue');await waitScreen('');await openBox();await action('loot-'+choice);await waitScreen('bag');
  const success=JSON.parse(await getRaw());
  const summarize=s=>({revision:s.revision,supply:s.run.supply,loot:s.run.loot.length,claims:s.run.claims.filter(k=>k==='box-0').length,opened:s.run.world.route.boxes[0].opened});
  assert.equal(success.run.supply-baseline.run.supply,3);assert.equal(success.run.loot.length-baseline.run.loot.length,1);assert.equal(summarize(success).claims,1);assert(summarize(success).opened);
  await action('back');await page.keyboard.press('f');
  assert(!await page.evaluate(()=>cityGame.expedition.markers().some(m=>m.id==='box-0')));assert.equal(JSON.parse(await getRaw()).run.loot.length,success.run.loot.length);
  await page.reload();await waitScreen('camp');await action('continue');await waitScreen('');
  const again=JSON.parse(await getRaw());assert.equal(again.run.supply,success.run.supply);assert.equal(summarize(again).claims,1);assert.equal(again.run.loot.length,success.run.loot.length);
  assert.deepEqual(errors,[]);
  const report={browser:browser.version(),seed:170,box:'box-0',choice,distancePixels:Math.round(distance),
    method:'正式营地、F 开箱、选择装备、错误界面重新读取、继续远征、再次开箱和刷新。仅在首笔装备箱事务注入一次 QuotaExceededError。独立测试浏览器配置。',before:summarize(baseline),frozen,bytesPreservedOnReload:true,audit,legitimateRetry:summarize(success),afterSecondReload:summarize(again),errors};
  await writeFile(new URL('../../验收/远征/开箱写入失败与刷新恢复.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(report);
}finally{await browser.close();}
