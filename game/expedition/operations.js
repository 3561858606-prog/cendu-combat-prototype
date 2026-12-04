// A field operation runs alongside street encounters. Its entire state belongs to one saved objective leg.
import {randomStream,shuffle} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const cityDistance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const pos=p=>({x:p.x,y:p.y});
const blueprints={
  cipher:[
    {kind:'trace',unit:'密钥信标',stations:['竖起西向监听器','竖起东向监听器'],lead:'两座监听器可提前架设。信标通过后记录密钥频段。',speed:25,color:'#e6bd68'},
    {kind:'trap',unit:'密钥载机',stations:['架设前置截获场','架设终点截获场'],lead:'抢在载机之前开启任一截获场。错过前站仍可在终站截获。',speed:29,color:'#ff9872'}
  ],
  salvage:[
    {kind:'salvage',unit:'机芯接收车',stations:['取回机芯外壳','取回脉冲线圈'],lead:'可自行决定搜索顺序。两件零件均须送回移动接收车；同时携带两件会引来追击。',speed:27,color:'#a9d790'},
    {kind:'escort',unit:'机芯运输车',stations:['恢复第一道路供电','打开第二道装卸闸'],lead:'可提前开启供电和闸门。近距离敌人会损坏运输车，清除威胁后可在车旁维修。',speed:25,color:'#9de2d2'}
  ],
  uplink:[
    {kind:'array',unit:'测向扫描头',stations:['部署发送阵列','部署接收阵列'],lead:'沿街铺开两座阵列。扫描头在未部署的阵列处停下，可先行部署。',speed:25,color:'#87dafa'},
    {kind:'packet',unit:'上行数据脉冲',stations:['缓存近端密文','将密文写入远端中继'],lead:'先到近端中继读取密文，再到远端中继写入。脉冲经过已接通的中继会加速。',speed:27,color:'#c5a5ff'}
  ]
};
const modes={
  mapped:{label:'沿测绘线路展开',description:'完整线路，两处加速器。可压制干扰机获取材料，或绕开干扰；能源柜可选择争夺。',length:8800},
  breach:{label:'强行切入短线',description:'线路较短，接驳时有精英伏击。近距离护送和提前接驳均可加速。',length:4400}
};
export function operationOptions(){return Object.entries(modes).map(([id,{label,description}])=>({id,label,description}));}

