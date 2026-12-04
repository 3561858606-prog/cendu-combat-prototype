// Each deck is shuffled independently. Adding a reward does not move the map objectives.
export function randomStream(seed) {
  let state=seed>>>0;
  return () => ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
export function shuffle(array,random) {
  const result=[...array];
  for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
export const missions={
  cipher:{name:'夺回街区密钥',steps:['定位截获信号','截停密钥护卫'],waves:[['drone','hound','drone'],['eliteDrone','hound','heavy']],scan:12},
  salvage:{name:'回收失联机芯',steps:['搜索坠落点','拆除回收锁'],waves:[['hound','hound','drone'],['eliteHeavy','drone','hound']],scan:8},
  uplink:{name:'重启分区上行链路',steps:['校准发送阵列','接通远端接收器'],waves:[['heavy','drone','hound'],['eliteHound','drone','hound']],scan:19}
};
const sectors=['neon','industry','alley','plaza','market','market-lower'];
const junctions=['junction-west','junction-east','junction-north','junction-south','canal-bridge'];
const position=(a)=>({x:a.x,y:a.y});
export function createRoute(seed,anchors,loot,locate=p=>p) {
  const nodes=Object.fromEntries(anchors.map(a=>[a.p.key,a]));
  const random=randomStream(seed),sites=shuffle(sectors,random),names=shuffle(Object.keys(missions),random);
  const landmark=(key,dx=0,dy=0)=>{const p=nodes[key];return {...position(locate({x:p.x+dx,y:p.y+dy})||p),district:p.name};};
  const tasks=names.slice(0,2).map((type,i)=>({type,stage:0,status:'ready',progress:0,foes:[],
    stops:[landmark(sites[i*2]),landmark(sites[i*2+1])]}));
  const eventTypes=shuffle(['grid','relay','crate','repair','beacon','trial'],random);
  const eventSites=shuffle([...junctions,sites[4],sites[5]],random);
  const events=eventTypes.slice(0,4).map((type,i)=>({id:'event-'+i,type,point:landmark(eventSites[i]),seed:Math.floor(random()*4294967296)}));
  const boxes=loot.map((f,i)=>({...position(locate({x:f.x+f.w/2,y:f.y+f.h+12})||f),id:'box-'+i,label:f.name,opened:false}));
  const objectives=tasks.map(t=>t.type);
  return {version:1,seed,tasks,objectives,events,boxes,completed:0,elapsed:0,drops:[],mods:[],pending:[],tracked:'box-0',
    rest:[{id:'rest-base',...landmark('base',-64,16),label:'港务行军床',revive:1,service:1},
      {id:'rest-field',...landmark(sites[1],-48,20),label:'前线维修营地',revive:1,service:1}],
    extraction:landmark('base'),boss:{...landmark('lab'),state:'locked',id:null},intel:false,statistics:{kills:0,events:0}};
}
export const canExtract=r=>r.completed>=1;
export const canChallenge=r=>r.completed===2&&r.boss.state==='ready';
export function startStage(route,index,spawn){
  const task=route.tasks[index];
  if(index!==route.completed||!task||task.status!=='ready')return false;
  const spec=missions[task.type],point=task.stops[task.stage];
  const ids=spawn(spec.waves[task.stage],point);
  if(!ids.length)return false;
  task.foes=ids;task.status='active';task.progress=0;
  return true;
}
// Only uplinks require holding ground. Salvage needs an explicit recovery after a fight.
export function tickStage(route,dt,alive,atSite) {
  const t=route.tasks[route.completed];
  if(t?.status!=='active')return false;
  if(t.type==='uplink'&&atSite)t.progress=Math.min(missions[t.type].scan,t.progress+dt);
  if(t.foes.some(alive)||(t.type==='uplink'&&t.progress<missions[t.type].scan))return false;
  t.status='collect';return true;
}
export function finishStage(route) {
  const t=route.tasks[route.completed];
  if(t?.status!=='collect')return null;
  t.stage++;t.foes=[];t.progress=0;
  if(t.stage===t.stops.length){
    t.status='done';route.completed++;if(route.completed===2)route.boss.state='ready';
    return 'objective';
  }
  t.status='ready';return 'leg';
}
