// Run with a local Chrome and Playwright. The shipping game has no npm dependencies.
import {createRequire} from "node:module";
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || "playwright");
const stage=process.argv[2] || "sample";
if (!["sample","city"].includes(stage)) throw new Error("sample | city");
const dir=process.env.MAP_REPORT_DIR || fileURLToPath(new URL("../验收/",import.meta.url));
const url=(process.env.MAP_URL || "http://127.0.0.1:4189")+"/?mode=explore&map="+stage;
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:process.env.HEADLESS==="1",
  args:["--window-size=1280,820","--disable-backgrounding-occluded-windows"]});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("response",r=>{if(r.status()>=400) errors.push(r.status()+" "+r.url());});
  const begin=performance.now();
  await page.goto(url);await page.waitForFunction(()=>!!window.cityGame);
  await page.bringToFront();
  const readyMs=Math.round(performance.now()-begin);
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
  const staticChecks=await page.evaluate(()=>{
    const {world:w,player:p,renderer:r}=cityGame, start=w.spawn;
    const anchors=w.anchors.map(a=>({id:a.p.key,zone:w.districtAt(a.x,a.y)?.name,
      pathCells:w.findPath(start.x,start.y,a.x,a.y).length}));
    const dataPoints=w.features.map(o=>{
      // Interaction points may stand next to a solid device. Box tests use
      // an accessible point inside the trigger; point tests use their use radius.
      const x=o.x+o.w/2,y=o.y+o.h/2;
      const candidates=[];
      for (let dy=-2;dy<=2;dy++) for (let dx=-2;dx<=2;dx++) {
        const tx=Math.floor(x/16)*16+8+dx*16, ty=Math.floor(y/16)*16+8+dy*16;
        if(!w.canStand(tx,ty)) continue;
        if(o.w && !(w.contains(o,tx,ty))) continue;
        if(!o.w && Math.hypot(tx-x,ty-y)>(o.p.radius||32)) continue;
        candidates.push([tx,ty]);
      }
      return {key:o.p.key,type:o.kind,reachable:candidates.some(([tx,ty])=>w.findPath(start.x,start.y,tx,ty).length>0)};
    });
    const map=w.map,grid=w.navigation();
    const baseRoute=w.findPath(start.x,start.y,start.x,start.y);
    const doubles=w.sprites.filter(o=>o.p.kind==="building" && o.p.key==="station");
    const building=doubles[0],foot=building.tile.boxes[0];
    const footX=building.x+foot.x+foot.width/2,footY=building.y+foot.y+foot.height/2;
    const blockedBuilding=!w.canStand(footX,footY);
    const old={x:p.x,y:p.y},behind={x:footX,y:building.y+foot.y-6};
    p.x=behind.x;p.y=behind.y;r.follow(p,0,true);r.draw(p,performance.now(),cityGame.survey);
    const backFade=r.stats.faded;
    p.x=footX;p.y=building.sortY+9;r.follow(p,0,true);r.draw(p,performance.now(),cityGame.survey);
    const frontFade=r.stats.faded;
    Object.assign(p,old);r.follow(p,0,true);
    const boundary=[[-1,200],[w.w,200],[200,-1],[200,w.h]].every(([x,y])=>!w.canStand(x,y));
    r.follow({x:0,y:0},0,true);
    const topLeft=r.camera.x===0 && r.camera.y===0;
    r.follow({x:w.w,y:w.h},0,true);
    const cameraBounds=topLeft && r.camera.x===w.w-r.canvas.width && r.camera.y===w.h-r.canvas.height;
    r.follow(p,0,true);
    const bridgeTest=map.width===256 ? {bridge:w.canStand(180.5*16,116.5*16),
      waterBlocked:!w.canStand(180.5*16,123.5*16),railBlocked:!w.canStand(180.5*16,113.5*16)}:null;
    // The player approaches the base wall through the regular collision solver.
    const test={x:footX,y:building.sortY+20};
    w.move(test,0,-100);
    const stopsAtFacade=Math.abs(test.y-(building.sortY+3))<=4.01 && w.canStand(test.x,test.y);
    const time=performance.now();
    const cycles=w.sprites.filter(s=>s.tile.frames).map(s=>[s.p.key,w.tileAtTime(s.tile,0).gid,w.tileAtTime(s.tile,s.tile.frames[0].end+1).gid]);
    return {dims:[map.width,map.height],layers:map.layers.length,images:w.imageCount,anchors,dataPoints,
            sprites:w.sprites.length,passableCells:grid.open.reduce((a,b)=>a+b,0),
            blockedBuilding,stopsAtFacade,boundary,cameraBounds,bridgeTest,backFade,frontFade,baseRoute:baseRoute.length,
            animatedKeys:[...new Set(cycles.filter(c=>c[1]!==c[2]).map(c=>c[0]))],
            logicalViewport:[r.canvas.width,r.canvas.height],userAgent:navigator.userAgent};
  });
  if(staticChecks.anchors.some(a=>!a.pathCells)||staticChecks.dataPoints.some(p=>!p.reachable)||
     !staticChecks.blockedBuilding||!staticChecks.stopsAtFacade||!staticChecks.boundary||!staticChecks.cameraBounds||
     (staticChecks.bridgeTest && Object.values(staticChecks.bridgeTest).includes(false))||
     !(staticChecks.backFade>staticChecks.frontFade)) throw new Error(JSON.stringify(staticChecks));

  const direction=await page.evaluate(()=>({x:cityGame.player.x,y:cityGame.player.y}));
  await page.keyboard.down("ArrowDown");await page.waitForTimeout(280);await page.keyboard.up("ArrowDown");
  const input=await page.evaluate(start=>({moved:cityGame.player.y-start.y,facing:cityGame.player.facing,
                                           cameraY:cityGame.renderer.camera.y}),direction);
  if(input.moved<=10||input.facing!=="front") throw new Error("键盘移动失败");
  await page.keyboard.press("r");
  await page.keyboard.press("m");
  if(!await page.locator("#chart").isVisible()) throw new Error("M 未打开地图");
  await page.keyboard.press("Escape");
  const pathKeys=stage==="sample"?["neon","plaza","market","base"]:["neon","plaza","canal-bridge","industry","lab","alley","market-lower","market","base"];
  // Waypoints come from the live collision grid. The driver holds the same
  // directional keys as the player and samples actual requestAnimationFrame.
  const perf=await page.evaluate(async names=>{
    const {world:w,player:p,renderer:r,survey:s}=cityGame, sequence=[];
    let ax=p.x,ay=p.y,totalCells=0;
    for (const id of names) {
      const a=w.anchors.find(q=>q.p.key===id),path=w.findPath(ax,ay,a.x,a.y);
      if(!path.length) throw new Error("断路 "+id);
      const route=[path[0]];
      for(let i=1;i<path.length-1;i++) {
        const prev=path[i-1],cur=path[i],next=path[i+1];
        if(cur.x-prev.x!==next.x-cur.x || cur.y-prev.y!==next.y-cur.y) route.push(cur);
      }
      route.push(path.at(-1));
      sequence.push(...route.map((q,i)=>({...q,arrive:i===route.length-1?id:null})));
      totalCells+=path.length;ax=a.x;ay=a.y;
    }
    const frameTimes=[],arrived=[],visits=new Set(),held=new Set();
    let prev=0,start=0,cursor=0,lastAdvance=0,dist=0,px=p.x,py=p.y,peakVisible=0,peakChunks=0;
    const initialBuilds=r.stats.builds;
    function key(code,down) {
      if(down===held.has(code)) return;
      if(down) held.add(code);else held.delete(code);
      dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code,bubbles:true}));
    }
    const directions=["KeyA","KeyD","KeyW","KeyS"];
    function choose(code) {for(const dir of directions) key(dir,dir===code);}
    return await new Promise((resolve,reject)=>{
      function step(t) {
        if(!start) {start=t;lastAdvance=t;key("ShiftLeft",true);}
        const delta=prev?t-prev:16.67;if(prev) frameTimes.push(delta);prev=t;
        peakVisible=Math.max(peakVisible,r.stats.visible);peakChunks=Math.max(peakChunks,r.stats.chunks);
        dist+=Math.hypot(p.x-px,p.y-py);px=p.x;py=p.y;
        visits.add(w.districtAt(p.x,p.y)?.p.key);
        const tolerance=Math.max(2.1,Math.min(4.4,delta*.2*.60+.5));
        while(cursor<sequence.length) {
          const q=sequence[cursor],dx=q.x-p.x,dy=q.y-p.y;
          if(Math.abs(dx)<=tolerance && Math.abs(dy)<=tolerance) {
            if(q.arrive) arrived.push(q.arrive);
            cursor++;lastAdvance=t;continue;
          }
          // Resolve small orthogonal offsets before entering the long straight.
          let horizontal=Math.abs(dy)<=tolerance || (Math.abs(dx)>tolerance && Math.abs(dx)<Math.abs(dy));
          if(Math.abs(dx)<=tolerance) horizontal=false;
          choose(horizontal ? (dx>0?"KeyD":"KeyA") : (dy>0?"KeyS":"KeyW"));
          if(t-lastAdvance>19000 || t-start>190000) {
            for(const code of [...held]) key(code,false);
            reject(new Error("行走未抵达 "+JSON.stringify({position:[p.x,p.y],goal:q,cursor})));return;
          }
          requestAnimationFrame(step);return;
        }
        for(const code of [...held]) key(code,false);
        const sorted=[...frameTimes].sort((a,b)=>a-b);
        const quantile=k=>+sorted[Math.max(0,Math.ceil(k*sorted.length)-1)].toFixed(2);
        resolve({seconds:+((t-start)/1000).toFixed(2),frames:sorted.length,avgFPS:+(1000*sorted.length/(t-start)).toFixed(2),
                 p50ms:quantile(.5),p95ms:quantile(.95),p99ms:quantile(.99),worstMs:quantile(1),
                 over25ms:sorted.filter(v=>v>25).length,over33_4ms:sorted.filter(v=>v>33.4).length,
                 pathCells:totalCells,distancePx:Math.round(dist),arrived,visited:[...visits],surveyed:s.percent(),
                 peakVisible,peakChunks,newChunks:r.stats.builds-initialBuilds,
                 waypoints:sequence.map(q=>[q.x/16,q.y/16])});
      }
      requestAnimationFrame(step);
    });
  },pathKeys);
  // Use the true proximity/interaction handlers at named test fixtures.
  async function place(x,y) {
    await page.evaluate(([x,y])=>{
      const {world:w,player:p,renderer:r}=cityGame;
      if(!w.canStand(x,y)) throw new Error("截图或交互位置被阻挡 "+x+","+y);
      Object.assign(p,{x,y,facing:"front",walking:false});r.follow(p,0,true);
    },[x,y]);
    await page.waitForTimeout(160);
  }
  const fixtures=await page.evaluate(()=>cityGame.world.features.map(f=>({key:f.p.key,x:f.x,y:f.y,w:f.w,h:f.h,
                                                                          useX:f.p.useX,useY:f.p.useY})));
  const rest=fixtures.find(f=>f.key==="station-rest"), box=fixtures.find(f=>f.key==="base-cache");
  await place(rest.useX,rest.useY);await page.keyboard.press("e");
  await place(box.x,box.y);await page.keyboard.press("e");await page.keyboard.press("r");
  const interactions=await page.evaluate(()=>{
    const {player:p,survey:s}=cityGame;
    return {checkpoint:s.checkpoint?.p.key,box:s.opened.has("base-cache"),respawn:[p.x,p.y],fog:s.count};
  });
  await page.reload();await page.waitForFunction(()=>!!window.cityGame);
  const persisted=await page.evaluate(()=>{
    const result={box:cityGame.survey.opened.has("base-cache"),fog:cityGame.survey.count,checkpoint:cityGame.survey.checkpoint?.p.key};
    result.refreshed=cityGame.refreshLoot("base-cache") && !cityGame.survey.opened.has("base-cache");
    return result;
  });
  if(!interactions.box||interactions.checkpoint!=="station-rest"||!persisted.box||persisted.fog<interactions.fog||
     !persisted.refreshed || interactions.respawn[0]!==rest.useX || interactions.respawn[1]!==rest.useY || errors.length) throw new Error(JSON.stringify({interactions,persisted,errors}));
  const prefix=stage==="sample"?"样区":"实机";
  const views=await page.evaluate(()=>cityGame.world.anchors.filter(a=>!a.p.key.startsWith("junction")).map(a=>({name:a.name,key:a.p.key,x:a.x,y:a.y})));
  for (const a of views.filter(a=>stage==="city" || a.key==="base")) {
    await place(a.x,a.y);
    await page.screenshot({path:dir+prefix+"_"+a.name+".png"});
  }
  if(stage==="city") for(const [name,x,y] of [["时标中继塔",123,108.8],["温室入口",225,43.8]]) {
    await place(x*16,y*16);
    await page.screenshot({path:dir+"实机_"+name+".png"});
  }
  await page.keyboard.press("m");await page.screenshot({path:dir+prefix+"_探索地图.png"});
  const report={stage,localTime:new Date().toLocaleString("sv-SE",{timeZone:"Asia/Seoul"}),chrome:browser.version(),headless:process.env.HEADLESS==="1",
                readyMs,viewport:[1280,720],staticChecks,input,perf,interactions,persisted,errors};
  await writeFile(dir+stage+"-run.json",JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({stage,readyMs,perf:{...perf,waypoints:perf.waypoints.length},errors},null,2));
} finally { await browser.close(); }
