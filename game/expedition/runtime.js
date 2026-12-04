import {ExpeditionStore} from './store.js';
import {lootPool,gearCatalog} from './gear.js';
import {createRoute,startStage,tickStage,finishStage,missions,canExtract,canChallenge,randomStream,shuffle} from './routes.js';
import {captureBattle,restoreBattle} from './snapshot.js';
import {EVENT_TYPES,createEvent,chooseEvent,tickEvent,eventMarks,eventHint,drawEventField} from './challenges.js';
import {offerModifiers,applyModifiers} from './modifiers.js';
import {ExpeditionPanel} from './ui.js';
import {beginOperation,operationMarks,interactOperation,tickOperation,operationHint,drawOperation} from './operations.js';
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const colors={guard:'#ff9c8e',operation:'#e6d586',objective:'#ffcc76',event:'#a9beff',rest:'#9cf2c7',extract:'#8bf3eb',boss:'#ff8a95',box:'#f7dfa1',drop:'#ffd96c'};
const glyph={guard:'×',operation:'◎',objective:'◆',event:'?',rest:'+',extract:'↑',boss:'!',box:'▣',drop:'◇'};
export class Expedition {
  constructor(battle,survey,seed){
    this.b=battle;this.survey=survey;this.seed=seed;this.store=new ExpeditionStore();
    this.screen='camp';this.route=null;this.running=false;battle.expedition=this;
    this.store.captureWorld=()=>this.running?this.capture():undefined;
    this.ui=new ExpeditionPanel(this);
    battle.world.addEventListener('enemy:drop',e=>{if(this.running)this.onDrop(e.detail);});
    survey.expeditionMarks=()=>this.running?this.markers():[];
    this.ui.show('camp');
    survey.expeditionPath=()=>this.running?this.path():[];
  }
  get paused(){return !!this.screen||!this.running;}
  get run(){return this.store.state.run;}
  capture(){return {version:1,route:structuredClone(this.route),battle:captureBattle(this.b)};}
  save(){
    if(!this.running)return true;
    if(this.persistenceBlocked)return false;
    const b=this.b,newRecords=this.discoveries;
    const ok=this.check(this.store.mutateRun((run,profile)=>{
      const prefs=profile.commands??={auto:{}};
      for(const a of b.party.members)prefs.auto[a.id]={...a.auto};
      prefs.formation=b.party.formation;
      for(const key of newRecords)if(!profile.discovered.includes(key))profile.discovered.push(key);
    }));
    if(!ok)this.ui.show('storage');
    return ok;
  }
  check(ok){if(!ok){this.error=this.store.error||'操作未完成';this.b.flash(this.error);}return ok;}
  syncGear(){this.store.apply(this.b.p);applyModifiers(this.b,this.route?.mods||[]);this.b.panel.sync();}
  start(roster,selectedSeed){
    if(this.run)return false;
    const seed=selectedSeed??(this.seed==null?crypto.getRandomValues(new Uint32Array(1))[0]:Number(this.seed)>>>0);
    return this.check(this.store.start(seed,roster))&&this.enter();
  }
  enter(){
    try{return this.loadRun();}
    catch(error){
      this.running=false;this.error='无法恢复远征 · '+error.message;
      this.ui.show('camp');return false;
    }
  }
  loadRun(){
    const b=this.b,run=this.run;if(!run)return false;
    this.running=false;this.persistenceBlocked=false;this.error='';this.activeId=run.id;this.discoveries=new Set();this.guide=null;
    Object.assign(b.p,{x:b.world.spawn.x,y:b.world.spawn.y});b.seed=run.seed;b.includeLia=false;b.reset(this.store.loadout());
    if(!b.party.setRoster(run.roster))throw Error('出战角色没有合法站位');
    const prefs=this.store.state.profile.commands;
    if(prefs){for(const a of b.party.members)Object.assign(a.auto,prefs.auto[a.id]);b.formation=b.party.formation=prefs.formation;}
    for(const a of b.party.members)this.discoveries.add(a.template.name);
    b.squadPanel.root.hidden=!b.party.members.length;b.squadPanel.rebuild();
    const saved=run.world;
    if(saved&&saved.version!==1)throw Error('远征地图记录版本不受支持');
    this.route=saved?structuredClone(saved.route):createRoute(run.seed,b.world.anchors,b.world.points('Loot'),p=>b.sim.gridPoint(p,0));
    const r=this.route;
    if(!saved){
      r.events=r.events.map(e=>createEvent(e.id,e.type,e.point,e.seed));
      const random=randomStream(run.seed^0x4321);
      for(const z of b.sim.spawner.zones){z.roster=shuffle(['hound','drone','heavy','hound','drone'],random).slice(0,3);z.quota=2+Math.floor(random()*2);}
      r.spawnCaps=b.sim.spawner.zones.map(z=>z.sequence+z.quota*2);
      r.boxes.forEach((box,i)=>{box.options=i?shuffle(lootPool,random).slice(0,3):shuffle(['reflector','coupler','capacitor'],random);});
    }
    this.syncGear();if(saved){restoreBattle(b,saved.battle);this.syncGear();}
    this.running=true;this.saveIn=5;this.markIn=0;this.markerCache=null;this.ui.show('');b.renderer.follow(b.p,0,true);
    this.survey.opened=new Set(r.boxes.filter(x=>x.opened).map(x=>b.world.points('Loot')[r.boxes.indexOf(x)]?.p.key));
    if(!saved&&!this.save())this.ui.show('storage');
    if(r.pending.length&&b.p.hp>0)this.ui.show('mods');return true;
  }
  saveExit(){if(!this.save())return;this.running=false;this.b.clearInput();this.ui.show('camp');}
  settle(outcome){
    if(!this.running||this.persistenceBlocked||this.run?.id!==this.activeId)return false;
    const r=this.route;
    if(outcome==='victory'&&r.boss.state!=='defeated'||outcome==='extract'&&!canExtract(r))return false;
    if(!this.save()){this.ui.show('storage');return false;}
    const details={completed:r.completed,elapsed:r.elapsed,kills:this.b.kills,events:r.events.filter(e=>e.status==='complete').length,mods:r.mods};
    if(!this.check(this.store.settle(outcome,this.activeId,details))){this.ui.show('storage');return false;}
    this.running=false;this.b.clearInput();this.ui.show('report');return true;
  }
  spawn(types,point){
    const b=this.b,sim=b.sim,ids=[];
    for(const [i,type] of types.entries()){
      const base=({eliteHound:'hound',eliteDrone:'drone',eliteHeavy:'heavy',securityBoss:'heavy',repairDrone:'drone'})[type]||type;
      const def=sim.catalog.types[base],start=i*1.97+this.run.seed%16;
      for(let j=0;j<72;j++){
        const angle=start+j*2.39996,r=60+(j%5)*17;
        const at=sim.gridPoint({x:point.x+Math.cos(angle)*r,y:point.y+Math.sin(angle)*r},def.padding);
        if(!at||!sim.free(at,def)||!sim.hasExit(at,def.padding)||gap(at,b.p)<34)continue;
        if(!sim.visible(at,point)&&!b.world.findPath(at.x,at.y,point.x,point.y,def.padding).length)continue;
        const e=type===base?sim.add(type,at):sim.addVariant(type,at);ids.push(e.id);break;
      }
    }
    return ids;
  }
  onDrop(d){
    const r=this.route,actor=this.b.sim.enemies.find(e=>e.id===d.id),key='drop-'+d.id;
    if(this.run.claims.includes(key)||r.drops.some(v=>v.id===key))return;
    const random=randomStream(this.run.seed^Math.imul(d.id,1597334677)),variant=actor?.variant;
    const gear=variant==='securityBoss'?['reflector','relayScope','aftershock'][Math.floor(random()*3)]:
      (variant?.startsWith('elite')||random()<.32)?lootPool[Math.floor(random()*lootPool.length)]:null;
    if(actor)this.discoveries.add(actor.def.name);
    r.drops.push({id:key,x:d.x,y:d.y,gear,materials:variant==='securityBoss'?18:variant?.startsWith('elite')?5:1,supply:variant?5:2});
    if(variant==='securityBoss'){Object.assign(r.boss,{state:'defeated',x:d.x,y:d.y,reward:key});r.tracked='boss';}
    this.markerCache=null;
  }
  pickup(d){
    const ok=this.award(d.id,{equipment:d.gear?[d.gear]:[],materials:d.materials,supply:d.supply});
    if(ok){this.b.flash((d.gear?gearCatalog[d.gear].name+' · ':'')+'材料 +'+d.materials+' · 补给 +'+d.supply);this.markerCache=null;}
    return ok;
  }
  award(key,prize){
    if(this.run.claims.includes(key))return true;
    const r=this.route,previous=r.pending.length,oldIntel=r.intel;
    const fallback=prize.modPick&&!this.draft(key,!!prize.experimental)?3:0;
    if(prize.intel)r.intel=true;
    const spec={equipment:prize.equipment||[],supply:prize.supply??prize.supplies??0,materials:(prize.materials||0)+fallback};
    if(this.check(this.store.reward(key,spec)))return true;
    r.pending.length=previous;r.intel=oldIntel;this.ui.show('storage');return false;
  }
  draft(source,experimental=false){
    let hash=this.run.seed;for(const ch of source)hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
    const offered=offerModifiers(this.route.mods,hash,this.run.roster,this.store.loadout(),3,experimental);
    if(!offered.length)return false;
    this.route.pending.push({source,options:offered});return true;
  }
  takeMod(id){
    const r=this.route,p=r.pending[0];if(!p?.options.includes(id)||r.mods.includes(id))return false;
    r.pending.shift();r.mods.push(id);this.syncGear();
    if(!this.save()){this.ui.show('storage');return false;}
    this.ui.show(r.pending.length?'mods':'');return true;
  }
  eventContext(){return {battle:this.b,reward:(k,p)=>this.award(k,p),revive:e=>this.revive(e)};}
  revive(p){return this.b.party.rest({kind:'Rest',p:{useX:p.x,useY:p.y,radius:68}});}
  safe(point){return !this.b.core.opponents(this.b.p).some(e=>gap(e,point)<105);}
  service(site,action){
    if(!this.running||gap(this.b.p,site)>50||!this.safe(site))return false;
    if(action==='revive'){
      if(site.revive<1||!this.revive(site))return false;site.revive--;
    }else{
      if(site.service<1)return false;
      const price=action==='mod'?6:0;if(this.run.supply<price)return false;
      if(action==='mod'){if(!this.draft(site.id))return false;}
      else if(action==='heal'){
        for(const a of [this.b.p,...this.b.party.members])if(a.hp>0){this.b.core.heal(a,a.stats.hp*.58);for(const [key,g] of Object.entries(a.grants))a.pools[key]=g.max;}
      }else return false;
      site.service--;
      if(!this.check(this.store.mutateRun(run=>{run.supply-=price;}))){this.ui.show('storage');return false;}
    }
    if(!this.save()){this.ui.show('storage');return false;}
    this.ui.show(this.route.pending.length?'mods':'');return true;
  }
  box(box,def){
    if(box.opened||!box.options.includes(def)||gap(box,this.b.p)>50)return false;
    box.opened=true;
    if(!this.award(box.id,{equipment:[def],supply:3})){box.opened=false;return false;}
    this.survey.opened.add(this.b.world.points('Loot')[this.route.boxes.indexOf(box)]?.p.key);
    this.route.tracked='main';this.markerCache=null;
    this.ui.selected=this.run.loot.at(-1).uid;this.ui.show('bag');return true;
  }
  marks(){
    const r=this.route;if(!r||!this.run)return [];
    const marks=[];
    const add=(kind,id,point,label,data)=>marks.push({x:point.x,y:point.y,kind,id,label,data,color:colors[kind],glyph:glyph[kind]});
    const t=r.tasks[r.completed];
    if(t){
      const active=t.status==='active'&&t.operation&&!t.operation.ready;
      if(active){
        for(const op of operationMarks(t))add('operation',op.id,op,op.label,t);
        if(t.foes.some(id=>this.alive(id)))add('objective','main',t.stops[t.stage],'清除行动起点护卫',t);
      }else{
        const finished=t.operation?.stage===t.stage&&t.operation.ready,foes=t.foes.some(id=>this.alive(id));
        const p=finished&&!foes?t.operation.end:t.stops[t.stage];
        add('objective','main',p,(t.status==='collect'?'交接任务记录':finished?'清除行动起点护卫':missions[t.type].steps[t.stage])+(p.district?' · '+p.district:''),t);
      }
    }
    if(t?.status==='active')for(const id of t.foes){
      const e=this.b.sim.enemies.find(v=>v.id===id&&v.hp>0);
      if(e)add('guard','guard-'+id,e,'目标护卫 · '+e.def.name,e);
    }
    for(const box of r.boxes)if(!box.opened)add('box',box.id,box,box.label,box);
    for(const d of r.drops)if(!this.run.claims.includes(d.id)&&d.id!==r.boss.reward)add('drop',d.id,d,d.gear?gearCatalog[d.gear].name:'回收零件',d);
    for(const rest of r.rest)if(rest.service||rest.revive)add('rest',rest.id,rest,rest.label,rest);
    for(const e of r.events){
      if(e.status==='complete'||e.status==='failed')continue;
      add('event',e.id,e,EVENT_TYPES[e.type].name,e);
      for(const [i,p] of eventMarks(e).entries())add('event',e.id+'-'+i,p,p.label,e);
    }
    if(canExtract(r))add('extract','extract',r.extraction,'港务撤离点',null);
    if(r.boss.state!=='locked'||r.intel)add('boss','boss',r.boss,r.boss.state==='defeated'?'回收安保核心并撤离':'中央安保机 · 七号试验场',r.boss);
    return marks;
  }
  markers(){return this.markerCache??=this.marks();}
  focusMark(){
    const marks=this.markers(),id=this.route.tracked;
    return marks.find(m=>m.id===id)||marks.find(m=>m.kind==='operation'||m.kind==='objective'||m.kind==='boss');
  }
  path(){
    const b=this.b,mark=this.focusMark();
    if(!mark)return [];
    if(this.guide?.id===mark.id&&gap(this.guide,b.p)<60&&gap(this.guide.end,mark)<32)return this.guide.points;
    const from=b.sim.gridPoint(b.p,0,true),to=b.sim.gridPoint(mark,0);
    const points=from&&to?b.world.findPath(from.x,from.y,to.x,to.y,0):[];
    const corners=points.filter((p,i)=>!i||i===points.length-1||points[i-1].x!==points[i+1].x&&points[i-1].y!==points[i+1].y);
    this.guide={x:b.p.x,y:b.p.y,id:mark.id,end:{x:mark.x,y:mark.y},points:corners};
    return corners;
  }
  nearest(){return this.markers().filter(m=>m.kind!=='guard'&&gap(m,this.b.p)<39).sort((a,b)=>gap(a,this.b.p)-gap(b,this.b.p))[0];}
  track(id){this.route.tracked=id;this.ui.show('');}
  nearby(){return this.markers().filter(m=>m.kind!=='guard'&&gap(m,this.b.p)<39).sort((a,b)=>gap(a,this.b.p)-gap(b,this.b.p));}
  interact(mark){
    if(!mark&&!this.paused){const options=this.nearby();if(options.length>1){this.ui.nearOptions=options;this.ui.show('nearby');return true;}mark=options[0];}
    if(!mark||this.paused||gap(mark,this.b.p)>=40||!this.b.p.hp)return false;
    const r=this.route,b=this.b;this.ui.target=mark.data;
    if(mark.kind==='operation'){
      const ok=interactOperation(mark.data,mark.id,this.opContext());
      this.markerCache=null;
      if(ok){r.tracked='operations';this.save();}
      b.flash(operationHint(mark.data));return ok;
    }
    if(mark.kind==='drop')return this.pickup(mark.data);
    if(mark.kind==='box'||mark.kind==='rest'||mark.kind==='event')this.ui.show(mark.kind);
    if(mark.kind==='extract')this.ui.show('extract');
    if(mark.kind==='boss'){
      if(r.boss.state==='defeated'){const reward=r.drops.find(d=>d.id===r.boss.reward);if(!reward||this.pickup(reward))this.settle('victory');}
      else if(canChallenge(r))this.ui.show('boss');else b.flash(r.boss.state==='locked'?'完成两项主目标后解锁':'安保机已上线，留意地面预警');
    }
    if(mark.kind==='objective'){
      const t=r.tasks[r.completed];
      if(t.status==='ready')this.ui.show('objective');
      else if(t.status==='active')b.flash(this.taskText());
      else if(t.status==='collect'){
        const source='objective-'+r.completed+'-'+t.stage,result=finishStage(r);
        if(result){
          r.tracked=r.completed===2?'boss':'main';
          this.award(source,{materials:result==='objective'?7:3,supply:4,modPick:1});
          b.flash(result==='objective'?(r.completed===1?'第一项目标已完成 · 港务撤离点开放':'两项目标已完成 · 首领开放'):'现场记录已回收');
          if(r.pending.length)this.ui.show('mods');
        }
      }
    }
    this.markerCache=null;return true;
  }
  opContext(){return {battle:this.b,reward:(key,prize)=>this.award(key,prize),spawn:(types,p)=>this.spawn(types,p)};}
  activateObjective(mode='mapped'){
    const r=this.route;
    const t=r.tasks[r.completed];
    if(!beginOperation(t,r.seed,this.opContext(),mode)){this.b.flash('此路线无有效通路');return;}
    if(!startStage(r,r.completed,(types,p)=>this.spawn(types,p))){this.b.flash('附近无法布置敌人，移动几步后重试');return;}
    r.tracked='operations';this.markerCache=null;this.ui.show('');this.save();
  }
  activateBoss(){
    const boss=this.route.boss;if(!canChallenge(this.route))return false;
    const [id]=this.spawn(['securityBoss'],boss);if(!id){this.b.flash('此处没有合法站位');return false;}
    this.discoveries.add('中央安保机');Object.assign(boss,{id,state:'active'});this.ui.show('');this.save();return true;
  }
  choose(e,id){
    if(!chooseEvent(e,id,this.eventContext()))return false;
    this.discoveries.add(EVENT_TYPES[e.type].name);
    this.markerCache=null;if(!this.save()){this.ui.show('storage');return false;}
    this.ui.show(this.route.pending.length?'mods':'');this.b.flash(eventHint(e));return true;
  }
  taskText(){
    const r=this.route,t=r.tasks[r.completed];if(!t)return r.boss.state==='defeated'?'回收安保核心，结算战利品':'前往七号试验场，或返回港务站撤离';
    const spec=missions[t.type],p=t.stops[t.stage];
    if(t.status==='collect')return '前往交接标记，按 F 回收任务记录';
    if(t.status==='active'&&t.operation&&!t.operation.ready)return operationHint(t);
    if(t.status==='active')return '清除护卫 '+t.foes.filter(id=>this.alive(id)).length+' 台'+(t.type==='uplink'?' · 阵列校准 '+Math.floor(t.progress)+'/'+spec.scan+' 秒':'');
    return spec.steps[t.stage]+' · '+p.district;
  }
  alive(id){return this.b.sim.enemies.some(e=>e.id===id&&e.hp>0);}
  tick(dt){
    const r=this.route;if(!this.running)return;
    r.elapsed+=dt;this.markIn-=dt;
    if(this.markIn<=0){this.markerCache=null;this.markIn=.18;}
    for(const [i,z] of this.b.sim.spawner.zones.entries())if(z.sequence>=r.spawnCaps[i])z.quota=0;
    if(!this.b.p.hp)return;
    const t=r.tasks[r.completed];
    const field=t?.status==='active'&&t.operation;
    if(field&&tickOperation(t,dt,this.opContext()))t.progress=missions[t.type].scan;
    if((!field||field.ready)&&tickStage(r,dt,id=>this.alive(id),t?gap(t.stops[t.stage],this.b.p)<72:false)){
      this.markerCache=null;this.b.flash('现场已安全 · 返回目标标记按 F 回收');
    }
    for(const e of r.events)if(e.status==='active'&&tickEvent(e,dt,this.eventContext())){
      this.b.flash(eventHint(e));this.markerCache=null;this.save();
    }
    if(this.b.steps%60===0){
      for(const e of this.b.sim.enemies)if(e.hp>0&&gap(e,this.b.p)<190)this.discoveries.add(e.def.name);
    }
    if(r.pending.length&&!this.screen)this.ui.show('mods');
    if((this.saveIn-=dt)<=0){this.saveIn=5;if(!this.save())this.ui.show('storage');}
  }
  draw(ctx){
    if(!this.running)return;
    const {camera,canvas}=this.b.renderer;ctx.save();ctx.font='bold 10px system-ui';ctx.textAlign='center';
    for(const m of this.markers()){
      if(m.x<camera.x-24||m.y<camera.y-24||m.x>camera.x+canvas.width+24||m.y>camera.y+canvas.height+24)continue;
      ctx.fillStyle='#10202ee8';ctx.strokeStyle=m.color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(m.x,m.y-8,7,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=m.color;ctx.fillText(m.glyph,m.x,m.y-5);
    }
    for(const e of this.route.events)drawEventField(ctx,e);drawOperation(ctx,this.route.tasks[this.route.completed]);ctx.restore();
  }
}
