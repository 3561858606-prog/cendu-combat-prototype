// Use the real Tiled map in Chrome. This benchmark isolates objective travel from combat, looting and menus.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const url=process.env.MAP_URL||'http://127.0.0.1:4189/';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage();await page.goto(new URL('?mode=training',url).href);
  await page.waitForFunction(()=>window.cityGame?.battle);
  const data=await page.evaluate(async()=>{
    const {beginOperation,operationMarks,interactOperation,tickOperation}=await import('/game/expedition/operations.js');
    const {createRoute}=await import('/game/expedition/routes.js');
    const {battle:b,world:w}=cityGame;
    const samples=[];
    for(const seed of [170,250,429])for(const mode of ['mapped','breach']){
      const route=createRoute(seed,w.anchors,w.points('Loot'),p=>b.sim.gridPoint(p,0));const phases=[];
      for(const t of route.tasks)for(t.stage=0;t.stage<2;t.stage++){
        const p={...t.stops[t.stage],hp:100},sim={enemies:[],gridPoint:q=>b.sim.gridPoint(q,0)};
        const ctx={battle:{world:w,core:b.core,sim,p},spawn:()=>[]};
        if(!beginOperation(t,seed,ctx,mode))throw Error('初始线路不可达');
        const op=t.operation;
        for(let i=1;i<op.path.length;i++){
          const a=op.path[i-1],c=op.path[i];if(!w.canSweep(a.x,a.y,c.x,c.y,0))throw Error('线路穿过实墙');
        }
        const dt=.125,dist=(a,z)=>Math.hypot(a.x-z.x,a.y-z.y);
        let elapsed=0,travel=0,targetId,lastPathTime=-99,follow=[];
        while(!op.ready&&elapsed<700){
          elapsed+=dt;
          const aim=operationMarks(t)[0];if(!aim)throw Error('缺少行动标记');
          if(dist(p,aim)<26)interactOperation(t,aim.id,ctx);
          else{
            if(aim.id!==targetId||elapsed-lastPathTime>1.8){
              const start=sim.gridPoint(p),end=sim.gridPoint(aim);
              follow=w.findPath(start.x,start.y,end.x,end.y,0);targetId=aim.id;lastPathTime=elapsed;
            }
            let budget=130*dt;
            while(follow.length&&budget>0){
              const dst=follow[0],gap=dist(dst,p),step=Math.min(budget,gap);
              if(gap){p.x+=(dst.x-p.x)*step/gap;p.y+=(dst.y-p.y)*step/gap;}
              travel+=step;budget-=step;if(step>=gap)follow.shift();
            }
          }
          tickOperation(t,dt,ctx);
        }
        if(!op.ready)throw Error('行动未在上限内完成 '+JSON.stringify([seed,mode,t.type,t.stage,op.travel,op.length,p,operationMarks(t)[0]]));
        phases.push({mission:t.type,stage:t.stage,devicePixels:Math.round(op.length),playerPixels:Math.round(travel),seconds:Math.round(elapsed)});
      }
      samples.push({seed,mode,phases,minutes:Math.round(phases.reduce((s,p)=>s+p.seconds,0)/6)/10});
    }
    return samples;
  });
  for(const seed of [170,250,429]){
    const [mapped,breach]=data.filter(s=>s.seed===seed);assert(mapped.minutes>breach.minutes);
  }
  const report={browser:browser.version(),method:'实际城区栅格寻路，独立行动推进、角色以 130 像素/秒移动、主动提前接驳并使用加速器。统计四段主任务本身，不含巡逻战斗、段间转移、支线、营地和首领。',samples:data};
  await writeFile(new URL('../../验收/远征/主目标路线测时.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  console.log(data.map(s=>[s.seed,s.mode,s.minutes]));
}finally{await browser.close();}
