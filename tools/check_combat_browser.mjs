// Real input paths use the shipped map, actor controls and enemy brains.
// The endurance fixture grants invulnerability only after defeat/restart acceptance.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const dir=process.env.HERO_REPORT_DIR?process.env.HERO_REPORT_DIR.replace(/\/$/,'')+'/':fileURLToPath(new URL('../验收/战斗/',import.meta.url));
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const result={browser:browser.version(),viewport:[1280,720],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  page.on('pageerror',e=>result.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url());});
  const solo=new URL(process.env.MAP_URL||'http://127.0.0.1:4189/?seed=170');
  solo.searchParams.set('party','solo');await page.goto(solo.href);await page.waitForFunction(()=>window.cityGame?.battle);
  await page.evaluate(()=>{
    window.actions=[];window.hits=[];
    cityGame.world.addEventListener('combat:release',e=>actions.push(e.detail.id));
    cityGame.world.addEventListener('combat:hit',e=>{const d=e.detail;hits.push({type:d.target.type||'hero',loss:d.loss,absorbed:d.absorbed,killed:d.killed});});
  });
  const snapshot=()=>page.evaluate(()=>{const p=cityGame.player;return {x:p.x,y:p.y,facing:p.facing,hp:p.hp,gear:p.gear.weapon,ammo:p.pools.ammo,shield:p.shield,steps:cityGame.battle.steps};});
  const aim=async type=>{
    const pos=await page.evaluate(type=>{
      const {player:p,renderer:r,battle:b}=cityGame,t=type?b.sim.enemies.find(e=>e.type===type&&e.hp>0&&e.zone?.point.name==='广场演练'):{x:p.x+140,y:p.y};
      if(!t)return null;
      const box=r.canvas.getBoundingClientRect();
      return [(t.x-Math.round(r.camera.x))*box.width/r.canvas.width+box.left,(t.y-15-Math.round(r.camera.y))*box.height/r.canvas.height+box.top];
    },type);
    if(pos)await page.mouse.move(...pos);return !!pos;
  };
  const before=await snapshot();await aim();await page.keyboard.down('a');await page.waitForTimeout(165);await page.keyboard.up('a');
  const after=await snapshot();assert(after.x<before.x-8&&after.facing==='right');result.strafeDistance=Math.round(before.x-after.x);
  await page.mouse.down();await page.waitForFunction(()=>cityGame.player.pools.ammo<=6);await page.mouse.up();
  await page.waitForTimeout(220);await page.keyboard.press('r');await page.waitForFunction(()=>cityGame.player.pools.ammo===8);
  await page.waitForTimeout(150);await page.keyboard.press('q');await page.waitForFunction(()=>cityGame.player.shield===42);
  await page.waitForTimeout(140);await page.keyboard.press('Space');await page.waitForFunction(()=>actions.includes('step'));
  await page.keyboard.press('m');assert(await page.locator('#chart').isVisible());await page.keyboard.press('m');
  await page.keyboard.press('g');assert(await page.locator('#loadout').isVisible());
  const paused=await snapshot();await page.waitForTimeout(180);assert.equal((await snapshot()).steps,paused.steps);
  await page.selectOption('#equip-weapon','sword');await page.selectOption('#equip-p1','');
  await page.selectOption('#equip-p1','lining');await page.selectOption('#equip-p1','');await page.selectOption('#equip-p1','lining');
  assert.equal(await page.evaluate(()=>cityGame.player.stats.speed),128);
  await page.screenshot({path:dir+'装备配置.png'});await page.keyboard.press('g');
  await page.click('#trainButton');
  result.lineup=await page.evaluate(()=>cityGame.battle.sim.enemies.filter(e=>e.zone?.point.name==='广场演练').map(e=>e.type));assert.deepEqual(result.lineup,['hound','drone','heavy']);
  await aim('hound');await page.keyboard.press('e');await page.waitForFunction(()=>actions.includes('emp'));
  assert(await page.evaluate(()=>cityGame.battle.sim.enemies.some(e=>e.effects.stun)));
  await page.waitForTimeout(180);await aim('hound');await page.keyboard.press('r');await page.waitForFunction(()=>actions.includes('thrust'));
  await page.waitForTimeout(320);await aim('heavy');await page.mouse.click(...await page.evaluate(()=>[cityGame.battle.pointer.x,cityGame.battle.pointer.y]));
  await page.waitForFunction(()=>actions.includes('cleave'));
  result.meleeHits=await page.evaluate(()=>hits.filter(h=>[26,39].includes(h.loss)||h.killed));assert(result.meleeHits.length);
  await page.keyboard.press('g');await page.selectOption('#equip-weapon','pistol');await page.keyboard.press('g');
  await page.click('#trainButton');await aim('hound');await page.mouse.down();
  for(let i=0;i<50;i++){if(!(await aim('hound')))break;await page.waitForTimeout(40);}
  await page.mouse.up();assert(await page.evaluate(()=>cityGame.battle.kills>=1));result.gunKill=await page.evaluate(()=>hits.filter(h=>h.killed).at(-1));
  await page.click('#debugButton');await page.waitForTimeout(110);assert(await page.locator('#debugReadout').isVisible());
  await page.screenshot({path:dir+'实战判定.png'});await page.click('#debugButton');
  await page.click('#trainButton');await page.waitForTimeout(290);await page.screenshot({path:dir+'街区演练.png'});
  await page.waitForFunction(()=>cityGame.battle.failed,null,{timeout:40000});
  assert(await page.locator('#defeat').isVisible());result.death=await snapshot();
  await page.click('#restartButton');result.restart=await snapshot();assert.equal(result.restart.hp,100);assert.equal(result.restart.gear,'pistol');
  // Clear the whole authored plaza wave with normal controls, including manual reloads.
  await page.click('#trainButton');await page.keyboard.press('q');await page.waitForTimeout(160);
  await page.keyboard.press('e');await page.waitForTimeout(370);await aim('hound');await page.mouse.down();
  const waveStart=await page.evaluate(()=>hits.length);
  for(let i=0;i<150;i++){
    const state=await page.evaluate(()=>{const {player:p,battle:b}=cityGame;
      const local=b.sim.enemies.filter(e=>e.hp>0&&e.zone?.point.name==='广场演练');
      return {alive:p.hp>0,kind:['hound','drone','heavy'].find(t=>local.some(e=>e.type===t)),
        ammo:p.pools.ammo,action:p.action?.id,guard:p.cooldowns.guard,emp:p.cooldowns.emp};
    });
    if(!state.kind||!state.alive)break;
    await aim(state.kind);
    if(!state.ammo&&!state.action)await page.keyboard.press('r');
    if(i%12===0&&!state.guard)await page.keyboard.press('q');
    if(i%12===0&&!state.emp)await page.keyboard.press('e');
    await page.waitForTimeout(65);
  }
  await page.mouse.up();
  result.fullWave=await page.evaluate(start=>({remainingHP:cityGame.player.hp,kills:cityGame.battle.kills,
    defeated:hits.slice(start).filter(h=>h.killed).map(h=>h.type)}),waveStart);
  assert.equal(result.fullWave.kills,3);assert(result.fullWave.remainingHP>0);
  assert.deepEqual(result.fullWave.defeated.slice().sort(),['drone','heavy','hound']);
  // Populate a navigable plaza around the real hero; measure the shipped draw + simulation loop.
  await page.click('#trainButton');
  result.performance=await page.evaluate(async()=>{
    const {battle:b,player:p}=cityGame,sim=b.sim;p.invulnerable=true;
    let placed=3;
    const types=['hound','drone','heavy'];
    for(let y=-140;y<=140&&placed<16;y+=23)for(let x=-150;x<=150&&placed<16;x+=23){
      if(Math.hypot(x,y)<45||Math.hypot(x,y)>160)continue;
      const type=types[placed%3],def=sim.catalog.types[type],pos={x:p.x+x,y:p.y+y};
      if(sim.free(pos,def)&&sim.visible(p,pos)&&sim.hasExit(pos,def.padding)){sim.add(type,pos);placed++;}
    }
    const times=[],start=b.steps;let last,peak=0,shots=0;
    return await new Promise(resolve=>{function frame(t){
      if(last!==undefined)times.push(t-last);last=t;
      peak=Math.max(peak,sim.enemies.filter(e=>!e.sleep&&e.hp).length);shots=Math.max(shots,sim.shots.length);
      if(times.length<300)return requestAnimationFrame(frame);
      const sorted=times.slice().sort((a,b)=>a-b),sum=times.reduce((a,b)=>a+b,0);
      resolve({samples:times.length,placed,peakActive:peak,peakEnemyShots:shots,ticks:b.steps-start,avgFPS:+(1000*times.length/sum).toFixed(2),
        p95ms:+sorted[Math.ceil(.95*times.length)-1].toFixed(2),worstMs:+sorted.at(-1).toFixed(2)});
    }requestAnimationFrame(frame);});
  });
  assert.equal(result.performance.peakActive,16);assert(result.performance.ticks>=295);
  result.eightWay=await page.evaluate(()=>{
    const b=cityGame.battle;
    return [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]].map(([x,y])=>{
      b.restart();const start={x:b.p.x,y:b.p.y};
      for(let i=0;i<6;i++)b.tick(1/60,x,y,false);
      return +Math.hypot(b.p.x-start.x,b.p.y-start.y).toFixed(3);
    });
  });
  assert(result.eightWay.every(n=>Math.abs(n-12.8)<.002));
  result.refreshReplay=await page.evaluate(()=>{
    const b=cityGame.battle;b.seed=170;
    const replays=[];
    for(const hz of [30,60,120,144]){
      b.training();const p=b.p,r=b.renderer,box=r.canvas.getBoundingClientRect();
      b.pointer={x:box.left+box.width*.66,y:box.top+box.height*.56};
      for(let f=0;f<hz*6;f++){
        if(f===hz)b.request('e');
        if(f===hz*2)b.request('q');
        if(f===hz*3)b.request('dash');
        if(f===hz*5)b.request('special');
        b.held=f<hz||f>=hz*4&&f<hz*5;
        b.tick(1/hz,f<hz*2?-.55:f>=hz*4?.75:0,f>=hz*2&&f<hz*4?1:0,false);
      }
      replays.push({hz,ticks:b.steps,hp:p.hp,x:p.x,y:p.y,ammo:p.pools.ammo,stamina:p.pools.stamina,energy:p.pools.energy,kills:b.kills,
        enemies:b.sim.enemies.map(e=>[e.type,e.hp,e.state,e.x,e.y]),shots:b.sim.shots.map(s=>[s.x,s.y]),camera:{...r.camera}});
    }
    return replays;
  });
  const {hz:initialHz,...baseline}=result.refreshReplay[0];
  for(const {hz,...other} of result.refreshReplay.slice(1))assert.deepEqual(other,baseline);
  assert.equal(baseline.ticks,360);
  result.actions=await page.evaluate(()=>Array.from(new Set(actions)));assert.deepEqual(result.errors,[]);
  await writeFile(dir+'浏览器实战.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
