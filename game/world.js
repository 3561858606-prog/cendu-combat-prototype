export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const properties = obj => Object.fromEntries((obj.properties || []).map(p => [p.name, p.value]));
const FLIP_H = 0x80000000, FLIP_V = 0x40000000, FLIP_D = 0x20000000;
const GID = 0x0fffffff;

export function imageAsset(url, cache) {
  if (!cache.has(url)) {
    const img = new Image();
    img.src = url;
    cache.set(url, img.decode().then(() => img));
  }
  return cache.get(url);
}

async function json(url) {
  const response = await fetch(url, {cache:"no-cache"});
  if (!response.ok) throw new Error(response.status + " · " + url);
  return response.json();
}

class SpatialIndex {
  constructor(size = 256) { this.size = size; this.buckets = new Map(); }
  key(x,y) { return x + "," + y; }
  insert(item) {
    const s=this.size;
    for (let y=Math.floor(item.y/s); y<=Math.floor((item.y+item.h)/s); y++)
      for (let x=Math.floor(item.x/s); x<=Math.floor((item.x+item.w)/s); x++) {
        const key=this.key(x,y);
        if (!this.buckets.has(key)) this.buckets.set(key,[]);
        this.buckets.get(key).push(item);
      }
  }
  query(x,y,w,h) {
    const items=new Set(), s=this.size;
    for (let j=Math.floor(y/s);j<=Math.floor((y+h)/s);j++)
      for (let i=Math.floor(x/s);i<=Math.floor((x+w)/s);i++)
        for (const item of this.buckets.get(this.key(i,j)) || [])
          if (x<item.x+item.w && item.x<x+w && y<item.y+item.h && item.y<y+h) items.add(item);
    return items;
  }
  blocked(x,y,w,h) {
    const s=this.size;
    for (let j=Math.floor(y/s);j<=Math.floor((y+h)/s);j++)
      for (let i=Math.floor(x/s);i<=Math.floor((x+w)/s);i++)
        for (const r of this.buckets.get(this.key(i,j)) || [])
          if (x<r.x+r.w && r.x<x+w && y<r.y+r.h && r.y<y+h) return true;
    return false;
  }
}

async function loadTilesets(map, url, images) {
  const tiles=new Map(), byKey=new Map();
  await Promise.all(map.tilesets.map(async ref => {
    const source=ref.source ? new URL(ref.source,url).href : url;
    const set=ref.source ? await json(source) : ref;
    const atlas=set.image ? await imageAsset(new URL(set.image,source).href, images) : null;
    const details=new Map((set.tiles || []).map(t => [t.id,t]));
    let placementIds;
    if (properties(set).placementCollection) {
      placementIds = new Set();
      const collect = gid => {
        const id = (gid & GID) - ref.firstgid;
        if (details.has(id)) placementIds.add(id);
      };
      for (const layer of map.layers) {
        for (const object of layer.objects || []) if (object.gid) collect(object.gid);
        for (const gid of layer.data || []) collect(gid);
      }
      const named = new Map([...details.values()].map(item => [properties(item).key, item.id]));
      for (const id of placementIds) {
        const item = details.get(id);
        for (const frame of item.animation || []) placementIds.add(frame.tileid);
        const open = named.get(properties(item).openKey);
        if (open !== undefined) placementIds.add(open);
      }
    }
    const ids=placementIds ? [...placementIds] : atlas ? Array.from({length:set.tilecount},(_,i)=>i) : [...details.keys()];
    await Promise.all(ids.map(async id => {
      const item=details.get(id) || {}, gid=ref.firstgid+id;
      const img=atlas || await imageAsset(new URL(item.image,source).href,images);
      const w=atlas ? set.tilewidth : img.naturalWidth, h=atlas ? set.tileheight : img.naturalHeight;
      const x=atlas ? (set.margin || 0)+(id % set.columns)*(w+(set.spacing || 0)) : 0;
      const y=atlas ? (set.margin || 0)+Math.floor(id/set.columns)*(h+(set.spacing || 0)) : 0;
      const p=properties(item);
      const tile={gid,img,x,y,w,h,p,boxes:item.objectgroup?.objects || []};
      if (item.animation) {
        let end=0;
        tile.frames=item.animation.map(f=>({gid:ref.firstgid+f.tileid,end:end+=f.duration}));
        tile.duration=end;
      }
      tiles.set(gid,tile);
      if (p.key) byKey.set(p.key,tile);
    }));
  }));
  return {tiles,byKey};
}

