import {imageAsset} from "../world.js";
import {animation} from "./simulation.js";
import {gunPose,shotHeight} from "./turret.js";
import {specialTell,hazardArt,variantArt} from './security-art.js';
import {inside} from "./geometry.js";
const root=new URL("../../art/enemies/",import.meta.url);
async function data(url) {
  const r=await fetch(url);if(!r.ok) throw Error("资源读取失败 · "+url);
  return r.json();
}
export async function loadArt() {
  const [catalog,atlas]=await Promise.all([data(new URL("catalog.json",import.meta.url)),data(new URL("atlas.json",root))]);
  const cache=new Map(),sheets={},bodies={},turrets={};
  const load=p=>imageAsset(new URL(p,root).href,cache);
  await Promise.all(Object.keys(catalog.types).map(async type=>{
    sheets[type]=await load(type+"/sheet.png");
    if(atlas.actors[type].turret)
      [bodies[type],turrets[type]]=await Promise.all([load(type+"/body.png"),load(type+"/turret.png")]);
  }));
  const fx=await load("effects.png");
  return {catalog,atlas,sheets,bodies,turrets,fx};
}
export function sprite(ctx,art,type,dir,clip,progress,x,y,scale=1,sheet=art.sheets[type]) {
  const {cell:[w,h],anchor:[ax,ay]}=art.atlas.actors[type];
  const c=art.atlas.clips[clip],frame=Math.max(0,Math.min(c.count-1,Math.floor(progress*c.count)));
  ctx.drawImage(sheet,(c.column+frame)*w,art.atlas.directions.indexOf(dir)*h,w,h,Math.round(x-ax*scale),Math.round(y-ay*scale),w*scale,h*scale);
}
function effect(ctx,art,name,age,x,y,angle,size=64) {
  const clip=art.atlas.effects[name],frame=Math.floor(age*1000/clip.frameMs)%clip.count;
  ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.rotate(angle);
  ctx.drawImage(art.fx,64*frame,64*clip.row,64,64,-size/2,-size/2,size,size);ctx.restore();
}
function telegraph(ctx,e) {
  if(e.state!=="windup" || !e.lock) return;
  const p=e.age*1000/e.def.timing.windup;
  ctx.save();ctx.lineWidth=1.5;ctx.strokeStyle=e.def.color;
  if(e.lock.center) {
    const {x,y}=e.lock.center,r=e.def.blastRadius;
    ctx.fillStyle="#e492482d";ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
  } else {
    const flying=!!e.lock.start, start=e.lock.start||e,end=e.lock.end,height=flying?shotHeight:0;
    ctx.beginPath();ctx.setLineDash(flying?[4,3]:[]);ctx.moveTo(start.x,start.y-height);ctx.lineTo(end.x,end.y-height);ctx.stroke();
    if(!flying) {
      const nx=-e.lock.u.y*(e.radius+3),ny=e.lock.u.x*(e.radius+3);
      ctx.fillStyle="#ed776d36";ctx.beginPath();ctx.moveTo(e.x+nx,e.y+ny);ctx.lineTo(end.x+nx,end.y+ny);
      ctx.lineTo(end.x-nx,end.y-ny);ctx.lineTo(e.x-nx,e.y-ny);ctx.fill();
    }
    ctx.setLineDash([]);ctx.strokeRect(end.x-2,end.y-height-2,4,4);
  }
  ctx.restore();
}
export function battlefieldArt(sim,art) {
  return {collect(ctx,sortable,view) {
    for(const h of sim.hazards)if(inside(view,h,h.radius))hazardArt(ctx,h);
    for(const e of sim.enemies) {
      if(!inside(view,e,90)) continue;
      if(!e.variant||!specialTell(ctx,e,sim))telegraph(ctx,e);
      ctx.fillStyle="#101a2b66";ctx.beginPath();ctx.ellipse(Math.round(e.x)+2,Math.round(e.y)+1,e.radius*1.35,Math.max(3,e.radius*.43),0,0,2*Math.PI);ctx.fill();
      sortable.push({sortY:e.y,id:e.id+.1,draw(c){
        const lift=e.effects?.airborne;
        c.save();if(lift)c.translate(0,-Math.round(18*Math.sin(Math.PI*Math.min(1,lift.remaining/.8))));
        const {clip,progress,facing}=animation(e);
        const dir=facing||e.facing, model=art.atlas.actors[e.type];
        const custom=variantArt(c,art,e,clip,progress,dir,sprite);
        if(!custom && model.turret && e.target && !["death","hit"].includes(clip)) {
          const gun=gunPose(art.atlas,e,dir,clip,progress,e.target,e.lock?.row??null);
          const {cell,anchor}=model.turret;
          c.drawImage(art.turrets[e.type],gun.recoil*cell,gun.row*cell,cell,cell,
                      Math.round(gun.x-anchor[0]),Math.round(gun.y-anchor[1]),cell,cell);
          sprite(c,art,e.type,dir,clip,progress,e.x,e.y,1,art.bodies[e.type]);
        } else if(!custom)sprite(c,art,e.type,dir,clip,progress,e.x,e.y);
        if(e.hp>0 && e.hp<e.def.hp) {
          const x=Math.round(e.x)-10,y=Math.round(e.y)-(e.variant==='securityBoss'?75:(art.atlas.actors[e.type].labelHeight??40));
          c.fillStyle="#111d27";c.fillRect(x-1,y-1,22,4);c.fillStyle=e.def.color;c.fillRect(x,y,Math.ceil(20*e.hp/e.def.hp),2);
        }
        c.restore();
      }});
    }
    for(const b of sim.shots) sortable.push({sortY:b.y,id:1e7,draw:c=>effect(c,art,"bolt",b.age,b.x,b.y-shotHeight,b.angle)});
    for(const f of sim.effects) {
      const draw=c=>effect(c,art,f.name,f.age,f.x,f.y-f.height,f.angle,f.radius?Math.round(f.radius*64/28):64);
      if(f.name==="slam"||f.name==="pulse") draw(ctx);
      else sortable.push({sortY:f.y+1,id:1e7,draw});
    }
  }};
}
