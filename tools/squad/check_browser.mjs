// Exercises the shipped Canvas and its actual keyboard, pointer and HTML controls in Chrome.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {cpus,totalmem,platform} from 'node:os';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=process.env.SQUAD_REPORT_DIR?process.env.SQUAD_REPORT_DIR.replace(/\/$/,'')+'/':fileURLToPath(new URL('../../验收/小队/',import.meta.url));await mkdir(out,{recursive:true});
const url=process.env.MAP_URL||'http://127.0.0.1:4189/?mode=training&seed=170';
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const samples=Math.max(360,Number(process.env.FRAME_SAMPLES)||600);
const report={mode:process.env.HEADED==='1'?'visible':'headless',browser:browser.version(),platform:platform(),cpu:cpus()[0].model,memoryGiB:Math.round(totalmem()/2**30),viewport:[1440,900],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
 page.setDefaultTimeout(8000);
 await page.goto(url);await page.waitForFunction(()=>window.cityGame?.battle?.party?.selected);
 await page.evaluate(()=>{
   window.log=[];for(const key of ['cast','release','beamPulse','blink','hit','revive'])cityGame.world.addEventListener('combat:'+key,ev=>{
     const d=ev.detail;log.push({key,id:d.id||d.action?.id,actor:d.actor?.id||d.source?.id,target:d.target?.id,index:d.index,loss:d.loss,when:cityGame.battle.core.time});});
 });
 const state=()=>page.evaluate(()=>{const b=cityGame.battle,a=b.party.selected;return {x:a.x,y:a.y,px:b.p.x,py:b.p.y,hp:a.hp,order:a.order.kind,aim:b.party.aiming?.key};});
 const screen=async key=>page.evaluate(key=>{
   const {battle:b,renderer:r}=cityGame,pos=window[key],box=r.canvas.getBoundingClientRect();return [box.left+(pos.x-Math.round(r.camera.x))*box.width/r.canvas.width,box.top+(pos.y-Math.round(r.camera.y))*box.height/r.canvas.height];
 },key);
 const start=await state(),stepStart=await page.evaluate(()=>cityGame.battle.steps);await page.keyboard.down('a');
 await page.waitForFunction(step=>cityGame.battle.steps>=step+22,stepStart);await page.keyboard.up('a');await page.waitForTimeout(500);
 const moved=await state();report.explore={hero:Math.hypot(moved.px-start.px,moved.py-start.py),lia:Math.hypot(moved.x-start.x,moved.y-start.y)};
 assert(report.explore.hero>15&&report.explore.lia>10);
 await page.keyboard.press('1');assert(await page.locator('.party-body').isVisible());await page.selectOption('select[aria-label="小队阵型"]','rear');
 assert.equal(await page.evaluate(()=>cityGame.battle.party.formation),'rear');
 await page.click('[data-order=guard]');assert.equal((await state()).order,'guard');await page.click('[data-order=follow]');
 await page.click('#soundButton');assert(await page.evaluate(()=>cityGame.battle.view.audio.state==='running'));
 await page.waitForFunction(()=>cityGame.battle.view.samples?.size===9);report.decodedSounds=9;
 await page.click('#trainButton');
 // Freeze only the enemy decision loop for the two reproducible manual-aim captures. Collision, action timing and damage remain live.
 report.manualFixture=await page.evaluate(()=>{
   const {battle:b,player:p}=cityGame,a=b.party.selected,z=b.sim.enemies.filter(e=>e.zone?.point.name==='广场演练');
   for(const k in a.auto)a.auto[k]=false;
   b.sim.tick=()=>{};a.action=null;a.stagger=0;a.cooldowns={};b.party.order(a,'guard',{point:a});
   const targets=z.slice(0,2);let arrangement;
   for(const [dx,dy] of [[1,0],[0,-1],[-1,0],[0,1]]){
     const poses=[45,77].map(d=>({x:a.x+dx*d,y:a.y+dy*d}));
     if(poses.every((q,i)=>b.world.canSweep(q.x,q.y,q.x,q.y,0)&&b.core.clear(a,q)&&Math.hypot(q.x-p.x,q.y-p.y)>18)){
       for(let i=0;i<2;i++){Object.assign(targets[i],poses[i]);targets[i].hp=targets[i].stats.hp=240;targets[i].facing=dx>0?'left':dx<0?'right':dy>0?'back':'front';}
       window.beamPoint={x:a.x+dx*105,y:a.y+dy*105};window.risePoint=targets[0];arrangement=poses;break;
     }
   }
   if(!arrangement)throw Error('演练点没有开阔方向');
   return {types:z.map(e=>e.type),direction:window.beamPoint,targets:targets.map(t=>t.id)};
 });
 assert.deepEqual(report.manualFixture.types,['hound','drone','heavy']);
 await page.locator('[data-auto=beam]').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-auto=beam]').checked);
 await page.locator('[data-auto=beam]').check();assert(await page.evaluate(()=>cityGame.battle.party.selected.auto.beam));await page.locator('[data-auto=beam]').uncheck();
 await page.keyboard.press('x');await page.mouse.move(...await screen('beamPoint'));assert.equal((await state()).aim,'beam');
 await page.mouse.click(...await screen('beamPoint'),{button:'right'});assert.equal((await state()).aim,undefined);
 await page.keyboard.press('x');await page.mouse.move(...await screen('beamPoint'));
 await page.screenshot({path:out+'01_光束瞄准.png'});
 await page.mouse.click(...await screen('beamPoint'));await page.waitForFunction(()=>log.some(e=>e.key==='beamPulse'));
 await page.screenshot({path:out+'02_光束释放.png'});await page.waitForFunction(()=>log.filter(e=>e.key==='beamPulse').length>=6);
 report.manualBeam=await page.evaluate(ids=>({pulses:log.filter(e=>e.key==='beamPulse').map(e=>e.index),losses:ids.map(id=>log.filter(e=>e.key==='hit'&&e.actor==='lia'&&e.target===id&&e.loss===15).length)}),report.manualFixture.targets);
 assert.deepEqual(report.manualBeam.pulses,[1,2,3,4,5,6]);assert.deepEqual(report.manualBeam.losses,[6,6]);
 await page.waitForFunction(()=>!cityGame.battle.party.selected.action);
 await page.keyboard.press('z');await page.mouse.click(...await screen('risePoint'));
 await page.waitForFunction(()=>log.some(e=>e.key==='blink'));await page.screenshot({path:out+'03_升龙击飞.png'});
 report.manualRise=await page.evaluate(()=>{const a=cityGame.battle.party.selected,t=window.risePoint;return {gap:Math.hypot(a.x-t.x,a.y-t.y),radii:a.radius+t.radius,remainingCD:a.cooldowns.holyRise,airborne:!!t.effects.airborne};});
 assert(report.manualRise.gap>=report.manualRise.radii&&report.manualRise.airborne);
 await page.keyboard.press('b');await page.mouse.click(...await screen('risePoint'));assert.equal((await state()).order,'focus');
 await page.keyboard.press('v');await page.keyboard.press('t');assert.equal((await state()).order,'follow');
 // Restore automatic beam via the same control, then test the full enemy brains on the plaza.
 await page.locator('[data-auto=beam]').check();
 await page.selectOption('select[aria-label="小队阵型"]','vanguard');
 await page.click('#trainButton');
 report.autoBattle=await page.evaluate(()=>{
   const b=cityGame.battle;window.log.length=0;let minGap=Infinity;const roster=b.sim.enemies.filter(t=>t.zone?.point.name==='广场演练');
   for(let i=0;i<60*7&&!b.failed;i++){b.tick(1/60,0,0,false);for(const e of roster)if(e.hp>0&&b.party.selected.hp>0)minGap=Math.min(minGap,Math.hypot(e.x-b.party.selected.x,e.y-b.party.selected.y)-e.radius-b.party.selected.radius);}
   return {skills:[...new Set(log.filter(e=>e.key==='release'&&e.actor==='lia').map(e=>e.id))],kills:b.kills,minGap,liaHP:b.party.selected.hp,heroHP:b.p.hp};
 });
 assert(report.autoBattle.skills.includes('holySlash'));assert(report.autoBattle.skills.some(k=>k==='holyRise'||k==='holyBeam'));assert(report.autoBattle.minGap>-.1);
 await page.screenshot({path:out+'04_广场自主作战.png'});
 // Fight together using the normal player weapons, keyboard and mouse against the authored three-enemy wave.
 await page.evaluate(()=>{cityGame.battle.restart();window.log.length=0;});await page.click('#trainButton');
 assert(await page.evaluate(()=>cityGame.player.hp>0&&cityGame.battle.sim.enemies.filter(e=>e.zone?.point.name==='广场演练').length===3));
 await page.keyboard.press('q');await page.waitForTimeout(170);await page.keyboard.press('e');await page.waitForTimeout(320);
 let pressed=false;
 for(let i=0;i<125;i++){
   const f=await page.evaluate(()=>{
     const {battle:b,player:p,renderer:r}=cityGame;
     const foes=b.sim.enemies.filter(e=>e.hp>0&&e.zone?.point.name==='广场演练');
     const t=['hound','drone','heavy'].map(type=>foes.find(e=>e.type===type)).find(Boolean);
     if(!t||!p.hp)return null;
     const box=r.canvas.getBoundingClientRect();
     return {x:box.left+(t.x-Math.round(r.camera.x))*box.width/r.canvas.width,y:box.top+(t.y-14-Math.round(r.camera.y))*box.height/r.canvas.height,
       ammo:p.pools.ammo,action:p.action?.id,shield:p.cooldowns.guard,emp:p.cooldowns.emp};
   });
   if(!f)break;
   await page.mouse.move(f.x,f.y);
   if(!pressed){await page.mouse.down();pressed=true;}
   if(!f.ammo&&!f.action)await page.keyboard.press('r');
   if(i%12===0&&!f.shield)await page.keyboard.press('q');if(i%12===0&&!f.emp)await page.keyboard.press('e');
   if(i===10)await page.screenshot({path:out+'04b_并肩作战.png'});
   await page.waitForTimeout(75);
 }
 if(pressed)await page.mouse.up();
 report.coopWave=await page.evaluate(()=>{
   const b=cityGame.battle;const hit=id=>log.filter(e=>e.key==='hit'&&e.actor===id&&e.loss>0).length;
   return {heroHits:hit('cendu'),liaHits:hit('lia'),casts:log.filter(e=>e.key==='release').map(e=>e.id),heroHP:b.p.hp,liaHP:b.party.selected.hp,kills:b.kills,
     survivors:b.sim.enemies.filter(e=>e.hp>0&&e.zone?.point.name==='广场演练').map(e=>e.type)};
 });
 assert(report.coopWave.heroHits>0&&report.coopWave.liaHits>0&&report.coopWave.heroHP>0&&report.coopWave.kills===3,JSON.stringify(report.coopWave));
 // Find a reachable route requiring at least one real map corner.
 report.path=await page.evaluate(()=>{
   const b=cityGame.battle;b.restart();const a=b.party.selected;a.auto={primary:false,rise:false,beam:false};
   const base={x:a.x,y:a.y},from=b.sim.gridPoint(a,0,true);let found;const sim=b.sim;
   for(let r=55;r<=180&&!found;r+=15)for(let i=0;i<36&&!found;i++){
     const q=sim.gridPoint({x:a.x+r*Math.cos(i*Math.PI/18),y:a.y+r*Math.sin(i*Math.PI/18)},0,true);
     if(!q||b.core.clear(a,q)||Math.hypot(q.x-b.p.x,q.y-b.p.y)<22)continue;
     const route=b.world.findPath(from.x,from.y,q.x,q.y,0);if(route.length>2&&route.length<28)found=q;
   }
   if(!found)throw Error('实际地图没有找到绕角样例');
   if(!b.party.order(a,'move',{point:found}))throw Error('可达指令失败');
   let usedPath=false,wall=false;
   for(let i=0;i<780;i++){b.tick(1/60,0,0,false);usedPath||=a.route.length>0;wall||=!b.world.canSweep(a.x,a.y,a.x,a.y,0);if(a.order.kind==='guard')break;}
   return {from:base,to:found,usedPath,wall,order:a.order.kind,remaining:Math.hypot(a.x-found.x,a.y-found.y)};
 });
 assert(report.path.usedPath&&!report.path.wall&&report.path.remaining<8&&report.path.order==='guard',JSON.stringify(report.path));
 report.restAndDefeat=await page.evaluate(()=>{
   const b=cityGame.battle;b.training();const a=b.party.selected,foe=b.sim.enemies.find(e=>e.type==='hound');
   b.core.strike(foe,a,{damage:999});const fallen=a.hp;for(let i=0;i<30;i++)b.tick(1/60,0,0,false);const stillDown=a.hp;
   const rest=b.world.points('Rest')[0];Object.assign(b.p,{x:rest.p.useX,y:rest.p.useY});cityGame.interact();
   for(let i=0;i<36;i++)b.tick(1/60,0,0,false);const revived=a.hp;
   b.core.strike(foe,b.p,{damage:999});for(let i=0;i<120;i++)b.tick(1/60,0,0,false);
   return {fallen,stillDown,revived,safe:rest.name,failed:b.failed};
 });
 assert.equal(report.restAndDefeat.stillDown,0);assert.equal(report.restAndDefeat.revived,96);assert(report.restAndDefeat.failed);assert(await page.locator('#defeat').isVisible());
 await page.click('#restartButton');assert.equal(await page.evaluate(()=>cityGame.player.hp),100);
 await page.click('#trainButton');
 report.performance=await page.evaluate(async samples=>{
   const b=cityGame.battle,p=cityGame.player,a=b.party.selected,s=b.sim,roster=['hound','drone','heavy'];
   p.invulnerable=true;a.invulnerable=true;
   let local=s.enemies.filter(e=>e.zone?.point.name==='广场演练').length;
   for(let y=-180;y<180&&local<20;y+=22)for(let x=-170;x<170&&local<20;x+=23){
     const q={x:p.x+x,y:p.y+y},r=Math.hypot(x,y),type=roster[local%3],def=s.catalog.types[type];
     if(r>36&&r<165&&s.free(q,def)&&s.visible(p,q)&&s.hasExit(q,def.padding)){s.add(type,q);local++;}
   }
   for(const e of s.enemies)if(e.hp>0)e.hp=e.stats.hp=1800;
   const gen=(n)=>{for(let i=0;i<n;i++){const j=(count+i)%72,ang=j*2.39996,id=['spark','arc','regen','rift','effHalo','wave'][j%6];
     b.squadView.add(id,{x:p.x+Math.cos(ang)*(30+j),y:p.y+Math.sin(ang)*(20+j%55)},.8,{sx:.65,alpha:.6});}};
   let count=0,last,peakFx=0,minFx=1000,peakEnemy=0,minEnemy=Infinity,activeTotal=0;const frames=[];const start=b.steps;
   return new Promise(resolve=>{function sample(stamp){
     const active=b.squadView.fx.length;gen(Math.max(0,72-active));count++;peakFx=Math.max(peakFx,b.squadView.fx.length);minFx=Math.min(minFx,b.squadView.fx.length);
     const activeEnemy=s.enemies.filter(e=>e.hp&&!e.sleep).length;peakEnemy=Math.max(peakEnemy,activeEnemy);
     if(count>31){minEnemy=Math.min(minEnemy,activeEnemy);activeTotal+=activeEnemy;}
     if(last!==undefined&&count>31)frames.push(stamp-last);last=stamp;
     if(frames.length<samples){requestAnimationFrame(sample);return;}
     const sorted=frames.slice().sort((x,y)=>x-y),pct=f=>+sorted[Math.ceil(f*sorted.length)-1].toFixed(2);
     resolve({samples:frames.length,placed:local,peakActiveEnemies:peakEnemy,minActiveEnemies:minEnemy,meanActiveEnemies:+(activeTotal/frames.length).toFixed(2),minFx,peakFx,ticks:b.steps-start,elapsedMs:+frames.reduce((x,y)=>x+y).toFixed(2),
       avgFPS:+(1000*frames.length/frames.reduce((x,y)=>x+y)).toFixed(2),p50ms:pct(.5),p95ms:pct(.95),p99ms:pct(.99),worstMs:pct(1),over25ms:frames.filter(x=>x>25).length});
   }requestAnimationFrame(sample);});
 },samples);assert(report.performance.peakActiveEnemies>=15&&report.performance.minFx>=72);
 await page.goto(new URL('effects.html',url).href);await page.waitForFunction(()=>document.body.dataset.ready==='true');
 const count=await page.locator('#effects button').count();await page.fill('#search','刻环');assert.equal(await page.locator('#effects button').count(),1);await page.click('[data-effect=effHalo]');
 await page.fill('#search','');await page.selectOption('#category','斩击');assert(await page.locator('#effects button').count()>1);await page.click('[data-effect=arcPlus]');
 await page.selectOption('#speed','0.5');await page.click('#play');const stopped=await page.textContent('#frame');await page.waitForTimeout(120);assert.equal(await page.textContent('#frame'),stopped);
 await page.click('#step');await page.waitForTimeout(60);assert.notEqual(await page.textContent('#frame'),stopped);
 await page.fill('#delay','100');for(const [id,v] of [['rotation','35'],['zoom','145'],['hue','-25']])await page.locator('#'+id).fill(v);
 await page.click('#stack');assert.equal(await page.locator('#layers button').count(),1);await page.selectOption('#category','光束');await page.click('[data-effect=beam]');await page.selectOption('#clip','beam');
 await page.selectOption('#dir','right');await page.click('#play');await page.waitForTimeout(160);await page.screenshot({path:out+'05_动作与特效预览.png'});
 await page.click('#clear');await page.check('#solo');await page.uncheck('#weapon');await page.click('#play');await page.waitForTimeout(50);
 const noWeapon=await page.locator('#stage').evaluate(c=>c.toDataURL());await page.check('#weapon');await page.waitForTimeout(70);assert.notEqual(await page.locator('#stage').evaluate(c=>c.toDataURL()),noWeapon);
 report.studio={effects:count,actions:await page.locator('#clip option').count(),categories:(await page.locator('#category option').count())-1};
 assert.equal(report.studio.categories,12);assert.equal(report.studio.actions,15);assert.deepEqual(report.errors,[]);
 console.log(JSON.stringify(report,null,2));
}finally{await writeFile(out+'浏览器实测.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