// Maps normalized source coordinates onto Tiled's transformed destination box.
function transformUV(u,v,flags) {
  if (flags & FLIP_D) [u,v]=[v,u];
  if (flags & FLIP_H) u=1-u;
  if (flags & FLIP_V) v=1-v;
  return [u,v];
}

export function drawTile(ctx,tile,x,y,w,h,flags=0) {
  if (!flags) {
    ctx.drawImage(tile.img,tile.x,tile.y,tile.w,tile.h,x,y,w,h);
    return;
  }
  const a=transformUV(0,0,flags), b=transformUV(1,0,flags), c=transformUV(0,1,flags);
  ctx.save();
  ctx.transform((b[0]-a[0])*w,(b[1]-a[1])*h,(c[0]-a[0])*w,(c[1]-a[1])*h,x+a[0]*w,y+a[1]*h);
  ctx.drawImage(tile.img,tile.x,tile.y,tile.w,tile.h,0,0,1,1);
  ctx.restore();
}

export class World extends EventTarget {
  static async load(url) {
    url=new URL(url,location.href).href;
    const map=await json(url);
    if (map.infinite || map.orientation!=="orthogonal" || map.tilewidth!==16 || map.tileheight!==16)
      throw new Error("请使用 16×16 的有限正交地图");
    const images=new Map();
    const data=await loadTilesets(map,url,images);
    const actor=await Promise.all(["idle","walk"].map(name =>
      imageAsset(new URL("../art/actor/"+name+".png",import.meta.url).href,images)));
    return new World(map,data,actor,images.size);
  }

  constructor(map,data,actor,imageCount) {
    super();
    this.map=map; this.meta=properties(map); this.tiles=data.tiles; this.byKey=data.byKey;
    this.actor=actor; this.imageCount=imageCount;
    this.w=map.width*16; this.h=map.height*16;
    this.objects=new SpatialIndex(); this.solids=new SpatialIndex(64);
    this.features=[]; this.regions=[]; this.anchors=[]; this.sprites=[]; this.floorLayers=[];
    for (const layer of map.layers) this.readLayer(layer);
    const spawn=this.points("Spawn")[0];
    if (!spawn || !this.canStand(spawn.x,spawn.y)) throw new Error("出生点缺失或被障碍物覆盖");
    this.spawn=spawn;
  }

  readLayer(layer) {
    const role=properties(layer).role;
    if (layer.type==="tilelayer") {
      if (layer.visible && ["ground","road"].includes(role)) {
        if (!Array.isArray(layer.data)) throw new Error("请在 Tiled 中将图块层格式设为 CSV");
        this.floorLayers.push(layer);
        const ox=(layer.x||0)*16+(layer.offsetx||0), oy=(layer.y||0)*16+(layer.offsety||0);
        for (let y=0;y<layer.height;y++) {
          let start=-1;
          for (let x=0;x<=layer.width;x++) {
            const blocked=x<layer.width && this.tiles.get(layer.data[y*layer.width+x]&GID)?.p.blocked;
            if (blocked && start<0) start=x;
            if (!blocked && start>=0) {
              this.solids.insert({x:ox+start*16,y:oy+y*16,w:(x-start)*16,h:16});
              start=-1;
            }
          }
        }
      }
      return;
    }
    for (const raw of layer.objects || []) {
      if (raw.visible===false) continue;
      const p=properties(raw), kind=raw.class || raw.type;
      const x=raw.x+(layer.offsetx || 0), y=raw.y+(layer.offsety || 0);
      const r={id:raw.id,name:raw.name,kind,x,y,w:raw.width,h:raw.height,p};
      if (role==="zones") { this.regions.push(r); continue; }
      if (role==="points") {
        if (kind==="Rest") {
          p.useX=p.respawnDX!==undefined?x+p.respawnDX:(p.useX??x);
          p.useY=p.respawnDY!==undefined?y+p.respawnDY:(p.useY??y);
        }
        this.features.push(r); continue;
      }
      if (role==="nav") { this.anchors.push(r); continue; }
      if (role==="solid") { if (kind==="Block") this.solids.insert(r); continue; }
      if (!raw.gid || !layer.visible) continue;
      if (role==="decals" && p.autoShadow) continue;
      if (raw.rotation) throw new Error("请以 0° 摆放图块对象 · "+raw.name);
      const tile=this.tiles.get(raw.gid & GID);
      if (!tile) throw new Error("找不到地图图块 · "+raw.gid);
      const flags=(raw.gid & ~GID) >>> 0;
      const sprite={...r,p:{...tile.p,...p},tile,flags,role,y:y-r.h,sortY:y,opacity:(layer.opacity??1)*(raw.opacity??1)};
      for (const box of tile.boxes) {
        const a=transformUV(box.x/tile.w,box.y/tile.h,flags);
        const b=transformUV((box.x+box.width)/tile.w,(box.y+box.height)/tile.h,flags);
        const footprint={x:x+Math.min(a[0],b[0])*r.w,y:sprite.y+Math.min(a[1],b[1])*r.h,
                         w:Math.abs(b[0]-a[0])*r.w,h:Math.abs(b[1]-a[1])*r.h};
        this.solids.insert(footprint);
        sprite.sortY=footprint.y+footprint.h;
      }
      this.sprites.push(sprite); this.objects.insert(sprite);
    }
  }

