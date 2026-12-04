import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=fileURLToPath(new URL('../../验收/远征/诺薇/',import.meta.url));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={browser:browser.version(),mode:process.env.HEADED==='1'?'headed':'headless',cpu:os.cpus()[0].model,memoryGiB:os.totalmem()/2**30,viewport:[1440,900],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});page.setDefaultTimeout(8000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
  await page.goto(process.env.MAP_URL||'http://127.0.0.1:4189/?mode=training&seed=205');
  await page.waitForFunction(()=>window.cityGame?.battle?.party);await page.bringToFront();
  // The earlier training entry intentionally starts with Lia. Roster selection itself is tested via expedition camp separately.
  report.roster=await page.evaluate(()=>{
    const b=cityGame.battle;b.party.setRoster(['lia','novi']);b.squadPanel.rebuild();
    for(const a of b.party.members){for(const k in a.auto)a.auto[k]=false;}
    return b.party.members.map(a=>a.id);
  });assert.deepEqual(report.roster,['lia','novi']);
  await page.keyboard.press('2');await page.waitForFunction(()=>cityGame.battle.party.selected.id==='novi');
  const actor=await page.locator('select[aria-label="选择队友"]').inputValue();assert.equal(actor,'novi');
  const pick=async key=>page.evaluate(key=>{
    const b=cityGame.battle,a=b.party.selected,r=cityGame.renderer,box=r.canvas.getBoundingClientRect(),spec=a.template.skills[a.bindings[key]];
    for(const n of [36,52,65])for(let i=0;i<24;i++){
      const angle=i*Math.PI/12,point={x:a.x+Math.cos(angle)*n,y:a.y+Math.sin(angle)*n};
      if(!b.core.behavior(a,spec).canStart(b.core,a,{point}))continue;
      const screen=[box.left+(point.x-Math.round(r.camera.x))*box.width/r.canvas.width,box.top+(point.y-Math.round(r.camera.y))*box.height/r.canvas.height];
      if(document.elementFromPoint(...screen)===r.canvas)return screen;
    }
    throw Error('no visible ground point');
  },key);
  await page.keyboard.press('z');await page.waitForFunction(()=>cityGame.battle.party.aiming?.key==='deploy');
  await page.mouse.click(...await pick('deploy'));
  await page.waitForFunction(()=>cityGame.battle.party.selected.quantum.slots.some(d=>d.kind==='turret'));
  await page.waitForFunction(()=>!cityGame.battle.party.selected.action);
  await page.keyboard.press('x');await page.waitForFunction(()=>cityGame.battle.party.aiming?.key==='screen');
  await page.mouse.move(...await pick('screen'));await page.screenshot({path:out+'01_屏障落点预览.png'});
  await page.mouse.click(...await pick('screen'));
  await page.waitForFunction(()=>cityGame.battle.party.selected.quantum.slots.some(d=>d.kind==='field'));
  await page.waitForFunction(()=>!cityGame.battle.party.selected.action);
  await page.keyboard.press('h');await page.waitForFunction(()=>cityGame.battle.party.selected.quantum.boost>0);
  report.manual=await page.evaluate(()=>{
    const b=cityGame.battle,a=b.party.selected;
    return {devices:a.quantum.slots.map(d=>({id:d.id,kind:d.kind,hp:d.hp,life:d.life})),overclock:a.quantum.boost,energy:a.pools.energy,
      deployed:b.sim.targets.size,primaryActive:b.held,cooldowns:{...a.cooldowns},auto:{...a.auto}};
  });
  assert.equal(report.manual.deployed,5);assert(!report.manual.primaryActive);
  await page.screenshot({path:out+'02_双装置与系统超频.png'});
  await page.waitForFunction(()=>!cityGame.battle.party.selected.action);
  await page.keyboard.press('k');await page.waitForFunction(()=>cityGame.battle.party.aiming?.key==='recall');
  const turret=await page.evaluate(()=>{
    const b=cityGame.battle,r=cityGame.renderer,box=r.canvas.getBoundingClientRect(),d=b.party.selected.quantum.slots.find(d=>d.kind==='turret');
    return [box.left+(d.x-Math.round(r.camera.x))*box.width/r.canvas.width,box.top+(d.y-Math.round(r.camera.y))*box.height/r.canvas.height];
  });
  await page.mouse.click(...turret);await page.waitForFunction(()=>cityGame.battle.party.selected.quantum.slots.filter(d=>d.kind).length===1);
  report.recall=await page.evaluate(()=>cityGame.battle.party.selected.quantum.slots.map(d=>({id:d.id,kind:d.kind,hp:d.hp,life:d.life})));
  await page.click('#trainButton');
  // Stress fixture spawns legal bodies and grants durability so the same load survives the entire sample.
  report.pressure=await page.evaluate(async()=>{
    const b=cityGame.battle,p=b.p,s=b.sim; b.party.setRoster(['lia','novi']);b.squadPanel.rebuild();
    p.invulnerable=true;for(const a of b.party.members){a.invulnerable=true;for(const k in a.auto)a.auto[k]=true;}
    const types=['hound','drone','heavy'];let spawned=0;
    for(let y=-176;y<=176&&spawned<22;y+=18)for(let x=-172;x<=172&&spawned<22;x+=21){
      const pos={x:p.x+x,y:p.y+y},r=Math.hypot(x,y),type=types[spawned%3],def=s.catalog.types[type];
      if(r>42&&r<170&&s.free(pos,def)&&s.visible(p,pos)&&s.hasExit(pos,def.padding)){s.add(type,pos);spawned++;}
    }
    for(const e of s.enemies)e.hp=e.stats.hp=3500;
    const frameTimes=[],fxs=[],actives=[],ids=['quantumAssembly','quantumBreak','quantumWard','spark','arc','wave','rift','effHalo'];
    let last,count=0,art=0,start=b.steps,peakDevices=0;const pad=30,samples=1200;
    return new Promise(resolve=>{function render(stamp){
      count++;
      while(b.squadView.fx.length<72){
        const j=art++,angle=j*2.39996;
        b.squadView.add(ids[j%ids.length],{x:p.x+Math.cos(angle)*(42+j%77),y:p.y+Math.sin(angle)*(28+j%63)},.67+(j%9)*.04,{sx:.44+(j%5)*.11,alpha:.59});
      }
      if(count>pad&&last!==undefined){
        frameTimes.push(stamp-last);fxs.push(b.squadView.fx.length);
        actives.push(s.enemies.filter(e=>e.hp&&!e.sleep).length);
        peakDevices=Math.max(peakDevices,b.party.members[1].quantum.slots.filter(d=>d.kind).length);
      }
      last=stamp;
      if(frameTimes.length<samples){requestAnimationFrame(render);return;}
      const t=frameTimes.toSorted((a,b)=>a-b),sum=t.reduce((x,y)=>x+y,0);
      resolve({spawned,samples,seconds:sum/1000,renderFPS:1000*t.length/sum,medianMs:t[Math.trunc(t.length/2)],
        p95Ms:t[Math.trunc(t.length*.95)],p99Ms:t[Math.trunc(t.length*.99)],worstMs:t.at(-1),over25ms:t.filter(v=>v>25).length,
        peakDevices,activeEnemies:[Math.min(...actives),Math.max(...actives)],effects:[Math.min(...fxs),Math.max(...fxs)],simulationSteps:b.steps-start,
        note:'真实训练地图，英雄/同伴无敌、敌人测试生命3500；AI、寻路、伤害、弹体、图集渲染与固定步长照常；测试器维持至少72个公共特效。'});
    }requestAnimationFrame(render);});
  });
  assert.equal(report.pressure.activeEnemies[0],16);assert(report.pressure.effects[0]>=72);assert(report.pressure.simulationSteps>report.pressure.seconds*45);
  await page.screenshot({path:out+'03_高密度小队实机.png'});
  await page.goto(new URL('/effects.html',page.url()).href);await page.waitForFunction(()=>document.body.dataset.ready==='true');
  await page.selectOption('#actorSelect','novi');assert.equal(await page.locator('#clip option').count(),7);
  await page.selectOption('#dir','left');await page.selectOption('#clip','cast');await page.locator('#weapon').uncheck();await page.click('#step');
  await page.selectOption('#actorSelect','lia');assert.equal(await page.locator('#clip option').count(),15);
  report.studio={novi:7,lia:15,hardwareToggle:true};
  assert.deepEqual(report.errors,[]);console.log(JSON.stringify(report,null,2));
}finally{await writeFile(out+'实机与帧时间.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
