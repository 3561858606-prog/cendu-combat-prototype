import {Combat,initialize,configure,FixedClock} from './core.js';
import {heroBase,starter,items,rules,statuses} from './catalog.js';
import {pose} from './poses.js';
import {EnemySystem} from '../enemies/simulation.js';
import {loadArt,battlefieldArt} from '../enemies/art.js';
import {unit,direction,distance} from '../enemies/geometry.js';
import {loadHeroArt,BattleView} from './view.js';
import {BattlePanel} from './panel.js';

export async function createBattle(world,renderer,player,flash,seed){
  const [machines,hero]=await Promise.all([loadArt(),loadHeroArt()]);
  return new BattleSession(world,renderer,player,flash,machines,hero,seed);
}
class BattleSession {
  constructor(world,renderer,p,flash,machines,hero,seed){
    this.seed=seed!==null&&Number.isFinite(Number(seed))?Number(seed)>>>0:Math.floor(Math.random()*4294967296);
    Object.assign(this,{world,renderer,p,flash,machines,hero,clock:new FixedClock(),queue:[],held:false,pointer:null,chart:false});
    this.view=new BattleView(this);
    this.panel=new BattlePanel(this);
    this.reset(starter);
  }
  reset(gear=this.p.gear){
    this.clearInput();this.clock.remainder=0;this.kills=0;this.steps=0;this.failed=false;
    const p=this.p;p.id='cendu';p.faction='party';p.facing='front';p.walking=false;p.stride=0;
    initialize(p,heroBase,gear);this.view.reset();
    let state=this.seed;
    const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
    const sim=this.sim=new EnemySystem(this.world,this.machines.catalog,this.machines.atlas,{random});
    const core=this.core=new Combat(this.world,(type,e)=>this.event(type,e));
    core.move=(a,dx,dy)=>this.move(a,dx,dy);
    core.muzzle=(actor,k)=>{
      const reach=items[actor.gear.weapon]?.wield?.muzzle;
      if(actor!==p||!reach)return actor;
      const h=pose(p,this.core.time*1000,this.hero.atlas).hand;
      const joint={x:h.x,y:h.y+rules.bulletHeight};
      if(distance(joint,k.point)>1)k.u=unit(joint,k.point);
      return {x:joint.x+k.u.x*reach,y:joint.y+k.u.y*reach};
    };
    core.add(p);p.hurt=(damage,source)=>core.strike(source,p,{damage});sim.register(p);
    sim.onSpawn=e=>{
      initialize(e,{hp:e.def.hp,radius:e.radius,speed:e.def.speed});
      e.reactionArmor=()=>e.def.behavior==='slam'&&['windup','attack'].includes(e.state)?2:0;
      core.add(e);
    };
    sim.moveScale=e=>e.effects?.slow?statuses.slow.speed:1;
    sim.resolveHit=(source,e,amount)=>core.strike(source,e,{damage:amount}).hit;
    this.enemyArt=battlefieldArt(sim,this.machines);
    for(const f of this.world.points('EnemyStart')){
      const z=sim.spawner.zones.find(z=>z.point.p.key===f.p.encounter);
      if(z&&sim.free(f,this.machines.catalog.types[f.p.enemyType])){
        sim.add(f.p.enemyType,{x:f.x,y:f.y},z);z.sequence++;
      }
    }
    this.panel.reset();
  }
  move(a,dx,dy){
    // Sliding by axis keeps the map's existing foot shape. Substeps also protect unit-to-unit impacts.
    const parts=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/4));
    for(let i=0;i<parts;i++){
      const pad=a.def?.padding??0;
      if(dx)this.sim.moveBody(a,dx/parts,0,pad,a.radius);
      if(dy)this.sim.moveBody(a,0,dy/parts,pad,a.radius);
    }
  }
  event(type,e){
    if(type==='hit'&&e.target.def){
      this.sim.react(e.target,e.source,e.interrupt);
      if(e.killed){this.kills++;if(this.p.marked===e.target)this.p.marked=null;}
    }
    this.view.event(type,e);
    this.world.emit('combat:'+type,e);
  }
  equip(slot,id){
    const ok=configure(this.p,{...this.p.gear,[slot]:id});
    if(ok){this.clearInput();this.world.emit('combat:equip',{actor:this.p,slot,id});}
    return ok;
  }
  get paused(){return this.chart||this.panel.open||this.failed||document.hidden;}
  clearInput(){this.queue.length=0;this.held=false;this.onClear?.();}
  aimPoint(){
    const c=this.renderer;
    if(!this.pointer)return {x:this.p.x+this.p.aim.x*100,y:this.p.y+this.p.aim.y*100};
    const box=c.canvas.getBoundingClientRect();
    return {x:Math.round(c.camera.x)+(this.pointer.x-box.left)*c.canvas.width/box.width,
      y:Math.round(c.camera.y)+(this.pointer.y-box.top)*c.canvas.height/box.height+rules.bulletHeight};
  }
  request(binding){if(!this.paused&&this.p.hp>0)this.queue.push(binding);}
  cast(binding,point,movement){
    const p=this.p,id=p.bindings[binding];if(!id)return false;
    const target=this.core.opponents(p).filter(t=>distance(point,t)<=t.radius+18).sort((a,b)=>distance(point,a)-distance(point,b))[0]||p.marked;
    if(binding==='dash'&&movement)point={x:p.x+movement.x*100,y:p.y+movement.y*100};
    return this.core.use(p,binding,{point,target});
  }
  tick(dt,dx,dy,sprint){
    const p=this.p,moving=Math.hypot(dx,dy),movement=moving?{x:dx/Math.max(1,moving),y:dy/Math.max(1,moving)}:null;
    if(this.paused)return;
    this.clock.advance(dt,step=>{
      if(this.failed)return;
      const point=this.aimPoint(),u=unit(p,point);
      if(u.x||u.y)p.aim=u;
      for(const binding of this.queue.splice(0))this.cast(binding,point,movement);
      if(this.held)this.cast('primary',point);
      const x=p.x,y=p.y;
      if(movement){
        const speed=p.stats.speed*(sprint?p.stats.sprint:1)*this.core.speed(p);
        this.move(p,movement.x*speed*step,movement.y*speed*step);
      }
      p.walking=distance({x,y},p)>.01;p.stride+=distance({x,y},p);
      if(p.hp>0){
        const face=p.dash?.u||p.action?.u||(this.pointer?p.aim:movement);
        if(face)p.facing=direction(face.x,face.y);
      }
      this.core.tick(step);
      const r=this.renderer;r.follow(p,step);
      this.sim.tick(step,{...r.camera,w:r.canvas.width,h:r.canvas.height},p.hp>0?[p]:[]);
      for(const a of this.core.actors)if(a.finished)this.core.actors.delete(a);
      this.steps++;this.view.tick(step);
      if(p.hp<=0&&p.deadTime>=rules.deathTime){this.failed=true;this.clearInput();this.panel.fail();}
    });
  }
  training(){
    const z=this.sim.spawner.zones.find(z=>z.point.name==='广场演练')||this.sim.spawner.zones[0];
    if(!z)return;
    const spot=z.point,point=this.sim.gridPoint({x:spot.x+spot.w*.33,y:spot.y+spot.h*.55},0);
    if(!point)return;
    Object.assign(this.p,point);this.reset(this.p.gear);
    const sim=this.sim,zone=sim.spawner.zones.find(s=>s.point===spot);
    for(const [i,type] of ['hound','drone','heavy'].entries()){
      const def=sim.catalog.types[type];
      for(let n=0;n<48;n++){
        const angle=[-.2,-1.05,.8][i]+n*.32,r=[68,120,90][i]+Math.floor(n/12)*12;
        const pos={x:point.x+Math.cos(angle)*r,y:point.y+Math.sin(angle)*r};
        if(sim.free(pos,def)&&sim.spawner.allowed(pos,def.padding)&&sim.visible(point,pos)&&sim.hasExit(pos,def.padding)){
          sim.add(type,pos,zone);break;
        }
      }
    }
    this.renderer.follow(this.p,0,true);this.flash('演练开始 · '+spot.name);
  }
  restart(){
    Object.assign(this.p,this.respawnPoint?.()||this.world.spawn);this.reset(this.p.gear);
    this.renderer.follow(this.p,0,true);this.flash('已重整装备');this.renderer.canvas.focus();
  }
  collect(ctx,sorted,view){this.enemyArt.collect(ctx,sorted,view);this.view.collect(ctx,sorted);}
  drawHero(ctx){this.view.hero(ctx);}
  overlay(ctx){this.view.overlay(ctx);}
}
