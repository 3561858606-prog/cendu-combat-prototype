// Runs three isolated build matchups in the real city renderer. Only the encounter and starting equipment are fixtures.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const directory=fileURLToPath(new URL('../../验收/远征/',import.meta.url));
await mkdir(directory,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1'});
const report={browser:browser.version(),scene:'原城区、独立首领遭遇。固定装备和站位，原生命/伤害/冷却/敌人AI，自动输入每步1/60秒。',scenarios:[],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(process.env.MAP_URL||'http://127.0.0.1:4189/?mode=training&party=solo&seed=341');
  await page.waitForFunction(()=>window.cityGame?.battle);
  for(const build of ['枪械单人','近战突进','远程交叉火力','双人部署','站桩对照']){
    const info=await page.evaluate(async build=>{
      const {world:w,battle:b,player:p,renderer:r,survey}=cityGame;
      const {applyModifiers}=await import('/game/expedition/modifiers.js');
      const {starter}=await import('/game/combat/catalog.js');
      const {variantDef,placeNearby}=await import('/game/enemies/variants.js');
      const point=w.anchors.find(a=>a.p.key==='lab')||w.spawn;
      b.chart=false;p.x=point.x;p.y=point.y;b.reset({...starter,weapon:build==='近战突进'?'sword':['双人部署','远程交叉火力'].includes(build)?'reflector':'pistol'});
      b.sim.spawner.zones.forEach(z=>z.quota=0);
      for(const e of b.sim.enemies)b.core.actors.delete(e);
      b.sim.enemies=[];
      const team=build==='近战突进'?['lia']:build==='双人部署'?['lia','novi']:build==='远程交叉火力'?['novi']:[];
      if(!b.party.setRoster(team))throw Error('阵容无法布置');
      b.squadPanel.root.hidden=!team.length;b.squadPanel.rebuild();
      const mods=build==='近战突进'?['spear_tip','dash_charge']:build==='双人部署'?['novi_focus','lia_lance','squad_relay']:build==='远程交叉火力'?['novi_spread','speed_loader']:['speed_loader','dense_guard'];
      applyModifiers(b,mods);
      const def=variantDef(b.sim.catalog,'securityBoss');
      const place=placeNearby(b.sim,p,def,[115,96,80,61]);if(!place)throw Error('找不到首领站位');
      const boss=b.sim.addVariant('securityBoss',place);
      r.follow(p,0,true);
      window.encounter={b,p,r,boss,team,mods,build,clock:b.core.time,phases:[],orders:0,uses:{},minimum:p.hp,captured:false,damage:0,absorbed:0,allies:{},interrupts:0,summons:0};
      if(!window.watchBossEvents){
        window.watchBossEvents=true;
        w.addEventListener('combat:hit',({detail:d})=>{const f=window.encounter;
          if(d.target===f.boss){f.damage+=d.loss;if(d.effectiveInterrupt)f.interrupts++;if(d.source?.id!==f.p.id)f.allies[d.source?.id]=(f.allies[d.source?.id]||0)+d.loss;}
          if(d.target===f.p)f.absorbed+=d.absorbed;
        });
        w.addEventListener('combat:release',({detail:d})=>{const uses=encounter.uses;uses[d.id]=(uses[d.id]||0)+1;});
      }
      if(team.length){
        const member=b.party.members[0];if(b.party.order(member,'focus',{target:boss}))encounter.orders++;
        if(build==='远程交叉火力'){
          const flank=placeNearby(b.sim,p,{targetRadius:5,padding:0},[53,42],5);
          if(flank&&b.party.order(member,'guard',{point:flank}))encounter.orders++;
        }
      }
      b.chart=true;r.draw(p,b.core.time*1000,survey,b);
      return {build,team,mods,start:{x:p.x,y:p.y,boss:place}};
    },build);
    let screenshot=false,result;
    for(let i=0;i<260;i++){
      result=await page.evaluate(()=>{
        const f=encounter,{b,p,boss,r}=f;b.chart=false;
        for(let i=0;i<24&&p.hp>0&&boss.hp>0;i++){
          const dx=boss.x-p.x,dy=boss.y-p.y,d=Math.hypot(dx,dy)||1,u={x:dx/d,y:dy/d};
          const phase=boss.challenge.phase;if(phase&&!f.phases.includes(phase))f.phases.push(phase);
          let sx=0,sy=0;
          const close=f.build==='近战突进',gun=!close;
          if(d>(close?40:153)){sx=u.x;sy=u.y;}
          const k=boss.lock,warning=boss.state==='windup'&&k;
          if(f.build!=='站桩对照'&&warning&&boss.age>.64&&phase==='crush'&&Math.hypot(p.x-k.center.x,p.y-k.center.y)<52){
            b.cast('q',p);sx=-u.x;sy=-u.y;
            if(!p.dash)b.cast('dash',{x:p.x+sx*100,y:p.y+sy*100},{x:sx,y:sy});
          }
          if(f.build!=='站桩对照'&&warning&&boss.age>.65&&phase==='rail'){
            sx=-u.y;sy=u.x;b.cast('q',p);
          }
          if(close&&d>69&&d<128&&!warning)b.cast('dash',boss,u);
          if(gun&&p.pools.ammo<1)b.cast('special',p);
          else if(close&&d<99)b.cast('special',boss);
          if(d<81&&warning)b.cast('e',p);
          b.cast('primary',boss);
          b.tick(1/60,sx,sy,false);f.minimum=Math.min(f.minimum,p.hp);
        }
        b.chart=true;r.draw(p,b.core.time*1000,cityGame.survey,b);
        return {time:+(b.core.time-f.clock).toFixed(2),heroHP:p.hp,bossHP:boss.hp,bossMax:boss.def.hp,phases:f.phases,damage:f.damage,absorbed:f.absorbed,
          allies:f.allies,minHP:f.minimum,orders:f.orders,uses:f.uses,interrupts:f.interrupts,drones:boss.challenge.summoned,state:boss.state};
      });
      if(build!=='站桩对照'&&!screenshot&&result.time>(build==='枪械单人'?7.5:2)&&result.bossHP>0){
        const name=build==='双人部署'?'中央安保机_联合部署':build+'_首领遭遇';
        await page.screenshot({path:directory+name+'.png'});screenshot=true;
      }
      if(result.bossHP<=0||result.heroHP<=0)break;
    }
    report.scenarios.push({...info,...result});console.log(JSON.stringify(report.scenarios.at(-1)));
  }
  assert.equal(report.errors.length,0);
  for(const s of report.scenarios)for(const id of s.team)assert(s.allies[id]>0,s.build+' · '+id+'需要造成实际伤害');
  assert(report.scenarios.slice(0,4).every(s=>s.bossHP===0&&s.heroHP>0),'四种阵容需正常击破首领');
  assert(report.scenarios.at(-1).heroHP<report.scenarios[0].heroHP,'回避预警应当改善生存');
}finally{
  await writeFile(directory+'首领与构筑实机.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();
}