// Select corridors using cheap Manhattan estimates, then ask the actual navigation graph for each leg.
function planPath(start,battle,seed,mode){
  const locate=p=>battle.sim.gridPoint(p,0);
  const origin=locate(start);
  if(!origin)return null;
  const random=randomStream(seed),anchors=shuffle(battle.world.anchors,random)
    .map(a=>({...locate(a),name:a.name})).filter(a=>Number.isFinite(a.x)&&distance(a,origin)>240);
  if(anchors.length<3)return null;
  let best=null;
  for(const a of anchors)for(const b of anchors)for(const c of anchors){
    if(a===b||a===c||b===c||distance(a,b)<490||distance(b,c)<490||distance(a,c)<320)continue;
    const estimate=cityDistance(origin,a)+cityDistance(a,b)+cityDistance(b,c);
    const score=Math.abs(estimate-modes[mode].length)*(1+random()*.13)+random()*430;
    if(!best||score<best.score)best={score,waypoints:[a,b,c]};
  }
  if(!best)return null;
  const path=[pos(origin)];let length=0,previous=origin;
  for(const end of best.waypoints){
    const leg=battle.world.findPath(previous.x,previous.y,end.x,end.y,0);
    if(!leg.length)return null;
    for(const p of leg){
      const last=path.at(-1);if(distance(last,p)<.001)continue;
      length+=distance(last,p);
      const before=path.at(-2);
      if(before&&(last.x-before.x)*(p.y-last.y)===(last.y-before.y)*(p.x-last.x)&&
        (last.x-before.x)*(p.x-last.x)+(last.y-before.y)*(p.y-last.y)>0)path.pop();
      path.push(pos(p));
    }
    previous=end;
  }
  return {path,length,end:pos(path.at(-1))};
}
function pointAt(path,at){
  let soFar=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],span=distance(a,b);
    if(at<=soFar+span){
      const f=(at-soFar)/span;return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
    }
    soFar+=span;
  }
  return pos(path.at(-1));
}
export function beginOperation(task,seed,{battle},mode='mapped'){
  const def=blueprints[task?.type]?.[task.stage];
  if(!def||!Object.hasOwn(modes,mode))return false;
  if(task.operation?.stage===task.stage)return true;
  const key=Object.keys(blueprints).indexOf(task.type)*19+task.stage+(mode==='breach'?57:0);
  const corridor=planPath(task.stops[task.stage],battle,(seed^Math.imul(key+1,2654435761))>>>0,mode);
  if(!corridor)return false;
  const prefix='ops-'+task.type+'-'+task.stage+'-',at=f=>pointAt(corridor.path,corridor.length*f);
  const fractions=def.kind==='trap'?[.72,1]:def.kind==='salvage'?[.31,.68]:[.33,.72];
  const gates=def.stations.map((label,i)=>({id:prefix+'gate-'+i,label,kind:'station',index:i,
    at:fractions[i]*corridor.length,...at(fractions[i]),activated:false,passed:false,required:true}));
  const boosts=[.18,.57].map((f,i)=>({id:prefix+'boost-'+i,label:'激活线路加速器 '+(i+1),kind:'boost',index:i,...at(f),activated:false,required:false}));
  const incidents=mode==='mapped'?[
    {id:prefix+'detour',kind:'detour',at:.25*corridor.length,...at(.25),state:'dormant',foes:[],reward:{materials:2}},
    {id:prefix+'cache',kind:'cache',at:.63*corridor.length,...at(.63),state:'dormant',foes:[],reward:{supply:4}}
  ]:[];
  task.operation={version:1,stage:task.stage,mode,kind:def.kind,prefix,unit:def.unit,color:def.color,speed:def.speed,
    ...corridor,cursor:1,travel:0,device:pos(corridor.path[0]),durability:100,
    jammed:false,stalled:false,delivered:0,cargo:0,boostLeft:0,ready:false,encounters:[],gates,boosts,incidents};
  return true;
}
const viable=(a,b,battle)=>distance(a,b)<=43&&(!battle.core.clear||battle.core.clear(a,b));
function deviceAction(op){
  if(op.jammed)return '检修并重启运输车';
  if(op.cargo)return '交付机芯零件 ×'+op.cargo;
  if(op.kind==='trap'&&op.travel>=op.length-.01)return '开启终端截获场';
  return op.unit+' · 伴行可提速';
}
function availableGate(op,g){
  if(g.activated||(op.kind==='trap'&&g.passed))return false;
  return op.kind!=='packet'||g.index===0||op.gates[0].activated;
}
export function operationMarks(task){
  const op=task?.operation;if(!op||op.ready)return [];
  const gateMarks=op.gates.filter(g=>availableGate(op,g)).map(g=>({...g,keyword:'station'}));
  const boosts=op.boosts.filter(b=>!b.activated&&op.travel<op.length*.88).map(b=>({...b,keyword:'station'}));
  const device={...op.device,id:op.prefix+'device',kind:'device',keyword:'device',required:!!(op.cargo||op.jammed),label:deviceAction(op)};
  if(op.kind==='trap'&&op.gates.some(g=>g.activated&&!g.passed))gateMarks.length=0;
  const sites=(op.incidents||[]).filter(v=>v.kind==='detour'?v.state==='fighting':v.state==='available')
    .map(v=>({...v,keyword:'station',required:false,label:v.kind==='detour'?'改接旁路 · 解除干扰，放弃 2 材料':'拆封能源柜 · 将引来守卫，清除获 4 补给'}));
  // A moving unit stays trackable even when all remote objectives are already serviced.
  if(op.jammed||op.cargo>=2)return [device,...gateMarks,...sites,...boosts];
  if(gateMarks.length)return [...gateMarks,...(op.cargo?[device,...sites,...boosts]:[...sites,...boosts,device])];
  if(op.cargo)return [device,...sites,...boosts];
  return [...sites,...boosts,device];
}
function summon(op,key,types,point,context){
  if(op.encounters.some(row=>row.key===key))return;
  const ids=context.spawn?.(types,point)||[];
  op.encounters.push({key,ids});return ids;
}
function markDone(op){op.ready=true;op.stalled=false;op.end=pos(op.device);}
export function interactOperation(task,id,context){
  const op=task?.operation,b=context.battle;
  if(!op||op.ready||b.p.hp<=0)return false;
  const mark=operationMarks(task).find(m=>m.id===id);
  if(!mark||!viable(b.p,mark,b))return false;
  if(mark.kind==='cache'||mark.kind==='detour'){
    const incident=op.incidents.find(v=>v.id===id);
    if(mark.kind==='detour')incident.state='bypassed';
    else{
      incident.foes=summon(op,'cabinet',['drone','heavy'],incident,context)||[];
      incident.state=incident.foes.length?'fighting':'bypassed';
    }
    return true;
  }
  if(mark.kind==='boost'){
    op.boosts[mark.index].activated=true;
    op.boostLeft=Math.min(op.length-op.travel,op.boostLeft+op.length*.14);
    return true;
  }
  if(mark.kind==='device'){
    if(op.jammed){
      if(nearbyFoes(b,op.device,75))return false;
      op.jammed=false;op.durability=65;return true;
    }
    if(op.cargo){op.delivered+=op.cargo;op.cargo=0;return true;}
    return false;
  }
  const gate=op.gates[mark.index];gate.activated=true;
  if(op.kind==='salvage'){
    op.cargo++;
    if(op.cargo===2)summon(op,'load',['hound','drone'],b.p,context);
  }
  if(op.kind==='packet')op.boostLeft+=op.length*.08;
  if(mark.index===0){
    const types=op.mode==='breach'?['eliteDrone','hound']:op.kind==='escort'?['hound','drone']:['drone'];
    summon(op,'relay',types,gate,context);
  }else if(op.mode==='breach')summon(op,'exit',['hound','eliteHound'],gate,context);
  return true;
}
function nearbyFoes(b,p,radius){
  return b.sim.enemies.some(e=>e.hp>0&&distance(e,p)<radius);
}
function moveAlong(op,budget){
  while(budget>1e-8&&op.cursor<op.path.length){
    const target=op.path[op.cursor],span=distance(op.device,target),step=Math.min(budget,span);
    if(span>0){op.device.x+=(target.x-op.device.x)*step/span;op.device.y+=(target.y-op.device.y)*step/span;}
    op.travel+=step;budget-=step;
    if(step>=span-1e-8){op.device=pos(target);op.cursor++;}
  }
}
// Two one-shot opportunities on the surveyed route. Bypassing either always leaves the objective reachable.
function fieldIncidents(op,ctx){
  let slowed=false;
  for(const site of op.incidents||[]){
    if(site.state==='dormant'&&op.travel>=site.at-210){
      if(site.kind==='cache')site.state='available';
      else{
        site.foes=summon(op,'interference',['drone','hound'],site,ctx)||[];
        site.state=site.foes.length?'fighting':'bypassed';
      }
    }
    if(site.state==='fighting'){
      if(!ctx.battle.sim.enemies.some(e=>e.hp>0&&site.foes.includes(e.id))){
        site.state='claimed';
        const oldBoost=op.boostLeft;
        if(site.kind==='cache')op.boostLeft+=op.length*.09;
        if(ctx.reward?.(site.id+'-reward',site.reward)===false){
          site.state='fighting';op.boostLeft=oldBoost;
        }
      }else if(site.kind==='detour'){
        if(op.travel>site.at+520)site.state='bypassed';else slowed=true;
      }
    }
    if(site.state==='available'&&op.travel>site.at+850)site.state='bypassed';
  }
  return slowed;
}
export function tickOperation(task,dt,context){
  const b=context.battle;
  const op=task?.operation;if(!op||op.ready)return true;
  if(!(dt>0)||b.p.hp<=0)return false;
  const near=distance(b.p,op.device)<90;
  if(op.kind==='escort'&&!op.jammed&&nearbyFoes(b,op.device,56)){
    op.durability=Math.max(0,op.durability-dt*2);
    if(op.durability===0)op.jammed=true;
  }
  op.stalled=false;
  const slowed=fieldIncidents(op,context);
  if(op.jammed)return false;
  const activeBoost=op.boostLeft>0;
  let budget=op.speed*dt*(near?1.16:1)*(activeBoost?1.75:1)*(op.mode==='breach'?1.12:1)*(slowed ? .66 : 1);
  if(op.kind==='array'||op.kind==='packet'||op.kind==='escort'||op.kind==='trace'){
    const blocked=op.gates.find(g=>!g.activated);
    if(blocked){
      budget=Math.min(budget,Math.max(0,blocked.at-op.travel));op.stalled=budget<.001;
    }
  }
  if(op.kind==='trap'){
    const armed=op.gates.find(g=>g.activated&&!g.passed);
    if(armed)budget=Math.min(budget,Math.max(0,armed.at-op.travel));
  }
  const from=op.travel;
  moveAlong(op,budget);
  op.boostLeft=Math.max(0,op.boostLeft-(op.travel-from));
  for(const g of op.gates){
    if(op.travel<g.at-.01)continue;
    if(op.kind==='trap'&&g.activated&&!g.passed){markDone(op);return true;}
    // At the very last stop the carrier waits for manual interception.
    if(op.kind==='trap'&&!g.activated&&g.index===0&&op.travel>g.at+.01)g.passed=true;
    else if(g.activated)g.passed=true;
  }
  if(op.travel>=op.length-.01&&op.gates.every(g=>g.activated)&&(op.kind!=='salvage'||op.delivered>=2))markDone(op);
  return op.ready;
}
export function operationHint(task){
  const op=task?.operation;if(!op)return '';
  if(op.ready)return '行动完成，回到交接点按 F 取回记录。';
  if(op.jammed)return '运输车受损停机，清除车旁敌人后靠近按 F 维修。';
  const fraction=Math.min(100,Math.floor(op.travel/op.length*100));
  const info=op.kind==='salvage'?'零件已交付 '+op.delivered+'/2，携带 '+op.cargo:
    '接驳 '+op.gates.filter(g=>g.activated).length+'/2';
  const engaging=op.incidents?.find(site=>site.state==='fighting'||site.state==='available');
  const alert=engaging?.kind==='detour'?'干扰机降低设备速度。击破机组获 2 材料，或到旁路按 F 解除。':
    engaging?.state==='available'?'前方能源柜可选。按 F 拆封引来两名守卫，清除获 4 补给；也可绕行。':
    engaging?.kind==='cache'?'能源柜已开，击破其两名守卫可取得 4 补给并加速转运。':'';
  return op.unit+' '+fraction+'% · '+info+'。'+(alert||blueprints[task.type][task.stage].lead);
}
export function drawOperation(c,task){
  const op=task?.operation;if(!op||op.ready)return;
  const {x,y}=op.device;c.save();c.translate(Math.round(x),Math.round(y));
  c.strokeStyle=op.color;c.globalAlpha=.45;c.setLineDash([3,5]);c.beginPath();c.moveTo(0,0);
  for(const p of op.path.slice(op.cursor,op.cursor+3))c.lineTo(p.x-x,p.y-y);
  c.stroke();c.setLineDash([]);c.globalAlpha=1;c.fillStyle='#101b26';c.fillRect(-8,-8,16,9);
  c.fillStyle=op.jammed?'#ff816d':op.color;
  if(op.kind==='salvage'||op.kind==='escort'){
    c.fillRect(-10,-6,4,5);c.fillRect(6,-6,4,5);c.fillRect(-5,-11,10,8);
    c.fillStyle='#e0fff7';c.fillRect(-3,-9,3,2);
    c.fillStyle='#254340';c.fillRect(-9,-16,18,2);c.fillStyle='#7df8ba';c.fillRect(-9,-16,18*op.durability/100,2);
  }else{
    c.fillRect(-8,-7,16,2);c.fillRect(-4,-10,8,8);c.fillStyle='#f7f6d7';c.fillRect(-2,-9,4,4);
  }
  c.restore();
}
