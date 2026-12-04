// A browser pilot drives the normal fixed-step movement, skills and AI; spatial travel is never skipped.
// The HTML buttons, pause/continue, pickup and settlement paths are the ones used by players.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const sampleSuffix=process.env.SEED_OVERRIDE?'_种子'+Number(process.env.SEED_OVERRIDE):'';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const out=fileURLToPath(new URL('../../验收/远征/',import.meta.url));await mkdir(out,{recursive:true});
const url=process.env.MAP_URL||'http://127.0.0.1:4287/';
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1'});
const result={browser:browser.version(),paths:{},errors:[],method:'Chrome Canvas；正常碰撞、资源、技能和敌我 AI，固定步进加速移动与战斗；菜单使用实际键鼠。'};
async function pilot(page){
 await page.evaluate(()=>{
  const {battle:b,expedition:x,world:w}=cityGame,p=b.p;
  const dist=(a,z)=>Math.hypot(a.x-z.x,a.y-z.y);
  window.travel=(id,mode='walk')=>{
    const marker=x.markers().find(v=>v.id===id);
    if(!marker)throw Error('未知追踪点 '+id);
    const point={x:marker.x,y:marker.y};let route=[],since=0,prev={x:p.x,y:p.y},stuck=0;
    const start=b.core.time;let targets=[];
    function pathTo(destination){
      const a=b.sim.gridPoint(p,0,true),z=b.sim.gridPoint(destination,0);
      return a&&z?w.findPath(a.x,a.y,z.x,z.y,0):[];
    }
    function clear(a,z){return w.canSweep(a.x,a.y,z.x,z.y,0);}
    for(let f=0;f<60*600;f++){
      if(x.screen||b.failed)break;
      const task=x.route.tasks[x.route.completed],op=task?.operation;
      if(mode==='ride'||marker.id.endsWith('-device')){
        if(!op||op.ready||mode==='ride'&&(op.jammed||op.cargo))break;
        Object.assign(point,op.device);
      }
      if(f%12===0)targets=b.core.opponents(p).filter(e=>e.def&&dist(e,p)<265&&b.core.clear(p,e)).sort((a,c)=>dist(p,a)-dist(p,c));
      const enemy=targets.find(e=>e.hp>0);let dest=point;
      if(mode==='guards'&&!marker.data.foes.some(id=>x.alive(id)))break;
      if(mode==='fight'||mode==='guards'){
        if(marker.kind==='boss'&&x.route.boss.state==='defeated'||marker.kind==='objective'&&marker.data.status==='collect')break;
        const ids=marker.data.foes||[marker.data.id];
        const remaining=b.sim.enemies.filter(e=>e.hp>0&&ids.includes(e.id));
        if(remaining.length&&!enemy)dest=remaining.sort((a,c)=>dist(p,a)-dist(p,c))[0];
      }else if(mode==='walk'&&dist(p,point)<20)break;
      if(mode!=='lose'&&p.hp<p.stats.hp*.8&&p.bindings.q==='mend'&&f%10===0)b.cast('q',p);
      if(enemy&&mode!=='lose'){
        if(f%9===0){
          const caster=(bind)=>b.cast(bind,enemy);
          if(p.hp<p.stats.hp*.83&&Object.values(p.bindings).includes('mend'))caster(p.bindings.q==='mend'?'q':'e');
          if(dist(p,enemy)<105&&!p.shield)caster('aux');
          if(p.bindings.e==='seeker'&&dist(p,enemy)<200)caster('e');
          else if(dist(p,enemy)<87)caster(p.bindings.e==='emp'?'e':'q');
          if(p.grants.ammo&&p.pools.ammo<1)caster('special');else caster('primary');
        }
      }
      let dx=0,dy=0;
      if(mode!=='lose'&&!(mode==='fight'&&enemy&&dist(p,enemy)<200&&dist(p,point)<65)&&dist(p,dest)>5){
        if(!route.length||since++%60===0)route=pathTo(dest);
        while(route.length>1&&dist(p,route[0])<8)route.shift();
        while(route.length>1&&clear(p,route[1]))route.shift();
        const next=clear(p,dest)?dest:route[0];if(next){const d=dist(p,next)||1;dx=(next.x-p.x)/d;dy=(next.y-p.y)/d;}
        if(stuck>0){const a=stuck>18?1:-1;[dx,dy]=[dy*a,-dx*a];stuck--;}
        if(f%60===59){if(dist(prev,p)<4)stuck=30+f%13;prev={x:p.x,y:p.y};}
      }
      if(mode==='guards'||mode==='fight'){
        const threat=b.sim.enemies.find(e=>e.hp>0&&e.state==='windup'&&e.lock?.center&&dist(e.lock.center,p)<e.def.blastRadius+10);
        if(threat){
          const d=dist(p,threat)||1;dx=(p.x-threat.x)/d;dy=(p.y-threat.y)/d;
          if(threat.age>.35)b.cast('dash',p,{x:dx,y:dy});
        }else if(enemy&&dist(p,enemy)<60&&enemy.type!=='drone'){
          const d=dist(p,enemy)||1;dx=(p.x-enemy.x)/d;dy=(p.y-enemy.y)/d;
        }
      }
      if(mode==='fight'&&marker.kind==='boss'){
        const boss=b.sim.enemies.find(t=>t.id===marker.data.id),k=boss?.lock;
        if(boss?.state==='windup'&&boss.age>.62&&k){
          const d=dist(p,boss)||1,ux=(boss.x-p.x)/d,uy=(boss.y-p.y)/d;
          if(k.center&&dist(p,k.center)<56){dx=-ux;dy=-uy;b.cast('dash',p,{x:dx,y:dy});}
          else if(k.rail){dx=-uy;dy=ux;}
        }
      }
      b.tick(1/60,dx,dy,true);
    }
    return {screen:x.screen,time:Math.round(b.core.time-start),pos:[p.x,p.y],dist:dist(p,point),hp:p.hp,status:marker.data?.status,kills:b.kills,err:x.error||null,foes:b.sim.enemies.filter(e=>e.hp>0&&marker.data?.foes?.includes(e.id)).map(e=>[e.type,e.x,e.y])};
  };
 });
}
async function run(mode,seed,roster){
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
 page.on('pageerror',e=>result.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url());});
 page.setDefaultTimeout(10000);const action=key=>page.locator('[data-action="'+key+'"]').click();
 const read=()=>page.evaluate(()=>{const x=cityGame.expedition;return {screen:x.screen,run:x.run?.id,bag:x.store.inventory().length,report:x.store.state.lastReport,route:x.route};});
 const travel=async(id,mode)=>{const out=await page.evaluate(([id,m])=>window.travel(id,m),[id,mode]);console.log(id,mode,JSON.stringify(out));return out;};
 const interact=async(id)=>{const state=await travel(id);assert(state.dist<38,'未到交互点 '+id);
  await page.keyboard.press('f');if(await page.evaluate(()=>cityGame.expedition.screen==='nearby'))await action('near-'+id);};
 const runOperation=async()=>{
   const state=await page.evaluate(()=>{const x=cityGame.expedition,t=x.route.tasks[x.route.completed];return {live:t.foes.some(id=>x.alive(id)),active:!!t.operation};});
   if(!state.active)return;
   if(state.live)await travel('main','guards');
   for(let step=0;step<18;step++){
     const op=await page.evaluate(()=>{const x=cityGame.expedition,t=x.route.tasks[x.route.completed],op=t.operation;
       const marks=x.marks().filter(m=>m.kind==='operation');
       return {status:t.status,ready:op.ready,kind:op.kind,travel:op.travel,length:op.length,marks:marks.map(m=>({id:m.id,label:m.label})),cargo:op.cargo,jammed:op.jammed,screen:x.screen};
     });
     if(op.ready||op.status==='collect')return;
     assert(!op.screen,'行动中断 '+JSON.stringify(op));assert(op.marks.length);
     const first=op.marks[0],device=op.marks.find(m=>m.id.endsWith('-device'));
     if(first.id.includes('-gate-')||op.cargo||op.jammed){
       const station=first.id.includes('-gate-')?first.id:device.id;
       await interact(station);continue;
     }
     if(mode==='continue'&&first.id.includes('-boost-')){await interact(first.id);continue;}
     await travel(device.id,'ride');
   }
   throw Error('行动接驳未完成');
 };
 try{
  await page.goto(url+'?seed='+seed);await page.waitForFunction(()=>window.cityGame?.expedition);
  if(mode==='victory'&&!process.env.SEED_OVERRIDE)await page.screenshot({path:out+'01_港务营地.png'});
  for(const id of ['lia','novi'])await page.locator('.crew input[value='+id+']').setChecked(roster.includes(id));
  if(mode!=='death'){await action('bag');await action('item-camp-mend');await action('equip-q');if(!roster.length){await action('item-camp-seeker');await action('equip-e');}await action('back');}
  await action('depart');await pilot(page);
  const route=(await read()).route;
  if(mode==='death'){
    await interact('box-0');await action('loot-coupler');await action('back');
    const branch=route.events.find(e=>['relay','crate','beacon'].includes(e.type));assert(branch);
    await interact(branch.id);await action('event-'+({relay:'salvage',crate:'stock',beacon:'parts'})[branch.type]);
    await interact('main');await action(mode==='continue'?'start-breach':'start-objective');
    const death=await travel('main','lose');assert.equal(death.screen,'report');
  }else{
    await interact('box-0');await action('loot-reflector');await action('equip-weapon');await action('back');
    if(mode==='victory'){
      await page.keyboard.press('m');if(!sampleSuffix)await page.screenshot({path:out+'02_城区行动图.png'});await page.keyboard.press('m');
      // Visit a genuine optional site and accept its advertised low-risk branch.
      const ev=route.events.find(e=>e.type==='crate'||e.type==='beacon'||e.type==='relay'||e.type==='grid');
      if(ev){await interact(ev.id);if(!sampleSuffix)await page.screenshot({path:out+'03_支线选择.png'});await page.locator('#expBody .option-list button').first().click();}
    }
    await interact('main');await action(mode==='continue'?'start-breach':'start-objective');
    if(mode==='continue'){
      await page.keyboard.press('Escape');await action('save-exit');
      const stored=await page.evaluate(()=>structuredClone(cityGame.expedition.run.world));
      await page.reload();await page.waitForFunction(()=>window.cityGame?.expedition);await action('continue');await pilot(page);
      const after=await read();assert.equal(after.route.tasks[0].status,'active');assert.equal(after.route.boxes[0].opened,true);
      assert.deepEqual(after.route.tasks[0].foes,stored.route.tasks[0].foes);
      result.paths.saved={alive:stored.battle.enemies.length,seed,run:after.run,foes:stored.route.tasks[0].foes};
    }
    const count=mode==='victory'?4:2;
    for(let i=0;i<count;i++){
      if(i===2&&mode==='victory'){
        await interact('rest-field');
        if(await page.locator('[data-action=service-mod]').isEnabled()){
          await action('service-mod');await page.locator('#expBody .option-list button').first().click();
          assert.equal((await read()).route.rest[1].service,0);
        }else await action('back');
      }
      if(i){await interact('main');await action(mode==='continue'?'start-breach':'start-objective');}
      await runOperation();
      const ready=(await read()).route.tasks[(await read()).route.completed].status;
      if(ready!=='collect'){const win=await travel('main','fight');assert.equal(win.status,'collect');}
      await interact('main');await page.locator('#expBody .option-list button').first().click();
    }
    if(mode==='victory'){
      await interact('boss');await action('start-boss');await travel('boss','fight');await interact('boss');
    }else{await interact('extract');await action('extract');}
  }
  const end=await read();assert.equal(end.screen,'report');assert.equal(end.report.outcome,mode==='victory'?'victory':mode==='death'?'death':'extract');
  if(!process.env.SEED_OVERRIDE)await page.screenshot({path:out+({victory:'04_通关结算',extract:'05_提前撤离',death:'06_作战失败',continue:'07_续档结算'}[mode])+'.png'});
  if(mode==='death'){
    assert(end.report.lost.some(i=>i.def==='coupler'));assert(end.report.earnedMaterials>0);
    assert.equal(end.report.materials,Math.floor(end.report.earnedMaterials/2));
  }
  if(mode==='victory'){
    await action('camp');await action('bag');await action('item-camp-pistol');
    for(let rank=1;rank<=3;rank++)await action('upgrade');
    assert(await page.locator('[data-action=upgrade]').isDisabled());
    const before=await page.evaluate(()=>cityGame.expedition.store.state.profile.materials);
    await action('smelt');await action('smelt');
    const after=await page.evaluate(()=>cityGame.expedition.store.state.profile);
    assert(!after.items.some(i=>i.uid==='camp-pistol'));assert(after.materials>before);
    await page.reload();await page.waitForFunction(()=>window.cityGame?.expedition);
    const persisted=await page.evaluate(()=>cityGame.expedition.store.state.profile);
    assert.equal(persisted.materials,after.materials);assert(!persisted.items.some(i=>i.uid==='camp-pistol'));
    result.camp={rankBeforeSmelt:3,beforeSmelt:before,afterSmelt:after.materials,reloadConfirmed:true};
  }
  result.paths[mode]={seed,goals:route.objectives,events:route.events.map(e=>e.type),...end.report};
 }finally{await context.close();}
}
try{
 const paths=process.env.PATH_CASE?[process.env.PATH_CASE]:['victory','continue','extract','death'];
 for(const name of paths)await run(name,process.env.SEED_OVERRIDE?Number(process.env.SEED_OVERRIDE):{victory:170,continue:61,extract:97,death:19}[name],process.env.SOLO==='1'?[]:name==='death'?[]:name==='extract'?['novi']:['lia','novi']);
 assert.deepEqual(result.errors,[]);await writeFile(out+(process.env.PATH_CASE?'实机_'+process.env.PATH_CASE:'四路远征实测')+sampleSuffix+'.json',JSON.stringify(result,null,2)+'\n');
}finally{await browser.close();if(result.errors.length)console.error(result.errors);}
