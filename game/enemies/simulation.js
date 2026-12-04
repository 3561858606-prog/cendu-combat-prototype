import {variantDef,VARIANTS,installVariant,updateRepair,tickHazards} from './variants.js';
import {behaviors} from "./behaviors.js";
import {EncounterSpawner} from "./spawner.js";
import {distance,unit,direction,clearWalk,wallHit,circleHit} from "./geometry.js";

const phaseStates=new Set(["windup","attack","recover","hit","death"]);
const walking=new Set(["patrol","chase","retreat","return"]);
export class EnemySystem {
  constructor(world,catalog,atlas,{random=Math.random,onEvent=()=>{}}={}) {
    this.world=world;this.catalog=catalog;this.atlas=atlas;this.random=random;this.onEvent=onEvent;
    this.targets=new Map();this.enemies=[];this.shots=[];this.hazards=[];this.effects=[];
    this.time=0;this.nextId=1;this.nextWake=0;this.routeBudget=0;
    this.spawner=new EncounterSpawner(this,world,random);
  }
  register(target) {
    if(!target.id || this.targets.has(target.id) || typeof target.hurt!=="function") throw Error("目标需要唯一 ID 和 hurt 回调");
    this.targets.set(target.id,target);
    return ()=>this.targets.delete(target.id);
  }
  opponents(e) {
    return [...this.targets.values()].filter(t=>t.faction!==e.faction && t.hp>0);
  }
  visible(a,b) {return wallHit(this.world,a,b)===Infinity;}
  addVariant(variant,position,zone=null) {
    return this.add(VARIANTS[variant]?.base,position,zone,variant);
  }
  add(type,position,zone=null,variant=null) {
    const def=variant?variantDef(this.catalog,variant):this.catalog.types[type];
    if(!def || !behaviors[def.behavior]) throw Error("未知敌人或行为 · "+type);
    const id=this.nextId++;
    const e={id,type,def,zone,x:position.x,y:position.y,home:{...position},faction:"machine",radius:def.targetRadius,
      hp:def.hp,brain:behaviors[def.behavior],state:"idle",age:0,facing:"front",turn:0,clipTime:0,
      idleUntil:this.time+.5+this.random()*1.6,scan:0,ready:0,route:[],routeUntil:0,
      target:null,lastSeen:null,lastSeenAt:0,goal:null,lock:null,victims:new Set(),sleep:true};
    this.enemies.push(e);this.nextWake=0;this.onSpawn?.(e);if(variant)installVariant(this,e,variant);
    return e;
  }
  set(e,state) {
    if(e.state===state) return;
    e.state=state;e.age=0;e.clipTime=0;e.turn=0;
    if(state==="idle") {e.idleUntil=this.time+.7+this.random()*1.4;e.goal=null;}
    if(state==="return") {e.target=null;e.lastSeen=null;e.routeUntil=0;}
    this.onEvent("state",{enemy:e,state});
  }
  face(e,dx,dy) {
    if(Math.abs(dx)+Math.abs(dy)<.01) return;
    const next=direction(dx,dy);
    if(next!==e.facing) {e.turnFrom=e.facing;e.facing=next;e.turn=e.def.timing.turn/1000;}
  }
  spacingScore(body,other,p) {
    const min=body.radius+other.radius;
    const a=body.def?.spacing,b=other.def?.spacing;
    const wx=a&&b?Math.max(min,a[0]+b[0]):min,wy=a&&b?Math.max(min,a[1]+b[1]):min;
    return ((p.x-other.x)/wx)**2+((p.y-other.y)/wy)**2;
  }
  free(p,def) {
    if(!this.world.canSweep(p.x,p.y,p.x,p.y,def.padding)) return false;
    const body={radius:def.targetRadius,def};
    return ![...this.enemies,...this.targets.values()].some(other=>other.hp>0 && this.spacingScore(body,other,p)<1);
  }
  hasExit(p,padding) {
    const grid=this.world.navigation(padding),cx=Math.floor(p.x/16),cy=Math.floor(p.y/16);
    const center={x:cx*16+8,y:cy*16+8};
    return !!grid.edges[cy*grid.w+cx] && clearWalk(this.world,p,center,padding);
  }
  moveBody(e,dx,dy,pad,radius) {
    const dest={x:e.x+dx,y:e.y+dy};
    if(!this.world.canSweep(e.x,e.y,dest.x,dest.y,pad)) return false;
    // Materialized pylons obstruct entry. Someone already inside can always move outward.
    if(this.hazards.some(h=>h.kind==='seal'&&h.warm<=0&&h.left>0
      &&distance(dest,h)<h.radius+radius&&distance(dest,h)<distance(e,h)))return false;
    for(const other of this.enemies) {
      if(other===e || other.hp<=0) continue;
      const score=this.spacingScore(e,other,dest);
      if(score<1 && score<this.spacingScore(e,other,e)) return false;
    }
    for(const other of this.targets.values()) {
      if(other===e || other.hp<=0) continue;
      if(distance(dest,other)<other.radius+radius && distance(dest,other)<distance(e,other)) return false;
    }
    e.x=dest.x;e.y=dest.y;return true;
  }
  step(e,dx,dy,steer=true) {
    const factor=this.moveScale?.(e)??1;dx*=factor;dy*=factor;
    const pad=e.nav?.padding??e.def?.padding??0;
    if(this.moveBody(e,dx,dy,pad,e.radius)) return true;
    if(!steer) return false;
    const sign=(e.navIndex??e.id)%2===0?1:-1;
    for(const angle of [.65,-.65,1.17,-1.17,1.53,-1.53]) {
      const c=Math.cos(angle),s=Math.sin(angle)*sign;
      if(this.moveBody(e,dx*c-dy*s,dx*s+dy*c,pad,e.radius)) return true;
    }
    return false;
  }
  gridPoint(p,pad,connect=false) {
    const grid=this.world.navigation(pad),cx=Math.floor(p.x/16),cy=Math.floor(p.y/16);
    const options=[];
    for(let y=Math.max(0,cy-2);y<=Math.min(grid.h-1,cy+2);y++)
      for(let x=Math.max(0,cx-2);x<=Math.min(grid.w-1,cx+2);x++)
        if(grid.edges[y*grid.w+x]) options.push({x:x*16+8,y:y*16+8});
    return options.sort((a,b)=>distance(p,a)-distance(p,b)).find(q=>!connect || clearWalk(this.world,p,q,pad));
  }
  navigate(e,goal,dt) {
    const nav=e.nav||e.def,pad=nav.padding;
    let dest=goal;
    if(!clearWalk(this.world,e,goal,pad)) {
      const expired=this.time>=e.routeUntil || !e.routeGoal || distance(e.routeGoal,goal)>36;
      if(expired && this.routeBudget>0) {
        this.routeBudget--;
        const from=this.gridPoint(e,pad,true),to=this.gridPoint(goal,pad);
        e.route=from && to?this.world.findPath(from.x,from.y,to.x,to.y,pad):[];
        e.routeUntil=this.time+(.65+(e.navIndex??e.id)%5*.07);e.routeGoal={x:goal.x,y:goal.y};
      }
      while(e.route.length && distance(e,e.route[0])<3) e.route.shift();
      // Skip only verified clear segments, so rounded corners retain the actor's foot clearance.
      while(e.route.length>1 && clearWalk(this.world,e,e.route[1],pad)) e.route.shift();
      if(!e.route.length) return;
      dest=e.route[0];
    } else {e.route=[]; e.routeUntil=0;}
    const u=unit(e,dest),len=Math.min(distance(e,dest),nav.speed*dt*(e.state==="patrol"?.52:1));
    if(len>.05 && this.step(e,u.x*len,u.y*len)){if(e.nav)e.facing=direction(u.x,u.y);else this.face(e,u.x,u.y);}
  }
  effect(name,p,angle=0,height=0,radius=0) {
    this.effects.push({name,x:p.x,y:p.y,angle,height,radius,age:0});
  }
  damage(e,t) {
    if(!this.targets.has(t.id)||t.hp<=0) return;
    const result=t.hurt(e.def.damage,e);
    if(result?.hit!==false)this.onEvent("damage",{enemy:e,target:t,amount:result?.loss??e.def.damage,absorbed:result?.absorbed??0});
  }
  hit(e,amount,source=null) {
    if(!this.enemies.includes(e)||e.hp<=0||amount<=0) return false;
    if(this.resolveHit)return this.resolveHit(source,e,amount);
    e.hp=Math.max(0,e.hp-amount);
    return this.react(e,source,!(e.def.behavior==="slam" && ["windup","attack"].includes(e.state)));
  }
  react(e,source,interrupt) {
    this.effect("spark",e,0,e.def.hitHeight??14);
    if(!e.hp) {
      this.set(e,"death");e.sleep=false;e.lock=null;
      const detail={id:e.id,type:e.type,variant:e.variant||null,table:e.def.loot,x:e.x,y:e.y,source:source?.id};
      this.onEvent("drop",detail);this.world.emit("enemy:drop",detail);
    } else if(interrupt) {
      if(e.variant==='eliteHound')e.challenge.second=false;
      e.lock=null;e.ready=this.time+.24;this.set(e,"hit");e.age=0;
      if(source && this.targets.has(source.id)) {e.target=source;e.lastSeen={x:source.x,y:source.y};e.lastSeenAt=this.time;}
    }
    return true;
  }
  chooseTarget(e) {
    const candidates=this.opponents(e).filter(t=>distance(t,e)<=e.def.sense && distance(t,e.home)<=e.def.leash && (this.visible(e,t) || distance(t,e)<=e.def.sense*.48));
    candidates.sort((a,b)=>distance(e,a)-distance(e,b));
    const next=candidates[0];
    if(next) {e.target=next;e.lastSeen={x:next.x,y:next.y};e.lastSeenAt=this.time;}
    else if(e.target && (!this.targets.has(e.target.id)||e.target.hp<=0||this.time-e.lastSeenAt>this.catalog.rules.lostSeconds)) this.set(e,"return");
  }
  phase(e,dt) {
    const duration=e.def.timing[e.state]/1000;
    if(e.state==="attack") e.brain.active?.(this,e,Math.min(dt,Math.max(0,duration-e.age+dt)));
    if(e.age+1e-9<duration) return;
    if(e.state==="windup") {
      this.set(e,"attack");e.victims.clear();e.brain.strike?.(this,e);
    } else if(e.state==="attack") {
      this.set(e,"recover");
    } else if(e.state==="recover"||e.state==="hit") {
      if(e.state==="recover" && e.brain.afterRecover?.(this,e))return;
      if(e.state==="recover") e.ready=this.time+e.def.interval;
      e.lock=null;this.set(e,"idle");e.scan=0;
    } else if(e.state==="death") e.finished=true;
  }
  think(e,dt) {
    e.age+=dt;e.clipTime+=dt;e.turn=Math.max(0,e.turn-dt);
    if(e.variant==='repairDrone'&&e.hp>0&&updateRepair(this,e,dt))return;
    if(phaseStates.has(e.state)) {this.phase(e,dt);return;}
    if(this.time>=e.scan) {this.chooseTarget(e);e.scan=this.time+.14+(e.id%4)*.019;}
    const t=e.target;
    if(t && (!this.targets.has(t.id)||t.hp<=0||distance(e.home,t)>e.def.leash)) this.set(e,"return");
    if(e.target) {
      const seen=this.visible(e,e.target), goal=seen?e.target:e.lastSeen;
      if(!goal) {this.set(e,"return");return;}
      const d=distance(e,goal);
      let choice=seen?e.brain.choose(this,e,goal,d):"chase";
      if(choice==="hold"){this.face(e,goal.x-e.x,goal.y-e.y);this.set(e,'hold');return;}
      if(choice==="windup" && this.time<e.ready) {this.face(e,goal.x-e.x,goal.y-e.y);this.set(e,"hold");return;}
      if(choice==="windup") {
        this.face(e,goal.x-e.x,goal.y-e.y);this.set(e,"windup");
        e.lock=e.brain.lock(this,e,goal);return;
      }
      if(choice==="retreat") {
        this.set(e,"retreat");const u=unit(goal,e);
        // At a dead end the drone can plant and fire after a telegraph.
        if(!this.step(e,u.x*e.def.speed*dt,u.y*e.def.speed*dt) && this.time>=e.ready) {
          this.face(e,-u.x,-u.y);this.set(e,"windup");e.lock=e.brain.lock(this,e,goal);
        } else this.face(e,-u.x,-u.y);
        return;
      }
      this.set(e,"chase");this.navigate(e,goal,dt);return;
    }
    if(e.state==="return") {
      if(distance(e,e.home)<6) this.set(e,"idle"); else this.navigate(e,e.home,dt);
    } else if(e.state==="patrol") {
      if(distance(e,e.goal)<5 || this.time>e.patrolEnd) this.set(e,"idle"); else this.navigate(e,e.goal,dt);
    } else if(this.time>=e.idleUntil) {
      const a=this.random()*Math.PI*2;
      const goal=this.gridPoint({x:e.home.x+Math.cos(a)*42,y:e.home.y+Math.sin(a)*42},e.def.padding);
      if(goal) {e.goal=goal;e.patrolEnd=this.time+3.8;this.set(e,"patrol");}
      else e.idleUntil=this.time+1;
    }
  }
  projectiles(dt) {
    for(const b of this.shots) {
      const len=b.source.def.projectileSpeed*Math.min(dt,b.life);
      const end={x:b.x+b.u.x*len,y:b.y+b.u.y*len};let nearest=wallHit(this.world,b,end,2),hit=null;
      for(const t of this.opponents(b.source)) {
        const fraction=circleHit(b,end,t,t.radius+2);
        if(fraction<nearest) {nearest=fraction;hit=t;}
      }
      const f=Math.min(1,nearest);b.x+=(end.x-b.x)*f;b.y+=(end.y-b.y)*f;
      b.age+=dt;b.life-=dt;
      if(nearest!==Infinity) {b.life=0;this.effect("spark",b,0,16);if(hit) this.damage(b.source,hit);}
    }
    this.shots=this.shots.filter(b=>b.life>0);
  }
  tick(dt,view,observers=[...this.targets.values()].filter(t=>t.hp>0)) {
    if(dt<=0) return;
    this.time+=dt;this.routeBudget=2;
    this.spawner.tick(dt,view,observers);
    if(this.time>=this.nextWake) {
      const rules=this.catalog.rules;
      const near=this.enemies.filter(e=>e.hp>0).map(e=>({e,d:Math.min(...observers.map(o=>distance(e,o)))}))
        .filter(({e,d})=>d<=(e.sleep?rules.wakeDistance:rules.sleepDistance)).sort((a,b)=>a.d-b.d||a.e.id-b.e.id);
      const active=new Set(near.slice(0,rules.activeLimit).map(v=>v.e));
      for(const e of this.enemies) {
        if(!e.hp) continue;
        if(!active.has(e) && !e.sleep) {e.lock=null;e.target=null;e.route=[];this.set(e,"return");}
        e.sleep=!active.has(e);
      }
      this.nextWake=this.time+.2;
    }
    for(const effect of this.effects) effect.age+=dt;
    this.effects=this.effects.filter(f=>f.age*1000<this.atlas.effects[f.name].count*this.atlas.effects[f.name].frameMs);
    this.projectiles(dt);
    if(this.hazards.length)tickHazards(this,dt);
    for(const e of this.enemies) if((!e.sleep || !e.hp) && !(e.hp>0 && (e.effects?.stun||e.effects?.airborne))) {
      const x=e.x,y=e.y;this.think(e,dt);
      e.moving=Math.abs(e.x-x)+Math.abs(e.y-y)>.01;
    }
    for(const e of this.enemies) if(e.finished && e.zone) e.zone.next=Math.max(e.zone.next,this.time+e.zone.interval);
    this.enemies=this.enemies.filter(e=>!e.finished);
  }
}
export function animation(e) {
  if(phaseStates.has(e.state)) return {clip:e.state,progress:Math.min(.999,e.age*1000/e.def.timing[e.state])};
  if(e.turn>0) {
    const order=["front","right","back","left"],from=order.indexOf(e.turnFrom),to=order.indexOf(e.facing);
    let progress=1-e.turn*1000/e.def.timing.turn, facing=e.facing;
    const steps=(to-from+4)%4;
    if(steps===3) {facing=e.turnFrom;progress=1-progress;}
    if(steps===2) {facing=progress<.5?order[(from+1)%4]:e.facing;progress=(progress*2)%1;}
    return {clip:"turn",progress,facing};
  }
  const clip=walking.has(e.state) && e.moving?"move":"idle";
  return {clip,progress:(e.clipTime*1000/e.def.timing[clip])%1};
}
