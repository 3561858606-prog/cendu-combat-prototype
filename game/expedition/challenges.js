import {distance} from '../enemies/geometry.js';
import {placeNearby, VARIANTS, variantDef} from '../enemies/variants.js';
import {heal} from '../combat/core.js';

export const EVENT_TYPES={
  grid:{name:'电网过载',choices:[
    {id:'off',label:'断开总闸',risk:'电网立即断电。',reward:'补给 +4，安全通过。'},
    {id:'tap',label:'带电采样',risk:'每 3 秒朝黄圈放电一次，命中敌我双方 12 点；离开 140 像素中断。',reward:'完成三次采样，材料 +5、补给 +6。'}
  ]},
  relay:{name:'信号中继站',choices:[
    {id:'salvage',label:'拆卸存储器',risk:'本次中继离线。',reward:'材料 +3。'},
    {id:'link',label:'连接双终端',risk:'两台追击机接近；任一友军进入各终端白圈累计 4 秒，敌机贴近会干扰，55 秒后断线。',reward:'任选一项局内改装、材料 +3。'}
  ]},
  crate:{name:'不稳定武装箱',choices:[
    {id:'stock',label:'领取密封补给',risk:'放弃调谐核心。',reward:'补给 +8、材料 +2。'},
    {id:'tune',label:'调谐实验核心',risk:'选择后本次奖励固定；改装包含取舍，仅本局有效。',reward:'从适合当前小队的局内改装中选一项。'}
  ]},
  repair:{name:'战地维修站',choices:[
    {id:'revive',label:'重启阵亡队友',risk:'全队共用一次机械臂服务；须有阵亡队友且近处无敌。',reward:'可部署的阵亡队友复活。'},
    {id:'patch',label:'全队战地修复',risk:'消耗本次服务。',reward:'存活成员各恢复 42 点生命。'},
    {id:'calibrate',label:'提取校准程序',risk:'本次服务无法再用于复活或治疗。',reward:'任选一项局内改装。'}
  ]},
  beacon:{name:'侦察信标',choices:[
    {id:'parts',label:'静默拆解',risk:'放弃远端情报。',reward:'材料 +2、补给 +3。'},
    {id:'broadcast',label:'广播区域扫描',risk:'附近引来三台追击机；击破或移动 220 像素甩开追击。',reward:'立即揭示远端情报，脱离后补给 +8。'}
  ]},
  trial:{name:'武装试验订单',choices:[
    {id:'decline',label:'交回订单',risk:'取消本次试验。',reward:'补给 +3。'},
    {id:'accept',label:'接收试验枪',risk:'一台精英现身；离开 320 像素试验中止，样枪仅本局可用。',reward:'立即借用稀有反射步枪，击破指定精英得材料 +7 和永久装备。'}
  ]}
};
const eventLoot={off:{supply:4},salvage:{materials:3},stock:{supply:8,materials:2},tune:{modPick:1,experimental:true},calibrate:{modPick:1},parts:{materials:2,supply:3},decline:{supply:3},tap:{materials:5,supply:6},link:{modPick:1,materials:3},broadcast:{supply:8},accept:{materials:7,equipment:[{def:'penetrator',quality:'rare'}]}};
const trialTypes=['eliteHound','eliteDrone','eliteHeavy'];
export function createEvent(id,type,point,seed=1){
  if(!EVENT_TYPES[type]||!Number.isFinite(point?.x)||!Number.isFinite(point?.y))throw Error('事件定义或位置无效');
  return {id,type,x:point.x,y:point.y,seed:seed>>>0,status:'ready',choice:null,elapsed:0,units:[],marks:[],pulses:0,reason:''};
}
function issue(ctx,key,loot){
  if(!loot||!Object.keys(loot).length)return true;
  const result=ctx.reward(key,structuredClone(loot));
  return result!==false && (result?.ok!==false||result?.reason==='duplicate');
}
function finish(e,ctx,loot=eventLoot[e.choice]){
  if(e.status!=='active')return false;
  e.status='complete';
  if(issue(ctx,'event:'+e.id+':finish',loot))return true;
  e.status='active';return false;
}
function failed(e,reason){e.status='failed';e.reason=reason;return true;}
function addPursuers(e,battle,types){
  for(const [i,type] of types.entries()){
    const sim=battle.sim,variant=VARIANTS[type],def=variant?variantDef(sim.catalog,type):sim.catalog.types[type];
    const point=placeNearby(sim,e,def,[82,105,66,131,48],e.seed%20+i*7);
    if(!point)continue;
    const unit=variant?sim.addVariant(type,point):sim.add(type,point);
    unit.challengeEvent=e.id;unit.target=battle.p;unit.sleep=false;
    e.units.push(unit.id);
  }
}
function relayPoints(e,battle) {
  const sim=battle.sim,w=sim.world,marks=[{x:e.x,y:e.y}];
  const pad={targetRadius:3,padding:0};
  const p=placeNearby(sim,e,pad,[51,64,42,35],e.seed%20);
  if(!p||!w.canSweep(p.x,p.y,p.x,p.y,0))return [];
  marks.push(p);return marks.map((point,i)=>({...point,progress:0,label:'终端 '+(i+1)}));
}
export function chooseEvent(e,choice,ctx) {
  const {battle}=ctx;
  if(e.status!=='ready'||!battle?.p.hp||!EVENT_TYPES[e.type]?.choices.some(c=>c.id===choice))return false;
  if(distance(battle.p,e)>64)return false;
  if(choice==='revive'&&!ctx.revive?.(e))return false;
  const allies=[battle.p,...battle.party.members];
  if(choice==='patch'&&!allies.some(a=>a.hp>0&&a.hp<a.stats.hp))return false;
  if(choice==='link'){
    e.marks=relayPoints(e,battle);if(e.marks.length!==2)return false;
  }
  Object.assign(e,{choice,status:'active',elapsed:0});
  if(choice==='patch')for(const ally of allies)heal(ally,42);
  if(choice==='accept'||choice==='broadcast'||choice==='link'){
    const types=choice==='accept'?[trialTypes[e.seed%3]]:choice==='broadcast'?['hound','drone','hound']:['hound','drone'];
    addPursuers(e,battle,types);
    if(!e.units.length)return failed(e,'站区地形封闭，无法建立演练信号。');
    const loot=choice==='accept'?{equipment:[{def:'reflector',quality:'rare',temporary:true}]}:choice==='broadcast'?{intel:true}:null;
    if(!issue(ctx,'event:'+e.id+':issue',loot))return failed(e,'任务设备供应失败。');
    return true;
  }
  if(choice==='tap')return true;
  return finish(e,ctx);
}
function pulseGrid(e,battle){
  battle.sim.effect('pulse',e,0,0,42);
  for(const target of battle.core.actors)if(target.hp>0&&distance(e,target)<=42+target.radius&&battle.core.clear(e,target))
    battle.core.strike(null,target,{damage:12,interrupt:false,trigger:false});
}
export function tickEvent(e,dt,ctx){
  if(e.status!=='active'||dt<=0)return false;
  const {battle}=ctx,p=battle.p;
  if(p.hp<=0)return failed(e,'远征队长倒下。');
  const gap=distance(p,e);
  e.elapsed+=dt;
  if(e.choice==='tap'){
    if(gap>140)return failed(e,'离开采样区，电网已断开。');
    while(e.elapsed+1e-8>=3*(1+e.pulses)&&e.pulses<3){e.pulses++;pulseGrid(e,battle);}
    if(p.hp<=0)return failed(e,'远征队长倒下。');
    if(e.pulses>=3)return finish(e,ctx);
  }else if(e.choice==='link'){
    for(const mark of e.marks){
      const contested=battle.sim.enemies.some(t=>t.hp>0&&distance(t,mark)<=22);
      if(!contested&&[p,...battle.party.members].some(a=>a.hp>0&&distance(a,mark)<=25))
        mark.progress=Math.min(4,mark.progress+dt);
    }
    if(e.marks.every(m=>m.progress>=4))return finish(e,ctx);
    if(e.elapsed>=55)return failed(e,'传输窗口结束。');
  }else{
    const live=battle.sim.enemies.some(t=>t.hp>0&&e.units.includes(t.id));
    if(!live||(e.choice==='broadcast'&&gap>=220))return finish(e,ctx);
    if(e.choice==='accept'&&gap>320)return failed(e,'离开试验范围，精英订单中止。');
  }
  return false;
}
export function eventHint(e){
  if(e.status==='failed')return e.reason;
  if(e.status==='complete')return '服务已用完，报酬已登记。';
  if(e.status==='ready')return EVENT_TYPES[e.type].name;
  switch(e.choice){
  case 'tap':return '采样 '+e.pulses+'/3 · 距下一次放电 '+Math.max(0,3*(1+e.pulses)-e.elapsed).toFixed(1)+' 秒 · 黄圈外安全';
  case 'link':return e.marks.map(m=>m.label+' '+Math.floor(m.progress)+'/4 秒').join(' · ')+' · 剩余 '+Math.max(0,Math.ceil(55-e.elapsed))+' 秒';
  case 'broadcast':return '情报已接收 · 击破追击机，或离开信标 220 像素';
  case 'accept':return '试验订单 · 击破'+VARIANTS[trialTypes[e.seed%3]].name+'，留在 320 像素内';
  default:return '等待结算';
  }
}
export function eventMarks(e){return e.status==='active'&&e.choice==='link'?e.marks.map(m=>({x:m.x,y:m.y,label:m.label+' '+Math.floor(m.progress)+'/4'})):[];}
export function drawEventField(c,e) {
  if(e.status!=='active'||!['link','tap'].includes(e.choice))return;
  c.save();c.lineWidth=1.5;
  const grid=e.choice==='tap',radius=grid?42:25;
  for(const p of grid?[e]:e.marks){
    c.beginPath();c.arc(p.x,p.y,radius,0,2*Math.PI);
    c.fillStyle=grid?'#f2a73421':'#80e4e321';c.strokeStyle=grid?'#f6bd64':'#9bf4e6';c.fill();c.stroke();
    const progress=grid?(e.elapsed%3)/3:p.progress/4;
    c.lineWidth=3;c.beginPath();c.arc(p.x,p.y,radius,-Math.PI/2,2*Math.PI*progress-Math.PI/2);c.stroke();
  }
  c.restore();
}
