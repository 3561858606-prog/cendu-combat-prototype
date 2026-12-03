import {World} from "../world.js";
import {Renderer} from "../render.js";
import {loadArt,sprite,battlefieldArt} from "./art.js";
import {EnemySystem} from "./simulation.js";
import {distance,direction} from "./geometry.js";

const $=id=>document.getElementById(id);
const clips={idle:"待机",move:"移动",turn:"转向",windup:"攻击前摇",attack:"攻击",recover:"收招",hit:"受击",death:"死亡"};
class FieldRenderer extends Renderer {
  focusY=.5;
  resize() {
    const box=$("stage").getBoundingClientRect();
    if(box.width<1) return;
    const density=devicePixelRatio||1;
    const zoom=Math.max(1,Math.ceil(box.width*density/510),Math.ceil(box.height*density/330))/density;
    this.canvas.width=Math.ceil(box.width/zoom);this.canvas.height=Math.ceil(box.height/zoom);
    this.canvas.style.width=this.canvas.width*zoom+"px";this.canvas.style.height=this.canvas.height*zoom+"px";
    this.ctx.imageSmoothingEnabled=false;
  }
  view(){return {...this.camera,w:this.canvas.width,h:this.canvas.height};}
}
async function boot() {
  const art=await loadArt(),keys=new Set();
  let scene=null,epoch=0,selected="hound",gallery=false,playing=false,anim=true,elapsed=0,wasPlaying=false;
  let last=0,acc=0,noticeEnd=0,previewTime=0,metricsAt=0,previewFrame=-1;
  function notice(s) {$("fieldNote").textContent=s;noticeEnd=performance.now()+1800;}
  function play(value) {
    playing=value && !!scene && scene.player.hp>0 && !gallery;
    $("play").textContent=scene?.player.hp===0?"重新演练":playing?"暂停演练":scene?.sim.time>0?"继续演练":"开始演练";
    $("sessionState").textContent=scene?.player.hp===0?"演练结束":playing?"演练中":"已暂停";
    keys.clear();acc=0;
    if(playing) $("field").focus({preventScroll:true});
  }
  function stats() {
    if(!scene) return;
    const {player,sim,world}=scene;
    $("hp").textContent=player.hp+" / 100";$("hpFill").style.width=player.hp+"%";
    $("district").textContent=world.districtAt(player.x,player.y)?.name || world.meta.title;
    $("stats").textContent="活动 "+sim.enemies.filter(e=>!e.sleep&&e.hp).length+"  /  击破 "+scene.kills;
  }
  function drawScene() {
    if(!scene) return;
    const {renderer,player,sim,survey,paint}=scene;
    renderer.draw(player,sim.time*1000,survey,paint);
  }
  async function reset() {
    const token=++epoch,id=$("map").value;
    play(false);scene=null;$("sessionState").textContent="读取地图…";$("play").disabled=true;
    const world=await World.load("./maps/"+id+".tmj");
    if(token!==epoch) return;
    const renderer=new FieldRenderer($("field"),world);
    // The battle harness uses a transparent survey layer and never touches exploration saves.
    const survey={veil:document.createElement("canvas"),opened:new Set()};survey.veil.width=1;survey.veil.height=1;
    const sim=new EnemySystem(world,art.catalog,art.atlas,{onEvent:(event,detail)=>{
      if(event==="drop") {scene.kills++;notice(art.catalog.types[detail.type].name+"已停机");}
    }});
    const player={id:"cendu",faction:"party",radius:7,hp:100,x:world.spawn.x,y:world.spawn.y,facing:"right",walking:false,stride:0,
      hurt(amount) {
        player.hp=Math.max(0,player.hp-amount);stats();
        if(!player.hp) {play(false);notice("岑渡已倒下 · 可重新演练");}
        else notice("岑渡受击  −"+amount);
      }};
    sim.register(player);
    for(const def of Object.values(art.catalog.types)) world.navigation(def.padding);
    for(const p of world.points("EnemyStart")) {
      const e=sim.spawner.placeInitial(p);
      e.facing=direction(player.x-p.x,player.y-p.y);
    }
    scene={id,world,sim,renderer,player,survey,paint:battlefieldArt(sim,art),pulseAt:0,kills:0};
    renderer.follow(player,0,true);sim.tick(1/60,renderer.view());stats();drawScene();
    $("play").disabled=false;$("fieldNote").textContent="";play(false);$("play").textContent="开始演练";
  }
  function pulse() {
    if(!playing || !scene || scene.sim.time<scene.pulseAt) return;
    const {sim,player:p}=scene;scene.pulseAt=sim.time+.55;
    sim.effect("pulse",p,0,0,62);
    for(const e of sim.enemies) if(e.hp && distance(p,e)<=62 && sim.visible(p,e)) sim.hit(e,23,p);
  }
  function tick(dt) {
    const {player:p,sim,renderer}=scene;
    const dx=Number(keys.has("KeyD")||keys.has("ArrowRight"))-Number(keys.has("KeyA")||keys.has("ArrowLeft"));
    const dy=Number(keys.has("KeyS")||keys.has("ArrowDown"))-Number(keys.has("KeyW")||keys.has("ArrowUp"));
    const speed=keys.has("ShiftLeft")||keys.has("ShiftRight")?185:116,length=Math.hypot(dx,dy);
    p.walking=false;
    if(length) {
      const x=p.x,y=p.y,delta=dt*speed/length;
      p.facing=direction(dx,dy);
      sim.moveBody(p,dx*delta,0,0,p.radius);sim.moveBody(p,0,dy*delta,0,p.radius);
      const stride=Math.hypot(p.x-x,p.y-y);p.walking=stride>.01;p.stride+=stride;
    }
    renderer.follow(p,dt);sim.tick(dt,renderer.view(),[p]);
  }
  function select(type) {
    selected=type;elapsed=0;previewFrame=-1;
    const def=art.catalog.types[type];
    $("name").textContent=def.callSign;$("serial").textContent=def.serial+" / "+def.name;$("counter").textContent=def.counter||"";
    $("specs").replaceChildren();
    for(const [label,val] of [["生命",def.hp],["追击速度",def.speed+" px/s"],["攻击前摇",def.timing.windup+" ms"],["命中伤害",def.damage]]) {
      const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=val;$("specs").append(dt,dd);
    }
    for(const b of $("roster").children)b.setAttribute("aria-pressed",String(b.dataset.type===type));
  }
  function changeTab(show) {
    if(show===gallery) return;
    if(show) {wasPlaying=playing;play(false);}
    gallery=show;$("gallery").hidden=!show;$("battle").hidden=show;
    $("galleryTab").setAttribute("aria-pressed",String(show));$("battleTab").setAttribute("aria-pressed",String(!show));
    $("map").disabled=show;$("reset").disabled=show;
    if(!show && scene) {scene.renderer.resize();scene.renderer.follow(scene.player,0,true);drawScene();play(wasPlaying);}
    previewFrame=-1;
  }
  for(const [id,def] of Object.entries(art.catalog.types)) {
    const button=document.createElement("button");button.dataset.type=id;button.style.setProperty("--unit",def.color);
    const canvas=document.createElement("canvas");canvas.width=54;canvas.height=40;
    const ctx=canvas.getContext("2d");ctx.imageSmoothingEnabled=false;
    sprite(ctx,art,id,"right","idle",0,27,36,id==="heavy"?.65:.88);
    const small=document.createElement("small");small.textContent=def.serial;
    button.append(canvas,document.createTextNode(def.name),small);button.onclick=()=>select(id);$("roster").append(button);
  }
  for(const [id,label] of Object.entries(clips)) $("clip").add(new Option(label,id));
  $("clip").onchange=$("face").onchange=()=>{elapsed=0;previewFrame=-1;};
  function animate(value){anim=value;$("animPlay").textContent=anim?"暂停动画":"播放动画";}
  $("animPlay").onclick=()=>animate(!anim);
  function seek(frame) {
    animate(false);elapsed=(frame+.03)*art.catalog.types[selected].timing[$("clip").value]/art.atlas.clips[$("clip").value].count;previewFrame=-1;
  }
  $("scrub").oninput=()=>seek(Number($("scrub").value));
  $("next").onclick=()=>seek((Number($("scrub").value)+1)%art.atlas.clips[$("clip").value].count);
  $("openGallery").onclick=$("galleryTab").onclick=()=>changeTab(true);$("battleTab").onclick=()=>changeTab(false);
  $("play").onclick=()=>scene?.player.hp===0?reset().then(()=>play(true)).catch(fail):play(!playing);
  $("map").onchange=$("reset").onclick=()=>reset().catch(fail);
  $("pulse").onclick=pulse;
  for(const b of document.querySelectorAll("[data-key]")) {
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);};
    b.onlostpointercapture=()=>keys.delete(b.dataset.key);
  }
  addEventListener("keydown",e=>{
    if(gallery||!scene||e.metaKey||e.altKey||e.ctrlKey||e.target.tagName==="SELECT"||e.target.tagName==="INPUT")return;
    if(e.code==="KeyP" && !e.repeat){play(!playing);return;}
    if(e.code==="Space" && playing && (e.target.tagName!=="BUTTON" || e.target===$("pulse"))) {e.preventDefault();if(!e.repeat)pulse();return;}
    if(/^(Key[WASD]|Arrow|Shift)/.test(e.code) && playing) {e.preventDefault();keys.add(e.code);}
  });
  addEventListener("keyup",e=>keys.delete(e.code));
  addEventListener("blur",()=>{keys.clear();if(playing) play(false);});
  const resize=new ResizeObserver(()=>{if(scene && !gallery){scene.renderer.resize();scene.renderer.follow(scene.player,0,true);drawScene();}});
  resize.observe($("stage"));
  function preview(dt) {
    const def=art.catalog.types[selected],port=$("portrait"),pctx=port.getContext("2d");
    previewTime+=dt;pctx.clearRect(0,0,port.width,port.height);pctx.imageSmoothingEnabled=false;
    sprite(pctx,art,selected,"right","idle",(previewTime%def.timing.idle)/def.timing.idle,port.width/2,port.height-10,selected==="heavy"?1.8:2.4);
    if(!gallery) return;
    const clip=$("clip").value,dir=$("face").value,duration=def.timing[clip],count=art.atlas.clips[clip].count;
    if(anim)elapsed=(elapsed+dt)%duration;
    const frame=Math.min(count-1,Math.floor(elapsed/duration*count));
    if(frame===previewFrame) return;
    previewFrame=frame;
    const c=$("specimen"),ctx=c.getContext("2d");ctx.clearRect(0,0,c.width,c.height);ctx.imageSmoothingEnabled=false;
    ctx.fillStyle="#14201d88";ctx.beginPath();ctx.ellipse(210,183,def.targetRadius*4.3,9,0,0,Math.PI*2);ctx.fill();
    sprite(ctx,art,selected,dir,clip,frame/count,210,183,3);
    $("scrub").max=count-1;$("scrub").value=frame;$("clipInfo").textContent=(frame+1)+" / "+count+" 帧  ·  "+duration+" ms";
  }
  function frame(now) {
    const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
    if(playing && scene){acc+=dt;while(acc>=1/60 && playing){tick(1/60);acc-=1/60;}drawScene();}
    if(now>metricsAt){stats();metricsAt=now+100;}
    if(now>noticeEnd && $("fieldNote").textContent)$("fieldNote").textContent="";
    preview(dt*1000);requestAnimationFrame(frame);
  }
  select(selected);await reset();
  window.enemyLab={get scene(){return scene;},art,play,pulse,reset,get playing(){return playing;}};
  requestAnimationFrame(frame);
}
function fail(error){$("error").hidden=false;$("error").textContent="演练场载入失败 · "+error.message;console.error(error);}
boot().catch(fail);
