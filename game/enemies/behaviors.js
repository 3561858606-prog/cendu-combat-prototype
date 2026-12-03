import {circleHit,clearWalk,distance,unit,wallHit} from "./geometry.js";
import {gunPose,shotHeight} from "./turret.js";

const pounce={
  choose(sim,e,t,d) {
    if(d>e.def.range || !sim.visible(e,t)) return "chase";
    const u=unit(e,t),travel=Math.max(0,d-e.radius-t.radius);
    const contact={x:e.x+u.x*travel,y:e.y+u.y*travel};
    return clearWalk(sim.world,e,contact,e.def.padding)?"windup":"chase";
  },
  lock(sim,e,t) {
    const u=unit(e,t);
    let end={x:e.x,y:e.y};
    const steps=Math.ceil(e.def.reach/2);
    for(let i=1;i<=steps;i++) {
      const next={x:e.x+u.x*e.def.reach*i/steps,y:e.y+u.y*e.def.reach*i/steps};
      if(!sim.world.canSweep(end.x,end.y,next.x,next.y,e.def.padding)) break;
      end=next;
    }
    return {u,end};
  },
  active(sim,e,dt) {
    const start={x:e.x,y:e.y},u=e.lock.u;
    const travel=Math.min(distance(e,e.lock.end),e.def.reach*dt*1000/e.def.timing.attack);
    const steps=Math.max(1,Math.ceil(travel/2));
    for(let i=0;i<steps;i++) {
      if(!sim.step(e,u.x*travel/steps,u.y*travel/steps,false)) break;
    }
    for(const t of sim.opponents(e)) {
      if(e.victims.has(t.id) || !sim.visible(e,t)) continue;
      if(circleHit(start,e,t,e.radius+t.radius+3)!==Infinity) {
        sim.damage(e,t); e.victims.add(t.id);
        sim.effect("bite",t,Math.atan2(u.y,u.x),10);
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
    const gun=gunPose(sim.atlas,e,e.facing,"attack",0,t);
    const start=gun?.start??{x:e.x,y:e.y};
    const u=unit(start,t);
    const end={x:start.x+u.x*e.def.projectileSpeed*e.def.projectileLife,y:start.y+u.y*e.def.projectileSpeed*e.def.projectileLife};
    const limit=Math.min(1,wallHit(sim.world,start,end,2));
    return {start,u,row:gun?.row??null,end:{x:start.x+(end.x-start.x)*limit,y:start.y+(end.y-start.y)*limit}};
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
