import {surface} from "./render.js";
import {clamp} from "./world.js";

export class Exploration {
  constructor(world,mapId) {
    this.world=world;this.width=world.map.width;this.height=world.map.height;
    this.key="cendu.map."+mapId+"."+this.width+"x"+this.height+"."+world.meta.saveRevision;
    this.fog=new Uint8Array(this.width*this.height);
    this.opened=new Set();this.known=new Set();this.count=0;this.dirty=false;this.checkpoint=null;
    this.base=surface(this.width,this.height);this.masked=surface(this.width,this.height);
    this.veil=surface(this.width,this.height);
    this.makeBase();
    this.miniFog = false;
    try { this.miniFog = localStorage.getItem("cendu.miniFog") === "on"; } catch {}
    try {
      const data=JSON.parse(localStorage.getItem(this.key)||"null");
      if (data) {
        const packed=atob(data.seen);
        if (packed.length===Math.ceil(this.fog.length/8)) {
          for (let i=0;i<this.fog.length;i++) {
            this.fog[i]=(packed.charCodeAt(i>>3)>>(i%8))&1;this.count+=this.fog[i];
          }
          this.opened=new Set(data.opened);this.known=new Set(data.known);
          const cp=world.points("Rest").find(p=>p.p.key===data.checkpoint);
          if(cp && world.canStand(cp.p.useX,cp.p.useY)) this.checkpoint=cp;
        }
      }
    } catch { /* A fresh survey also works when browser storage is unavailable. */ }
    this.paint(0,0,this.width,this.height);
  }
  makeBase() {
    const ctx=this.base.getContext("2d");
    ctx.fillStyle="#293945";ctx.fillRect(0,0,this.width,this.height);
    for (const r of this.world.regions) {
      ctx.fillStyle=r.p.color||"#778c89";ctx.globalAlpha=.62;ctx.fillRect(r.x/16,r.y/16,r.w/16,r.h/16);
    }
    ctx.globalAlpha=1;
    const floor=this.world.floorLayers[0];
    if (floor) for (let i=0;i<floor.data.length;i++) {
      const tile=this.world.tiles.get(floor.data[i]&0x0fffffff);
      const col={road:"#263646",water:"#294c68",grate:"#839296"}[tile?.p.surface];
      if(col) {ctx.fillStyle=col;ctx.fillRect(i%floor.width,Math.floor(i/floor.width),1,1);}
    }
    ctx.fillStyle="#455264";
    for (const o of this.world.sprites) if (o.p.kind==="building")
      ctx.fillRect(Math.floor(o.x/16),Math.floor((o.y+o.h*.58)/16),Math.max(1,Math.round(o.w/16)),Math.max(1,Math.round(o.h*.42/16)));
    this.basePixels=ctx.getImageData(0,0,this.width,this.height).data;
  }
  paint(x0,y0,x1,y1) {
    x0=clamp(x0,0,this.width);x1=clamp(x1,0,this.width);y0=clamp(y0,0,this.height);y1=clamp(y1,0,this.height);
    const w=x1-x0,h=y1-y0;
    if (w<=0 || h<=0) return;
    const ctx=this.masked.getContext("2d"),img=ctx.createImageData(w,h);
    const field=this.veil.getContext("2d"),shadow=field.createImageData(w,h);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const i=(y0+y)*this.width+x+x0,j=(y*w+x)*4;
      if (this.fog[i]) {
        img.data[j]=this.basePixels[4*i];img.data[j+1]=this.basePixels[4*i+1];img.data[j+2]=this.basePixels[4*i+2];
      } else {
        const grid=(x+x0)%16===0 || (y+y0)%16===0;
        img.data[j]=grid?25:17;img.data[j+1]=grid?43:30;img.data[j+2]=grid?51:39;
        shadow.data[j]=11;shadow.data[j+1]=18;shadow.data[j+2]=39;shadow.data[j+3]=61;
      }
      img.data[j+3]=255;
    }
    ctx.putImageData(img,x0,y0);
    field.putImageData(shadow,x0,y0);
  }
  discover(px,py) {
    const x=Math.floor(px/16),y=Math.floor(py/16),w=this.width,h=this.height,r=15;
    if (x===this.lastX && y===this.lastY) return;
    this.lastX=x;this.lastY=y;
    let changed=false;
    for (let j=Math.max(0,y-r);j<=Math.min(h-1,y+r);j++) for (let i=Math.max(0,x-r);i<=Math.min(w-1,x+r);i++) {
      const idx=j*w+i;
      if (!this.fog[idx] && (i-x)**2+(j-y)**2<=r*r) {this.fog[idx]=1;this.count++;changed=true;}
    }
    if(changed) {this.dirty=true;this.paint(x-r,y-r,x+r+1,y+r+1);}
    const z=this.world.districtAt(px,py);
    if (z && !this.known.has(z.p.key)) {this.known.add(z.p.key);this.dirty=true;}
  }
  save() {
    if (!this.dirty) return;
    const arr=new Uint8Array(Math.ceil(this.fog.length/8));
    for(let i=0;i<this.fog.length;i++) if (this.fog[i]) arr[i>>3]|=1<<(i%8);
    try {
      const seen=btoa(Array.from(arr,b=>String.fromCharCode(b)).join(""));
      localStorage.setItem(this.key,JSON.stringify({seen,known:[...this.known],opened:[...this.opened],checkpoint:this.checkpoint?.p.key}));
      this.dirty=false;
    } catch { /* The active map keeps the current survey in memory. */ }
  }
  percent() {return (100*this.count/this.fog.length).toFixed(1);}
  draw(canvas,player,wide=false) {
    const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d");
    const spanX=wide?this.width:56,spanY=wide?this.height:38;
    const sx=wide?0:clamp(player.x/16-spanX/2,0,Math.max(0,this.width-spanX));
    const sy=wide?0:clamp(player.y/16-spanY/2,0,Math.max(0,this.height-spanY));
    const k=Math.min(w/spanX,h/spanY),dx=(w-spanX*k)/2,dy=(h-spanY*k)/2;
    ctx.imageSmoothingEnabled=false;
    ctx.fillStyle="#101f29";ctx.fillRect(0,0,w,h);
    ctx.drawImage(wide || this.miniFog ? this.masked : this.base,sx,sy,Math.min(spanX,this.width),Math.min(spanY,this.height),dx,dy,Math.min(spanX,this.width)*k,Math.min(spanY,this.height)*k);
    const pos=(x,y)=>[(x/16-sx)*k+dx,(y/16-sy)*k+dy];
    for(const f of this.expeditionMarks?[]:this.world.features) {
      if (!["Rest","Loot","Boss","Terminal"].includes(f.kind)) continue;
      const fx=f.x+f.w/2,fy=f.y+f.h/2;
      if (!this.fog[Math.floor(fy/16)*this.width+Math.floor(fx/16)]) continue;
      const [x,y]=pos(fx,fy);
      ctx.fillStyle={Rest:"#9af2c9",Loot:"#f0bb75",Boss:"#f284a7",Terminal:"#99c8e2"}[f.kind];
      ctx.fillRect(Math.round(x)-2,Math.round(y)-2,4,4);
    }
    if(this.expeditionPath){
      const path=this.expeditionPath();ctx.save();ctx.strokeStyle='#f3d799a6';ctx.lineWidth=wide?1.4:1;ctx.setLineDash(wide?[4,3]:[2,2]);ctx.beginPath();
      const [px,py]=pos(player.x,player.y);ctx.moveTo(px,py);for(const q of path)ctx.lineTo(...pos(q.x,q.y));ctx.stroke();ctx.restore();
    }
    if(this.expeditionMarks)for(const m of this.expeditionMarks()){
      const [x,y]=pos(m.x,m.y);
      if(x<0||y<0||x>w||y>h)continue;
      ctx.fillStyle="#132331";ctx.fillRect(x-4,y-4,9,9);ctx.fillStyle=m.color;
      ctx.font="bold "+(wide?13:9)+"px system-ui";ctx.textAlign="center";ctx.fillText(m.glyph,x,y+4);ctx.textAlign="start";
    }
    const [x,y]=pos(player.x,player.y);
    ctx.save();ctx.translate(Math.round(x),Math.round(y));
    ctx.rotate({front:Math.PI,back:0,left:-Math.PI/2,right:Math.PI/2}[player.facing]);
    ctx.fillStyle="#f2f9dd";ctx.strokeStyle="#172731";ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(4,4);ctx.lineTo(0,2);ctx.lineTo(-4,4);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
}
