import {World,clamp} from "./world.js";
import {Renderer} from "./render.js";
import {Exploration} from "./chart.js";

const $=name=>document.getElementById(name);
const query=new URLSearchParams(location.search);
const mapId=query.get("map")||"city";
const keys=new Set();
const motion={x:0,y:0};

async function start() {
  if (!/^[a-z0-9_-]+$/i.test(mapId)) throw new Error("地图文件名无效");
  const world=await World.load("./maps/"+mapId+".tmj");
  const renderer=new Renderer($("scene"),world);
  const survey=new Exploration(world,mapId);
  const p={x:world.spawn.x,y:world.spawn.y,facing:"front",walking:false,stride:0};
  const initial=survey.checkpoint;
  if (initial) {p.x=initial.p.useX;p.y=initial.p.useY;}
  let current,near,chartOpen=false,saveAt=0,hudAt=-1,last=0,flashTimer,active=new Set();
  const title=world.meta.title || "测试地图";
  $("mapTitle").textContent=title;$("chartTitle").textContent=title;
  renderer.follow(p,0,true);
  function flash(text) {
    $("message").textContent=text;$("message").classList.add("show");
    clearTimeout(flashTimer);flashTimer=setTimeout(()=>$("message").classList.remove("show"),2100);
  }
  function respawn() {
    const cp=survey.checkpoint;
    const x=cp?.p.useX??world.spawn.x,y=cp?.p.useY??world.spawn.y;
    p.x=x;p.y=y;p.walking=false;p.facing="front";keys.clear();
    renderer.follow(p,0,true);survey.discover(x,y);world.emit("respawn",{x,y});flash("已返回"+(cp?.name??"安全基地"));
  }
  function use() {
    if(chartOpen) return;
    const point=world.nearby(p.x,p.y);
    if (!point) return;
    if (point.kind==="Rest") {
      if(!world.canStand(point.p.useX,point.p.useY)) {flash("复活点被障碍物占用");return;}
      survey.checkpoint=point;survey.dirty=true;flash("休息完成 · 已记录复活点");
    } else if(point.kind==="Loot") {
      if (survey.opened.has(point.p.key)) {flash("装备箱已检查");return;}
      survey.opened.add(point.p.key);survey.dirty=true;flash("已检查装备箱 · "+point.name);
      world.emit("loot",{point,table:point.p.table});
    } else {
      flash(({"station-guide":"北行至燕灯剧场 · 向东可达中央广场","market-exchange":"交换台已连接 · 黑市装备测试点",
              "lab-terminal":"七号试验场 · 场地信号正常"})[point.p.key] || point.name);
    }
    world.emit("interact",{point});survey.save();hudAt=-1;
  }
  function refreshLoot(key) {
    const point=world.points("Loot").find(f=>f.p.key===key);
    if(!point || !survey.opened.delete(key)) return false;
    survey.dirty=true;survey.save();hudAt=-1;
    world.emit("lootrefresh",{point,table:point.p.table});
    return true;
  }
  function drawChart() {
    survey.draw($("large"),p,true);
    $("known").replaceChildren(...world.regions.filter(r=>survey.known.has(r.p.key)).map(r=>{
      const li=document.createElement("li");li.textContent=r.name;li.style.setProperty("--zone",r.p.color);return li;
    }));
    $("chartProgress").textContent="已测绘 "+survey.percent()+"%";
  }
  function toggleChart() {
    chartOpen=!chartOpen;$("chart").hidden=!chartOpen;keys.clear();motion.x=motion.y=0;
    if(chartOpen) {p.walking=false;drawChart();$("closeChart").focus();}
    else $("scene").focus({preventScroll:true});
  }
  function updateHud() {
    const region=world.districtAt(p.x,p.y);
    if (region!==current) {
      current=region;$("district").textContent=region?.name??"城区边缘";
      $("location").style.setProperty("--district",region?.p.color??"#90bdab");
      world.emit("district",{region});
    }
    const ox=world.meta.originTileX||0,oy=world.meta.originTileY||0;
    $("coordinates").textContent="X "+String(Math.floor(p.x/16)+ox).padStart(3,"0")+"   Y "+String(Math.floor(p.y/16)+oy).padStart(3,"0");
    $("percent").textContent=survey.percent()+"%";survey.draw($("mini"),p);
    near=world.nearby(p.x,p.y);$("interact").hidden=!near||chartOpen;
    if(near) {
      const label=near.kind==="Rest"?"休息":near.kind==="Loot"?(survey.opened.has(near.p.key)?"查看空箱":"检查装备箱"):"访问终端";
      const k=document.createElement("kbd");k.textContent="E";$("interact").replaceChildren(k,document.createTextNode(label));
    }
  }
  function triggers() {
    const next=new Set();
    for(const point of world.features) {
      if (!["Encounter","Boss","Event"].includes(point.kind) || !world.contains(point,p.x,p.y)) continue;
      next.add(point);
      if (!active.has(point)) world.emit("enter",{point,table:point.p.table,event:point.p.event});
    }
    for(const point of active) if(!next.has(point)) world.emit("leave",{point});
    active=next;
  }
  function tick(time) {
    const dt=last?Math.min((time-last)/1000,.075):0;last=time;
    let dx=motion.x+Number(keys.has("KeyD")||keys.has("ArrowRight"))-Number(keys.has("KeyA")||keys.has("ArrowLeft"));
    let dy=motion.y+Number(keys.has("KeyS")||keys.has("ArrowDown"))-Number(keys.has("KeyW")||keys.has("ArrowUp"));
    if (chartOpen) dx=dy=0;
    const length=Math.hypot(dx,dy),speed=keys.has("ShiftLeft")||keys.has("ShiftRight")?200:116;
    p.walking=false;
    if (length) {
      const scale=speed*dt/Math.max(1,length);
      p.facing=Math.abs(dx)>Math.abs(dy)?(dx>0?"right":"left"):(dy>0?"front":"back");
      const x=p.x,y=p.y;world.move(p,dx*scale,dy*scale);
      const distance=Math.hypot(p.x-x,p.y-y);
      p.walking=distance>.01;p.stride+=distance;
    }
    survey.discover(p.x,p.y);triggers();renderer.follow(p,dt);
    renderer.draw(p,time,survey);
    if(hudAt<0||time-hudAt>=95) {hudAt=time;updateHud();}
    if(time-saveAt>1800) {survey.save();saveAt=time;}
    requestAnimationFrame(tick);
  }
  $("miniFog").checked = survey.miniFog;
  $("miniFog").onchange = event => {
    survey.miniFog = event.target.checked;
    try { localStorage.setItem("cendu.miniFog", survey.miniFog ? "on" : "off"); } catch {}
    survey.draw($("mini"), p);
  };
  $("miniButton").onclick=toggleChart;$("closeChart").onclick=toggleChart;$("interact").onclick=use;
  addEventListener("keydown",e=>{
    if (e.metaKey||e.ctrlKey||e.altKey) return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (e.repeat && ["KeyE","KeyM","KeyR","Escape"].includes(e.code)) return;
    if(e.code==="KeyM" || (e.code==="Escape" && chartOpen)) {toggleChart();return;}
    if(chartOpen) return;
    if(e.code==="KeyE") use();
    if(e.code==="KeyR") respawn();
    keys.add(e.code);
  });
  addEventListener("keyup",e=>keys.delete(e.code));
  const stick=$("stick"),knob=stick.firstElementChild;
  function stickMove(e) {
    const b=stick.getBoundingClientRect(),dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
    const length=Math.max(27,Math.hypot(dx,dy));
    motion.x=clamp(dx/length,-1,1);motion.y=clamp(dy/length,-1,1);
    knob.style.transform="translate("+motion.x*25+"px,"+motion.y*25+"px)";
  }
  function reset() {keys.clear();motion.x=motion.y=0;knob.style.transform="";last=0;}
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);stickMove(e);};
  stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId)) stickMove(e);};
  stick.onlostpointercapture=reset;
  addEventListener("blur",reset);
  addEventListener("resize",()=>{renderer.resize();renderer.follow(p,0,true);});
  addEventListener("pagehide",()=>survey.save());
  document.addEventListener("visibilitychange",()=>{if(document.hidden){reset();survey.save();}});
  // The prototype exposes the same live APIs used by gameplay and acceptance.
  window.cityGame={world,player:p,renderer,survey,respawn,interact:use,refreshLoot};
  survey.discover(p.x,p.y);updateHud();$("loading").hidden=true;
  $("scene").focus({preventScroll:true});requestAnimationFrame(tick);
}
start().catch(e=>{$("loading").textContent="地图载入失败 · "+e.message;console.error(e);});