  tileAtTime(tile,time) {
    if (!tile?.frames) return tile;
    const frame=tile.frames.find(f=>time%tile.duration<f.end);
    return this.tiles.get(frame.gid);
  }
  points(kind) { return kind ? this.features.filter(f=>f.kind===kind) : [...this.features]; }
  districtAt(x,y) { return this.regions.find(r=>x>=r.x && y>=r.y && x<r.x+r.w && y<r.y+r.h); }
  contains(r,x,y) { return x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h; }
  canStand(x,y) { return this.canSweep(x,y,x,y); }
  canSweep(x,y,tx,ty,padding=0) {
    const left=Math.min(x,tx)-6-padding, top=Math.min(y,ty)-3-padding;
    const w=Math.abs(tx-x)+12+2*padding, h=Math.abs(ty-y)+5+2*padding;
    return left>=0 && top>=0 && left+w<=this.w && top+h<=this.h && !this.solids.blocked(left,top,w,h);
  }
  move(actor,dx,dy) {
    const parts=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/4));
    for (let i=0;i<parts;i++) {
      const x=actor.x+dx/parts, y=actor.y+dy/parts;
      if (this.canSweep(actor.x,actor.y,x,actor.y)) actor.x=x;
      if (this.canSweep(actor.x,actor.y,actor.x,y)) actor.y=y;
    }
  }
  nearby(x,y) {
    return this.features.filter(p=>["Rest","Loot","Terminal"].includes(p.kind)).map(p=>{
      const dx=x-clamp(x,p.x,p.x+p.w), dy=y-clamp(y,p.y,p.y+p.h);
      return [p,Math.hypot(dx,dy)];
    }).filter(([p,d])=>d<=(p.p.radius??32)).sort((a,b)=>a[1]-b[1])[0]?.[0];
  }
  emit(name,data) { this.dispatchEvent(new CustomEvent(name,{detail:data})); }

  // A cell center and all four edges use the same swept foot box as movement.
  navigation(padding=3) {
    this.navByPadding ??= new Map();
    if (this.navByPadding.has(padding)) return this.navByPadding.get(padding);
    const w=this.map.width,h=this.map.height,edges=new Uint8Array(w*h),open=new Uint8Array(w*h);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const i=y*w+x, px=x*16+8, py=y*16+8;
      if (!this.canSweep(px,py,px,py,padding)) continue;
      open[i]=1;
      if (x && open[i-1] && this.canSweep(px,py,px-16,py,padding)) { edges[i]|=1; edges[i-1]|=2; }
      if (y && open[i-w] && this.canSweep(px,py,px,py-16,padding)) { edges[i]|=4; edges[i-w]|=8; }
    }
    const grid={open,edges,w,h};
    this.navByPadding.set(padding,grid);
    return grid;
  }
  findPath(sx,sy,tx,ty,padding=3) {
    const {edges,open,w,h}=this.navigation(padding);
    const cell=(x,y)=>Math.floor(y/16)*w+Math.floor(x/16);
    if (![sx,tx].every(x=>x>=0 && x<w*16) || ![sy,ty].every(y=>y>=0 && y<h*16)) return [];
    const start=cell(sx,sy),end=cell(tx,ty);
    if (!open[start] || !open[end]) return [];
    const prev=new Int32Array(w*h).fill(-1), queue=new Int32Array(w*h);
    let n=1;queue[0]=start;prev[start]=start;
    for (let head=0;head<n && prev[end]<0;head++) {
      const i=queue[head], mask=edges[i];
      for (const [bit,offset] of [[1,-1],[2,1],[4,-w],[8,w]]) {
        const next=i+offset;
        if ((mask&bit) && prev[next]<0) { prev[next]=i; queue[n++]=next; }
      }
    }
    if (prev[end]<0) return [];
    const route=[];
    for (let i=end;;i=prev[i]) {
      route.push({x:(i%w)*16+8,y:Math.floor(i/w)*16+8});
      if (i===start) break;
    }
    return route.reverse();
  }
}
