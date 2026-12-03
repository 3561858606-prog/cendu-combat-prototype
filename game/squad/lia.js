import {distance,direction,unit,clearWalk,circleHit,wallHit} from '../enemies/geometry.js';
import {shapeHit,armorLevel} from '../combat/core.js';

export const lia={
  id:'lia',name:'圣光勇者 · 莉娅',art:'lia',base:{hp:96,speed:139,radius:6,power:0},
  bindings:{primary:'holySlash',rise:'holyRise',beam:'holyBeam'},
  describeStatus:a=>'圣光 '+a.charges+'/'+a.template.passive.limit,
  passive:{name:'圣光积蓄',icon:'art/squad/lia/icons/charge.png',period:5,limit:3,damage:1.6,range:1.3},
  ai:{aggression:1,protection:1.4,chase:1,survival:1,skillReserve:1,independence:1,formation:1,
    sense:183,leash:243,returnRange:42,guardRange:65,lowHp:.30,allyCritical:.38,think:.18,targetStick:1.0,
    rangedGap:65,beamThreshold:1.9,formationOffset:31,hazardMargin:10},
  bonuses:{leader:{defense:0}},
  skills:{
    holySlash:{name:'圣剑挥斩',icon:'art/squad/lia/icons/slash.png',kind:'holySlash',aim:'direction',shape:'sector',range:42,angle:1.85,damage:25,cooldown:.8,windup:.12,recovery:.23,move:.16,fx:'holySlash',commitOnRelease:true,cadenceFromStart:true},
    holyRise:{name:'圣光升龙斩',icon:'art/squad/lia/icons/rise.png',kind:'holyRise',aim:'lock',castRange:128,damage:55,breakPower:1,status:{airborne:.8},cooldown:8,windup:.08,recovery:.32,move:0,fx:'holyRise',commitOnRelease:true},
    holyBeam:{name:'圣光解放',icon:'art/squad/lia/icons/beam.png',kind:'holyBeam',aim:'direction',shape:'rect',range:190,width:27,damage:15,pulses:6,period:.2,duration:1.2,cooldown:15,windup:.32,recovery:1.38,move:0,interrupt:false,fx:'holyBeam',commitOnRelease:true}
  },
  decide:decideLia,
  onTick(s,a,dt){
    const p=a.template.passive;
    if(a.charges>=p.limit){a.chargeTime=0;return;}
    a.chargeTime+=dt;
    if(a.chargeTime+1e-8>=p.period){a.chargeTime-=p.period;a.charges++;s.core.emit('charge',{actor:a});}
  }
};
const face={front:[0,1],back:[0,-1],left:[-1,0],right:[1,0]};
export function landing(core,a,target){
  if(!target||target.hp<=0||!core.actors.has(target)||target.faction===a.faction)return null;
  const max=a.template.skills[a.bindings.rise].castRange;
  if(distance(a,target)>max||!core.clear(a,target))return null;
  const dir=face[target.facing],fallback=unit(target,a);
  const start=dir?Math.atan2(dir[1],dir[0]):Math.atan2(fallback.y,fallback.x);
  const gap=a.radius+target.radius+3;
  for(const angle of [0,.36,-.36,.72,-.72,1.08,-1.08,1.48,-1.48]){
    const p={x:target.x+Math.cos(start+angle)*gap,y:target.y+Math.sin(start+angle)*gap};
    if(distance(a,p)>max||!clearWalk(core.world,a,p,a.nav?.padding??0)||!core.clear(p,target))continue;
    if([...core.actors].some(o=>o!==a&&o.hp>0&&(distance(p,o)<o.radius+a.radius ||
        (distance(a,o)>o.radius+a.radius&&circleHit(a,p,o,o.radius+a.radius-.25)!==Infinity))))continue;
    return p;
  }
  return null;
}
export function beamArea(core,a,u,spec){
  const end={x:a.x+u.x*spec.range,y:a.y+u.y*spec.range};
  const at=wallHit(core.world,a,end);
  return {...spec,range:spec.range*Math.min(1,at)};
}
function rise({combat,actor,action,hit,effect}){
  const p=landing(combat,actor,action.target);
  if(!p)return false;
  const from={x:actor.x,y:actor.y};Object.assign(actor,p);action.u=unit(actor,action.target);
  actor.aim=action.u;actor.facing=direction(action.u.x,action.u.y);effect.u=action.u;effect.origin={x:action.target.x,y:action.target.y};effect.from=from;
  combat.emit('blink',{actor,from,to:p});combat.strike(actor,action.target,hit);
}
rise.canStart=(core,a,request)=>!!landing(core,a,request.target);
export const squadBehaviors={
  holySlash({actor,combat,hit,effect,action}){
    const charged=actor.charges>0,passive=actor.template.passive;
    if(charged){actor.charges--;hit.damage*=passive.damage;hit.range*=passive.range;}
    actor.swing=(actor.swing??0)^1;effect.variant=actor.swing;effect.charged=charged;effect.spec=hit;
    action.variant=actor.swing;action.charged=charged;
    combat.area(actor,actor,action.u,hit);
  },
  holyRise:rise,
  holyBeam({actor,combat,action,effect,hit}){
    action.beam={origin:{x:actor.x,y:actor.y},count:0,hit};effect.spec=beamArea(combat,actor,action.u,hit);
  }
};
export function pulseBeam(combat,actor,action){
  const channel=action.beam;if(!channel)return;
  const spec=channel.hit;
  while(channel.count<spec.pulses&&action.age-action.spec.windup+1e-8>=channel.count*spec.period){
    if(actor.action!==action||actor.hp<=0)break;
    const area=beamArea(combat,channel.origin,action.u,spec);
    combat.area(actor,channel.origin,action.u,area);channel.count++;
    combat.emit('beamPulse',{actor,origin:channel.origin,u:action.u,spec:area,index:channel.count});
  }
}
squadBehaviors.holyBeam.tick=pulseBeam;
export function bestBeam(s,a,candidates,origin=a,required=null){
  const spec=a.template.skills[a.bindings.beam],directions=candidates.map(t=>unit(origin,t));
  for(const t of candidates){
    const d=distance(origin,t),pad=spec.width/2+(t.radius||0);
    if(d<=pad)continue;
    const center=Math.atan2(t.y-origin.y,t.x-origin.x),half=Math.asin(pad/d);
    for(const angle of [center-half+1e-6,center+half-1e-6])directions.push({x:Math.cos(angle),y:Math.sin(angle)});
  }
  for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
    const b=candidates[i],c=candidates[j];directions.push(unit(origin,{x:(b.x+c.x)/2,y:(b.y+c.y)/2}));
  }
  let best={score:0,u:a.aim};
  for(const u of directions){
    const area=beamArea(s.core,origin,u,spec);
    if(required&&(!shapeHit(area,origin,u,required)||!s.core.clear(origin,required)))continue;
    let score=0;
    for(const t of candidates)if(shapeHit(area,origin,u,t)&&s.core.clear(origin,t))score+=t.type==='heavy'&&t.hp>spec.damage*3?2.05:Math.min(1,t.hp/spec.damage);
    if(score>best.score)best={score,u};
  }
  return best;
}
function decideLia(s,a,t,near){
  const cfg=a.cfg,dist=distance(a,t),ownLow=a.hp/a.stats.hp<cfg.lowHp;
  if(a.auto.rise&&!s.reserved(a,'rise')&&!a.cooldowns.holyRise &&
     ((t.state==='windup'&&armorLevel(t)<=a.template.skills[a.bindings.rise].breakPower)||(t.def?.behavior==='ranged'&&dist>cfg.rangedGap)) &&
     (!ownLow||distance(t,s.leader)<60)){
    if(s.cast(a,'rise',{target:t,point:t}))return true;
  }
  // Read the same locked impact circle as the enemy. Escaping a heavy wind-up can be worth more than a full channel.
  const danger=near.find(e=>e.state==='windup'&&e.lock?.center&&e.def?.blastRadius
    &&distance(a,e.lock.center)<e.def.blastRadius+cfg.hazardMargin);
  if(danger){
    const center=danger.lock.center,angle=Math.atan2(a.y-center.y,a.x-center.x);
    for(const offset of [0,.72,-.72,1.35,-1.35]){
      const radius=danger.def.blastRadius+cfg.hazardMargin+4;
      const escape={x:center.x+Math.cos(angle+offset)*radius,y:center.y+Math.sin(angle+offset)*radius};
      if(clearWalk(s.core.world,a,escape,a.nav.padding)&&s.sim.free(escape,{targetRadius:a.radius,padding:a.nav.padding})){
        a.goal=escape;return true;
      }
    }
  }
  if(a.auto.beam&&!s.reserved(a,'beam')&&!a.cooldowns.holyBeam){
    const required=['focus','attack'].includes(a.order.kind)?t:null;
    const beam=bestBeam(s,a,near,a,required);
    if(beam.score>=cfg.beamThreshold*cfg.skillReserve&&s.cast(a,'beam',{point:{x:a.x+beam.u.x*160,y:a.y+beam.u.y*160}}))return true;
    if(near.length>1 && a.order.kind!=='guard'){
      const u=unit(a,t);
      for(const side of [-1,1]){
        const p={x:a.x-u.y*side*24,y:a.y+u.x*side*24};
        if(clearWalk(s.core.world,a,p,0)&&distance(p,s.leader)<cfg.leash&&bestBeam(s,a,near,p,required).score>Math.max(beam.score+.5,cfg.beamThreshold)){
          a.goal=p;return true;
        }
      }
    }
  }
  const swing=a.template.skills[a.bindings.primary];
  if(dist<=swing.range*(a.charges?a.template.passive.range:1)+t.radius-2&&s.core.clear(a,t)){
    a.goal=null;if(a.auto.primary&&!s.reserved(a,'primary'))s.cast(a,'primary',{point:t});return true;
  }
  return false;
}

lia.behaviors=squadBehaviors;
