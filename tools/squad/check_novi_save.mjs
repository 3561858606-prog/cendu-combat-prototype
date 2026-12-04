import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=fileURLToPath(new URL('../../验收/远征/诺薇/',import.meta.url));await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={browser:browser.version(),errors:[]};
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(7000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
  await page.goto(process.env.MAP_URL||'http://127.0.0.1:4189/?seed=7262');
  await page.waitForFunction(()=>window.cityGame?.expedition?.store.writeAccess);
  await page.locator('.crew input[value=novi]').check();await page.click('[data-action=depart]');
  await page.waitForFunction(()=>cityGame.expedition.running);
  // Position at the actual procedural box, then interact through the live map/pickup/bag controls.
  const box=await page.evaluate(()=>{
    const x=cityGame.expedition,box=x.route.boxes[0];Object.assign(x.b.p,{x:box.x,y:box.y});return box.id;
  });
  await page.keyboard.press('f');if(await page.locator('[data-action="near-'+box+'"]').isVisible())await page.click('[data-action="near-'+box+'"]');
  await page.click('[data-action=loot-reflector]');await page.click('[data-action=equip-weapon]');await page.click('[data-action=back]');
  const fixture=await page.evaluate(()=>{
    const x=cityGame.expedition,b=x.b,p=b.party,a=p.members.find(m=>m.id==='novi'),lia=p.members.find(m=>m.id==='lia');
    const run=n=>{for(let i=0;i<n;i++)b.tick(1/60,0,0,false);};
    const point=(who,r,valid)=>{
      for(let i=0;i<48;i++){const ang=i*Math.PI/24,q={x:who.x+Math.cos(ang)*r,y:who.y+Math.sin(ang)*r};if(valid(q))return q;}
      throw Error('fixture has no legal position');
    };
    for(const member of p.members){Object.assign(member,p.spawnPoint(b.p,member.radius));for(const key in member.auto)member.auto[key]=false;p.order(member,'guard',{point:member});}
    const deploy=(key,r)=>{
      const skill=a.template.skills[a.bindings[key]],q=point(a,r,q=>b.core.behavior(a,skill).canStart(b.core,a,{point:q}));
      if(!p.cast(a,key,{point:q}))throw Error('cannot deploy '+key);run(32);
    };
    deploy('deploy',34);deploy('screen',24);
    const turret=a.quantum.slots[0],receiver=b.sim.targets.get(turret.id);
    const q=point(turret,42,q=>b.sim.free(q,b.sim.catalog.types.drone)&&b.core.clear(q,a)&&b.core.clear(q,turret)&&Math.hypot(q.x-a.x,q.y-a.y)>50);
    const enemy=b.sim.addVariant('eliteDrone',q);enemy.sleep=false;
    receiver.hurt(11,enemy);p.order(a,'attack',{target:enemy});p.select(a);a.auto.screen=false;
    if(!p.cast(a,'primary',{target:enemy}))throw Error('cannot launch quantum shot');
    for(let i=0;i<30&&!b.core.bullets.some(v=>v.owner===a);i++)run(1);
    // Invoke the actual drone's locked volley. Freeze immediately by opening the normal inventory.
    enemy.target=receiver;enemy.lastSeen={x:receiver.x,y:receiver.y};
    enemy.lock=enemy.brain.lock(b.sim,enemy,receiver);enemy.brain.strike(b.sim,enemy);
    if(!b.core.bullets.some(v=>v.owner===a)||!b.sim.shots.some(v=>v.source===enemy))throw Error('missing live projectile');
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG',bubbles:true}));
    return {enemy:enemy.id,device:receiver.id,seed:x.run.seed,claim:x.run.claims[0],item:x.run.loot[0].uid};
  });
  // A second successful trade while projectiles are in flight must capture the same world and unique loot.
  await page.click('[data-action=item-camp-sword]');await page.click('[data-action=equip-weapon]');
  const state=(tab=page)=>tab.evaluate(({enemy:targetId,device})=>{
    const x=cityGame.expedition,b=x.b,p=b.party,a=p.members.find(v=>v.id==='novi'),lia=p.members.find(v=>v.id==='lia'),e=b.sim.enemies.find(v=>v.id===targetId);
    return {run:x.run.id,seed:x.run.seed,claims:x.run.claims,gear:b.p.gear.weapon,loot:x.run.loot.map(i=>i.uid),supply:x.run.supply,
      opened:x.route.boxes[0].opened,completed:x.route.completed,events:x.route.events.map(e=>[e.id,e.status]),
      devices:a.quantum.slots,receiverHP:b.sim.targets.get(device)?.hp,enemy:[e.id,e.variant,e.hp],enemyTargetsDevice:e.target===b.sim.targets.get(device),
      turretFire:b.core.bullets.filter(v=>v.owner===a).map(v=>[v.x,v.y,v.left,v.spec.damage]),
      enemyVolley:b.sim.shots.filter(v=>v.source===e).map(v=>[v.x,v.y,v.life]),clock:b.core.time,ammo:{...b.p.pools},
      power:a.pools.energy,cooldowns:a.cooldowns,liaOrder:lia.order.kind,noviOrder:a.order.kind,orderedEnemy:a.order.target===e,
      selected:p.selected.id,auto:{...a.auto},actorCount:b.sim.targets.size,ongoingAction:a.action?.id,
      chargeState:a.action?.age??null};
  },fixture);
  const before=await state();
  assert(before.enemyTargetsDevice&&before.orderedEnemy&&before.opened&&before.gear==='sword'&&before.receiverHP===53);
  assert.equal(before.enemyVolley.length,3);assert(before.turretFire.length>0);assert.equal(before.loot.length,1);
  const transaction=await page.evaluate(()=>{const store=cityGame.expedition.store,s=JSON.parse(localStorage.getItem(store.key));
    return {gear:s.run.slots.weapon,revision:s.revision,claimed:s.run.claims,bullets:s.run.world.battle.bullets.length,shots:s.run.world.battle.shots.length};});
  assert.equal(transaction.gear,'camp-sword');assert.deepEqual(transaction.claimed,before.claims);assert(transaction.bullets>0&&transaction.shots>=3);
  // Recover an independent browser from only the acknowledged equip transaction, simulating process loss before saveExit.
  const crashContext=await browser.newContext({storageState:await page.context().storageState(),viewport:{width:1440,height:900}});
  const recovery=await crashContext.newPage();
  recovery.on('pageerror',e=>report.errors.push('crash-recovery '+e.message));
  await recovery.goto(page.url());await recovery.waitForFunction(()=>window.cityGame?.expedition?.store.writeAccess);
  const resumePaused=async tab=>{
    const button=tab.locator('[data-action=continue]');
    await button.evaluate(b=>b.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true})),{once:true}));
    await button.click();await tab.locator('[data-action=resume]').waitFor();
  };
  await resumePaused(recovery);const afterTransaction=await state(recovery);
  assert.deepEqual(afterTransaction,before);report.transactionRecovery={matched:true,revision:transaction.revision};
  await crashContext.close();await page.bringToFront();
  // Pause in the same input task that closes the bag, before the next animation frame.
  await page.locator('[data-action=back]').evaluate(b=>b.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true})),{once:true}));
  await page.click('[data-action=back]');await page.click('[data-action=save-exit]');await page.locator('[data-action=continue]').waitFor();
  await page.reload();await page.waitForFunction(()=>window.cityGame?.expedition?.store.writeAccess);
  await resumePaused(page);const restored=await state();
  report.fixture=fixture;report.transaction=transaction;report.before=before;report.restored=restored;
  assert.deepEqual(restored,before);
  await page.click('[data-action=resume]');
  await page.waitForFunction(id=>cityGame.battle.sim.enemies.find(e=>e.id===id).hp<90||cityGame.battle.core.bullets.length===0,fixture.enemy);
  const after=await page.evaluate(id=>{const x=cityGame.expedition,b=x.b;return {enemyHp:b.sim.enemies.find(e=>e.id===id)?.hp,claims:x.run.claims,unique:x.run.loot.map(e=>e.uid)};},fixture.enemy);
  assert(after.enemyHp<90);assert.deepEqual(after.unique,before.loot);assert.deepEqual(after.claims,before.claims);
  report.after=after;assert.deepEqual(report.errors,[]);report.passed=true;console.log(JSON.stringify({passed:true,fixture,before,after}));
}finally{await writeFile(out+'正式入口存档边界.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
