import {clamp,drawTile} from "./world.js";

export function surface(w,h) {
  const c=document.createElement("canvas");
  c.width=w; c.height=h;
  return c;
}

const CHUNK=256, CACHE_LIMIT=48, GID=0x0fffffff;
export class Renderer {
  constructor(canvas,world,zoom=1) {
    this.zoom=zoom;
    this.canvas=canvas; this.ctx=canvas.getContext("2d",{alpha:false});
    this.world=world; this.cache=new Map(); this.glows=new Map();
    this.camera={x:0,y:0}; this.stats={chunks:0,visible:0,builds:0,faded:0};
    this.resize();
  }
  resize() {
    // Quantize on physical display pixels so Retina screens retain crisp edges.
    const w=innerWidth,h=innerHeight;
    const density = window.devicePixelRatio || 1;
    const fit = Math.max(1 / density, Math.min(4, w * this.zoom / 980, h * this.zoom / 550));
    this.scale = Math.max(Math.ceil(.62 * density), Math.floor(fit * density)) / density;
    this.canvas.width=Math.ceil(w/this.scale); this.canvas.height=Math.ceil(h/this.scale);
    this.canvas.style.width=this.canvas.width*this.scale+"px"; this.canvas.style.height=this.canvas.height*this.scale+"px";
    this.ctx.imageSmoothingEnabled=false;
  }
  follow(player,dt,snap=false) {
    const c=this.canvas, world=this.world;
    const x=clamp(player.x-c.width/2,0,Math.max(0,world.w-c.width));
    const y=clamp(player.y-c.height*.64,0,Math.max(0,world.h-c.height));
    const f=snap?1:1-Math.exp(-11*dt);
    this.camera.x+=(x-this.camera.x)*f; this.camera.y+=(y-this.camera.y)*f;
  }
  chunk(cx,cy) {
    const key=cx+","+cy;
    if (this.cache.has(key)) {
      const found=this.cache.get(key);
      this.cache.delete(key);this.cache.set(key,found);
      return found;
    }
    const canvas=surface(CHUNK,CHUNK),ctx=canvas.getContext("2d"), anim=[];
    ctx.imageSmoothingEnabled=false;
    for (const layer of this.world.floorLayers) {
      const ox=(layer.offsetx||0)+(layer.x||0)*16, oy=(layer.offsety||0)+(layer.y||0)*16;
      const x0=Math.max(0,Math.floor((cx*CHUNK-ox)/16)),y0=Math.max(0,Math.floor((cy*CHUNK-oy)/16));
      const x1=Math.min(layer.width,Math.ceil(((cx+1)*CHUNK-ox)/16)),y1=Math.min(layer.height,Math.ceil(((cy+1)*CHUNK-oy)/16));
      ctx.globalAlpha=layer.opacity??1;
      for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
        const bits=layer.data[y*layer.width+x], tile=this.world.tiles.get(bits&GID);
        if (!tile) continue;
        const xx=x*16+ox-cx*CHUNK, yy=y*16+oy-cy*CHUNK;
        if (tile.frames) anim.push({tile,x:xx,y:yy,flags:(bits&~GID)>>>0,opacity:ctx.globalAlpha});
        else drawTile(ctx,tile,xx,yy,16,16,(bits&~GID)>>>0);
      }
    }
    const chunk={canvas,anim};
    this.cache.set(key,chunk);this.stats.builds++;
    if (this.cache.size>CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value);
    return chunk;
  }
  halo(color,radius) {
    const key=color+radius;
    if (!this.glows.has(key)) {
      const img=surface(radius*2,radius*2),c=img.getContext("2d");
      const g=c.createRadialGradient(radius,radius,1,radius,radius,radius);
      g.addColorStop(0,color+"61");g.addColorStop(.37,color+"2d");g.addColorStop(1,color+"00");
      c.fillStyle=g;c.fillRect(0,0,img.width,img.height);this.glows.set(key,img);
    }
    return this.glows.get(key);
  }
  sprite(o,player,time,opened) {
    const ctx=this.ctx;
    let tile=this.world.tileAtTime(o.tile,time);
    if (o.p.target && opened.has(o.p.target)) tile=this.world.byKey.get(o.p.openKey || "supply_open") || tile;
    let opacity=o.opacity;
    const obscures=o.p.fade && player.x>=o.x-5 && player.x<o.x+o.w+5 &&
        player.y>o.y+4 && player.y-36<o.y+o.h-2 && (o.role==="front" || player.y<o.sortY);
    if (obscures) { opacity*=.48; this.stats.faded++; }
    ctx.globalAlpha=opacity;
    drawTile(ctx,tile,Math.round(o.x),Math.round(o.y),o.w,o.h,o.flags);
    ctx.globalAlpha=1;
  }
  character(p,time) {
    const ctx=this.ctx;
    const x=Math.round(p.x),y=Math.round(p.y);
    ctx.fillStyle="#111b2a88";ctx.beginPath();ctx.ellipse(x+2,y,12,4,0,0,Math.PI*2);ctx.fill();
    const row={front:0,back:1,left:2,right:3}[p.facing];
    const ends=[300,460,660,920,1080,1280];
    const frame=p.walking ? Math.floor(p.stride/6)%6 : ends.findIndex(t=>time%1280<t);
    ctx.drawImage(this.world.actor[p.walking?1:0],frame*32,row*48,32,48,x-16,y-46,32,48);
  }
  draw(player,time,exploration,entities=null) {
    const ctx=this.ctx,c=this.canvas, world=this.world;
    const ox=Math.round(this.camera.x),oy=Math.round(this.camera.y);
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#162331";ctx.fillRect(0,0,c.width,c.height);
    const shake=entities?.view?.shake||0;
    ctx.translate(-ox+Math.round(Math.sin(time*.085)*shake*13),-oy+Math.round(Math.cos(time*.095)*shake*9));
    const x0=Math.floor(ox/CHUNK), y0=Math.floor(oy/CHUNK);
    const x1=Math.min(Math.ceil(world.w/CHUNK),Math.ceil((ox+c.width)/CHUNK)), y1=Math.min(Math.ceil(world.h/CHUNK),Math.ceil((oy+c.height)/CHUNK));
    for (let cy=y0;cy<y1;cy++) for (let cx=x0;cx<x1;cx++) {
      const chunk=this.chunk(cx,cy), x=cx*CHUNK,y=cy*CHUNK;
      ctx.drawImage(chunk.canvas,x,y);
      for (const a of chunk.anim) {
        ctx.globalAlpha=a.opacity;
        drawTile(ctx,world.tileAtTime(a.tile,time),x+a.x,y+a.y,16,16,a.flags);
      }
      ctx.globalAlpha=1;
    }
    const visible=[...world.objects.query(ox-54,oy-54,c.width+108,c.height+108)];
    const foreground=[], sortable=[], lights=[], surfaces=[];
    for (const o of visible) {
      if (o.role==="decals") surfaces.push(o);
      else if (o.role==="front") foreground.push(o);
      else if (o.role==="light") lights.push(o);
      else sortable.push(o);
    }
    // Tiled sorts ground tile objects by their anchor. Sorting the city and
    // entities together allows the player to cross between either layer.
    const depth=(a,b)=>a.sortY-b.sortY||a.id-b.id;
    const shadow=world.byKey.get("cast_shadow");
    if (shadow) for (const o of sortable) {
      if (!o.tile.boxes.length) continue;
      const h=clamp(Math.round(o.h*.18),5,29), bottom=o.y+o.h+Math.round(h*.45);
      surfaces.push({x:o.x+Math.round(o.w*.055),y:bottom-h,w:Math.round(o.w*1.04),h,
                     sortY:bottom,id:o.id,tile:shadow,flags:0,p:shadow.p,opacity:o.opacity,role:"decals"});
    }
    surfaces.sort(depth);foreground.sort(depth);
    this.stats.faded=0;
    for (const o of surfaces) this.sprite(o,player,time,exploration.opened);
    for (const o of lights) this.sprite(o,player,time,exploration.opened);
    entities?.collect(ctx,sortable,{x:ox,y:oy,w:c.width,h:c.height});
    sortable.push({sortY:player.y,id:Infinity,actor:true});
    sortable.sort(depth);
    for (const o of sortable) {
      if (o.draw) o.draw(ctx);
      else if (o.actor) {if(entities?.drawHero)entities.drawHero(ctx);else this.character(player,time);}
      else this.sprite(o,player,time,exploration.opened);
    }
    for (const o of foreground) this.sprite(o,player,time,exploration.opened);
    ctx.globalCompositeOperation="screen";
    for (const o of sortable) {
      if (!o.p?.light) continue;
      const r=o.p.radius;
      ctx.globalAlpha=o.p.kind==="sign" ? .8+.12*Math.sin(time/410+o.id) : .72;
      ctx.drawImage(this.halo(o.p.light,r),Math.round(o.x+o.p.lightX*o.w/o.tile.w-r),
                    Math.round(o.y+o.p.lightY*o.h/o.tile.h-r));
    }
    ctx.globalCompositeOperation="source-over";ctx.globalAlpha=1;
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(exploration.veil,0,0,world.w,world.h);
    ctx.imageSmoothingEnabled=false;
    entities?.overlay?.(ctx);
    this.stats.visible=visible.length;this.stats.chunks=this.cache.size;
  }
}
