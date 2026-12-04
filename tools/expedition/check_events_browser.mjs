// An isolated Chrome save exercises city event markers and the shipping expedition UI/transactions.
// Position jumps and explicit damage are setup fixtures for service, loot and reload assertions.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const dir=fileURLToPath(new URL('../../验收/远征/',import.meta.url));await mkdir(dir,{recursive:true});
const url=process.env.MAP_URL||'http://127.0.0.1:4189/';
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1'});
const report={browser:browser.version(),method:'独立 Chrome 存档。固定地图原始寻路网格，正式事件/选择/存档/奖励入口。局部场景用位置跳转、停止环境刷怪、施加致死伤害布置分支，不用于测量旅程时长或击杀难度。',errors:[]};
async function run(seed){
  const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
  const action=id=>page.locator('[data-action="'+id+'"]').click();
  page.on('pageerror',e=>report.errors.push(e.message));
  async function helper() {
    await page.evaluate(()=>{
      const {battle:b,expedition:x,world:w}=cityGame;
      window.field={
        event:type=>x.route.events.find(e=>e.type===type),
        travel(e){Object.assign(b.p,{x:e.x,y:e.y});for(const a of b.party.members)if(a.hp){const spot=b.party.spawnPoint(b.p,a.radius);if(spot)Object.assign(a,spot);}
          b.renderer.follow(b.p,0,true);x.markerCache=null;},
        clean(){for(const z of b.sim.spawner.zones)z.quota=0;
          for(const e of [...b.sim.enemies])if(!e.variant&&!e.challengeEvent){b.core.actors.delete(e);b.sim.enemies.splice(b.sim.enemies.indexOf(e),1);}
        },
        kill(e){return b.core.strike(null,e,{damage:e.hp+80,trigger:false});},
        advance(seconds){for(let i=0;i<Math.round(seconds*60);i++)x.tick(1/60);},
        data(){const r=x.run;return {id:r.id,claims:[...r.claims],materials:r.materials,supply:r.supply,loot:r.loot.map(i=>[i.def,!!i.temporary]),hp:b.party.members[0].hp,
          mods:[...x.route.mods],pending:x.route.pending.map(p=>p.options),intel:x.route.intel,events:Object.fromEntries(x.route.events.map(e=>[e.type,{status:e.status,id:e.id,units:e.units}]))};}
      };field.clean();
    });
  }
  async function at(type){
    const id=await page.evaluate(type=>{const e=field.event(type);field.travel(e);return e.id;},type);
    await page.keyboard.press('f');
    if(await page.evaluate(()=>cityGame.expedition.screen==='nearby'))await action('near-'+id);
    await page.waitForFunction(()=>cityGame.expedition.screen==='event');
  }
  async function reload(){
    await page.evaluate(()=>cityGame.expedition.saveExit());await page.reload();await page.waitForFunction(()=>window.cityGame?.expedition);
    await action('continue');await helper();
  }
  try{
    await page.goto(url+'?seed='+seed);await page.waitForFunction(()=>window.cityGame?.expedition?.store.writeAccess);
    await action('depart');await helper();
    if(seed===1){
      report.reachability=await page.evaluate(async()=>{
        const {battle:b,world:w}=cityGame,{createRoute}=await import('/game/expedition/routes.js');
        const {createEvent,chooseEvent}=await import('/game/expedition/challenges.js');
        const source=b.sim.gridPoint(w.spawn,0,true),types={},placeSet=new Set(),failures=[],cache=new Map();
        const path=q=>{const end=b.sim.gridPoint(q,0,true);if(!end)return false;const k=end.x+','+end.y;
          if(!cache.has(k))cache.set(k,w.findPath(source.x,source.y,end.x,end.y,0).length>0);return cache.get(k);};
        let checked=0,terminals=0;
        for(let seed=1;seed<=80;seed++){
          const route=createRoute(seed,w.anchors,w.points('Loot'),p=>b.sim.gridPoint(p,0));
          for(const layout of route.events){const p=layout.point;checked++;types[layout.type]=(types[layout.type]||0)+1;placeSet.add(p.x+','+p.y);
            if(!path(p)){failures.push({seed,type:layout.type,point:p});continue;}
            if(layout.type==='relay'){
              const e=createEvent('audit',layout.type,p,layout.seed);field.travel(e);
              const ok=chooseEvent(e,'link',{battle:b,reward:()=>true});
              if(!ok||e.marks.length!==2||e.marks.some(m=>!path(m)))failures.push({seed,type:'relay terminal',point:p});
              else terminals+=e.marks.length;
              // This is a geometry fixture. Drop the auditioned defenders, retaining production map and navigation.
              for(const id of e.units){const a=b.sim.enemies.find(v=>v.id===id);if(a){b.core.actors.delete(a);b.sim.enemies.splice(b.sim.enemies.indexOf(a),1);}}
            }
          }
        }return {seeds:80,checked,distinctPoints:placeSet.size,terminals,types,failures};
      });
      assert.equal(report.reachability.failures.length,0);
      await at('trial');await action('event-accept');await reload();
      const issued=await page.evaluate(()=>field.data());
      assert.equal(issued.loot.filter(i=>i[1]).length,1);assert.equal(issued.events.trial.status,'active');
      const claim=await page.evaluate(()=>{
        const x=cityGame.expedition,e=field.event('trial'),foe=x.b.sim.enemies.find(t=>e.units.includes(t.id));field.kill(foe);field.advance(.1);
        const drop=x.route.drops.find(d=>d.id==='drop-'+foe.id);
        if(!drop)throw Error('精英死亡后没有掉落');x.pickup(drop);const a=field.data();x.pickup(drop);field.advance(.1);const z=field.data();
        return {a,z,variant:foe.variant,drop:drop.gear};
      });assert.deepEqual(claim.a,claim.z);assert.equal(claim.a.events.trial.status,'complete');assert.equal(claim.a.loot.filter(i=>!i[1]).length,2);
      await reload();const after=await page.evaluate(()=>field.data());assert.deepEqual(after,claim.a);
      report.trial={variant:claim.variant,lootAfterLoan:issued.loot,lootAfterCompletion:after.loot,claims:after.claims,materials:after.materials,supply:after.supply};
      await at('crate');await action('event-tune');const draft=await page.evaluate(()=>field.data().pending[0]);assert(draft.length);
      assert(!draft.some(id=>['dash_charge','guard_counter','squad_relay','emp_echo'].includes(id)));
      await action('mod-'+draft[0]);await reload();const tuned=await page.evaluate(()=>field.data());assert(tuned.mods.includes(draft[0]));report.experimental={draft,kept:tuned.mods};
      await at('beacon');await action('event-broadcast');const scan=await page.evaluate(()=>{
        const x=cityGame.expedition,e=field.event('beacon');const intel=x.route.intel;
        const mark=x.markers().some(m=>m.kind==='boss');field.travel({x:e.x+241,y:e.y});field.advance(.1);
        return {intel,mark,state:e.status,pursuers:e.units.length};
      });assert(scan.intel&&scan.mark&&scan.state==='complete'&&scan.pursuers>0);report.beacon=scan;
    }else{
      await at('grid');await action('event-tap');const failed=await page.evaluate(()=>{
        const e=field.event('grid');field.advance(3);const hp=cityGame.player.hp;
        field.travel({x:e.x+151,y:e.y});field.advance(.05);return {hp,status:e.status,pulses:e.pulses,reward:field.data().claims};
      });assert.equal(failed.status,'failed');assert.equal(failed.pulses,1);assert.equal(failed.reward.length,0);await reload();report.grid=failed;
      await at('repair');await page.evaluate(()=>field.kill(cityGame.battle.party.members[0]));await action('event-revive');
      const first=await page.evaluate(()=>field.data());assert(first.hp>0);assert.equal(first.events.repair.status,'complete');
      await reload();
      report.repair=await page.evaluate(()=>{
        const {battle:b,expedition:x}=cityGame,e=field.event('repair');field.kill(b.party.members[0]);field.travel(e);
        const repeat=x.choose(e,'revive');return {repeat,after:b.party.members[0].hp,service:e.status};
      });assert.equal(report.repair.repeat,false);assert.equal(report.repair.after,0);
      report.rest=await page.evaluate(()=>{
        const {expedition:x,battle:b}=cityGame,r=x.route.rest[0];field.travel(r);
        const first=x.service(r,'revive'),restored=b.party.members[0].hp;field.kill(b.party.members[0]);
        return {first,restored,second:x.service(r,'revive'),remaining:r.revive,health:b.party.members[0].hp,extra:r.service};
      });
      assert(report.rest.first&&report.rest.restored>0&&!report.rest.second&&report.rest.remaining===0&&report.rest.health===0);
      await reload();assert.equal(await page.evaluate(()=>cityGame.expedition.route.rest[0].revive),0);
      await at('relay');await action('event-link');
      const progress=await page.evaluate(()=>{
        const e=field.event('relay'),b=cityGame.battle;
        for(const id of e.units)field.kill(b.sim.enemies.find(v=>v.id===id));
        field.travel(e.marks[0]);field.advance(4.1);return e.marks.map(m=>m.progress);
      });
      assert.equal(progress[0],4);assert.equal(progress[1],0);
      await reload();
      report.relay=await page.evaluate(()=>{
        const e=field.event('relay'),onLoad=e.marks.map(m=>m.progress);
        field.travel(e.marks[1]);field.advance(4.1);
        return {onLoad,final:e.marks.map(m=>m.progress),status:e.status,alliesAlive:cityGame.battle.party.members.filter(a=>a.hp>0).length,
          claims:field.data().claims.filter(id=>id.includes(e.id)),pending:field.data().pending.length};
      });
      assert.deepEqual(report.relay.onLoad,[4,0]);assert.deepEqual(report.relay.final,[4,4]);
      assert(report.relay.alliesAlive===0&&report.relay.claims.length===1&&report.relay.pending===1);
      await page.locator('#expBody .option-list button').first().click();
      // Repair drones use the same enemy:drop -> route pickup path as all other kills.
      report.drones=await page.evaluate(async()=>{
        const {expedition:x,battle:b}=cityGame,sim=b.sim;
        const {variantDef,placeNearby}=await import('/game/enemies/variants.js');
        const pos=placeNearby(sim,b.p,variantDef(sim.catalog,'securityBoss'),[64,82,100]),boss=sim.addVariant('securityBoss',pos);
        const getD=()=>{const q=placeNearby(sim,boss,variantDef(sim.catalog,'repairDrone'));const d=sim.addVariant('repairDrone',q);d.challenge.parent=boss.id;return d;};
        const down=getD();field.kill(down);const d=x.route.drops.find(v=>v.id==='drop-'+down.id);x.pickup(d);const m=x.run.materials;x.pickup(d);
        const exhausted=getD();exhausted.challenge.repairs=3;sim.tick(1/60,{x:b.p.x-200,y:b.p.y-150,w:400,h:300},[b.p]);
        return {downClaims:x.run.claims.filter(id=>id===d.id).length,stableMaterials:x.run.materials===m,
          exhaustedDrop:x.route.drops.some(v=>v.id==='drop-'+exhausted.id),exhaustedPresent:sim.enemies.includes(exhausted)};
      });
      assert(report.drones.downClaims===1&&report.drones.stableMaterials&&!report.drones.exhaustedDrop&&!report.drones.exhaustedPresent);
    }
  }finally{await context.close();}
}
try{await run(1);await run(2);assert.deepEqual(report.errors,[]);}
finally{await writeFile(dir+'事件地图与结算实机.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
