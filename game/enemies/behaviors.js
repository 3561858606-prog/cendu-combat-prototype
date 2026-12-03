import {circleHit,distance,unit,wallHit} from "./geometry.js";
export const shotHeight=16;

const pounce={
  choose(sim,e,t,d) { return d<=e.def.range && sim.visible(e,t) ? "windup" : "chase"; },
  lock(sim,e,t) {
    const u=unit(e,t);
    const end={x:e.x+u.x*e.def.reach,y:e.y+u.y*e.def.reach};
    const wall=Math.min(1,wallHit(sim.world,e,end,2));
    return {u,end:{x:e.x+(end.x-e.x)*wall,y:e.y+(end.y-e.y)*wall}};
  },
  strike(sim,e) { sim.effect("bite",e,Math.atan2(e.lock.u.y,e.lock.u.x),10); },
  active(sim,e,dt) {
    const start={x:e.x,y:e.y},u=e.lock.u;
    const travel=e.def.reach*dt*1000/e.def.timing.attack;
    sim.step(e,u.x*travel,u.y*travel,false);
    for(const t of sim.opponents(e)) {
      if(e.victims.has(t.id) || !sim.visible(e,t)) continue;
      if(circleHit(start,e,t,e.radius+t.radius+3)!==Infinity) {
        sim.damage(e,t); e.victims.add(t.id);
      }
    }
  }
};
const ranged={
  choose(sim,e,t,d) {
    if(d<e.def.minRange) return "retreat";
    return d<=e.def.range && sim.visible(e,t) ? "windup" : "chase";
  },
  lock(sim,e,t) {
    const art=sim.atlas.actors[e.type];
    const pixel=art.muzzle?.[e.facing] || art.anchor;
    const start={x:e.x+pixel[0]-art.anchor[0],y:e.y+pixel[1]-art.anchor[1]+shotHeight};
    const u=unit(start,t);
    const end={x:start.x+u.x*e.def.projectileSpeed*e.def.projectileLife,y:start.y+u.y*e.def.projectileSpeed*e.def.projectileLife};
    const limit=Math.min(1,wallHit(sim.world,start,end,2));
    return {start,u,end:{x:start.x+(end.x-start.x)*limit,y:start.y+(end.y-start.y)*limit}};
  },
  strike(sim,e) {
    const {start,u}=e.lock;
    if(!sim.visible(e,start)) return;
    const angle=Math.atan2(u.y,u.x);
    sim.effect("muzzle",start,angle,shotHeight);
    sim.shots.push({...start,u,angle,source:e,life:e.def.projectileLife,age:0});
  }
};
const slam={
  choose(sim,e,t,d) { return d<=e.def.range && sim.visible(e,t) ? "windup" : "chase"; },
  lock(sim,e,t) {
    const u=unit(e,t);
    const center={x:e.x+u.x*9,y:e.y+u.y*9};
    return {center:sim.visible(e,center)?center:{x:e.x,y:e.y}};
  },
  strike(sim,e) {
    sim.effect("slam",e.lock.center,0,0,e.def.blastRadius);
    for(const t of sim.opponents(e))
      if(distance(e.lock.center,t)<=e.def.blastRadius && sim.visible(e.lock.center,t)) sim.damage(e,t);
  }
};
export const behaviors={pounce,ranged,slam};
