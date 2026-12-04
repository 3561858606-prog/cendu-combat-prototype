import {wallHit,circleHit} from '../enemies/geometry.js';
// Return false when the release target became invalid during windup.
export const behaviors = {
  projectile({combat,actor,action,hit,effect}) {
    const muzzle=combat.muzzle?.(actor,action) || actor;
    const u=action.u;
    let stop=wallHit(combat.world,actor,muzzle,hit.radius),victim;
    for(const enemy of combat.opponents(actor)){
      const t=circleHit(actor,muzzle,enemy,enemy.radius+hit.radius);
      if(t<stop){stop=t;victim=enemy;}
    }
    if(stop!==Infinity){
      if(victim)combat.strike(actor,victim,hit);
      effect.origin={x:actor.x+(muzzle.x-actor.x)*stop,y:actor.y+(muzzle.y-actor.y)*stop};
      effect.u=u;combat.emit('impact',effect.origin);
      if(victim&&hit.pierces>0)combat.bullets.push({...effect.origin,u,left:hit.range,owner:actor,spec:hit,
        struck:[victim.id??victim.ballisticId],pierces:hit.pierces-1,bounces:hit.bounces||0});
      return;
    }
    combat.bullets.push({x:muzzle.x,y:muzzle.y,u,left:hit.range,owner:actor,spec:hit,pierces:hit.pierces||0,bounces:hit.bounces||0});
    effect.origin={x:muzzle.x,y:muzzle.y};effect.u=u;
  },
  area({combat,actor,action,hit,effect}) { combat.area(actor,effect.origin,action.u,hit); },
  zone({combat,actor,action,hit,effect}) {
    combat.zones.push({...effect.origin,owner:actor,u:action.u,spec:hit,left:hit.duration,wait:0});
  },
  lock({combat,actor,action,hit,effect}) {
    const target=action.target;
    effect.point={x:target.x,y:target.y};combat.strike(actor,target,hit);
  },
  guard({actor,action,hit}) {actor.shieldSkill=action.id;actor.shield=Math.max(actor.shield,hit.absorb);actor.shieldTime=hit.duration;},
  refill({actor,hit}) {if(actor.grants[hit.resource])actor.pools[hit.resource]=actor.grants[hit.resource].max;},
  heal({combat,actor,hit}) {combat.heal(actor,hit.heal);},
  dash({actor,action,hit}) {actor.dash={...hit,u:action.u,left:hit.duration};actor.action=null;},
};
