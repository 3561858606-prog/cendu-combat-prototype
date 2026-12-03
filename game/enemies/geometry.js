// Combat uses foot coordinates throughout. Projectiles and their guides share a display height.
export const distance = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);
export function direction(dx,dy) {
  return Math.abs(dx)>Math.abs(dy) ? (dx>0?"right":"left") : (dy>0?"front":"back");
}
export function unit(a,b) {
  const d=distance(a,b)||1;
  return {x:(b.x-a.x)/d,y:(b.y-a.y)/d};
}
export function clearWalk(world,a,b,padding) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/8));
  let x=a.x,y=a.y;
  for(let i=1;i<=n;i++) {
    const nx=a.x+dx*i/n,ny=a.y+dy*i/n;
    if(!world.canSweep(x,y,nx,ny,padding)) return false;
    x=nx;y=ny;
  }
  return true;
}

// Liang–Barsky entry fraction; querying only the swept AABB also catches thin map objects.
function entry(a,b,left,top,right,bottom) {
  let lo=0,hi=1;
  for(const [start,delta,min,max] of [[a.x,b.x-a.x,left,right],[a.y,b.y-a.y,top,bottom]]) {
    if(!delta) { if(start<min||start>max) return Infinity; continue; }
    let t0=(min-start)/delta,t1=(max-start)/delta;
    if(t0>t1) [t0,t1]=[t1,t0];
    lo=Math.max(lo,t0);hi=Math.min(hi,t1);
    if(lo>hi) return Infinity;
  }
  return lo;
}
export function wallHit(world,a,b,r=0) {
  const pad=r+.01;
  const items=world.solids.query(Math.min(a.x,b.x)-pad,Math.min(a.y,b.y)-pad,Math.abs(b.x-a.x)+2*pad,Math.abs(b.y-a.y)+2*pad);
  let nearest=Infinity;
  for(const q of items) nearest=Math.min(nearest,entry(a,b,q.x-r,q.y-r,q.x+q.w+r,q.y+q.h+r));
  return nearest;
}
export function circleHit(a,b,target,r) {
  const dx=b.x-a.x,dy=b.y-a.y,ox=a.x-target.x,oy=a.y-target.y;
  const c=ox*ox+oy*oy-r*r;
  if(c<=0) return 0;
  const dd=dx*dx+dy*dy, v=ox*dx+oy*dy, disc=v*v-dd*c;
  if(!dd || disc<0 || v>=0) return Infinity;
  const t=(-v-Math.sqrt(disc))/dd;
  return t<=1?t:Infinity;
}
export const inside=(box,p,margin=0)=>p.x>=box.x-margin && p.y>=box.y-margin && p.x<=box.x+box.w+margin && p.y<=box.y+box.h+margin;
