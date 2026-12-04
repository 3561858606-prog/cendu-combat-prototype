import {configure} from '../combat/core.js';
import {items} from '../combat/catalog.js';

export const MODIFIERS={
  lia_lance:{name:'聚光长枪',description:'莉娅光束射程 +35%，宽度 −40%。',family:'光束',ally:'lia'},
  lia_fan:{name:'扩幅棱镜',description:'莉娅光束宽度 +70%，射程 −25%。',family:'光束',ally:'lia'},
  novi_focus:{name:'收束火控',description:'炮塔连续攻击同一目标，从第二弹起伤害 +50%，射程 −20%。',family:'弹幕',ally:'novi'},
  novi_spread:{name:'分轴火控',description:'炮塔可向第二目标分射，每发伤害 −25%。',family:'弹幕',ally:'novi'},
  novi_economy:{name:'低压构筑',description:'诺薇部署省能 25%，屏障每点耐久仅能吸收 0.75 伤害。',ally:'novi'},
  dash_charge:{name:'惯性蓄击',description:'冲刺为下一次普攻充能 +9；重复冲刺仅保留一份。',trait:'dashShot',needs:'dash',replaces:'coupler'},
  guard_counter:{name:'偏转回路',description:'实际吸收一次伤害后，下一次普攻 +10；一次最多储存一发。',trait:'shieldCounter',replaces:'capacitor'},
  squad_relay:{name:'打断接力',description:'队友有效打断时给岑渡下一次普攻 +12；重复打断仅刷新一次。',trait:'interruptShot',anyAlly:true,replaces:'relayScope'},
  emp_echo:{name:'延迟余波',description:'电磁脉冲产生一次追加波，回响不能触发下一次回响。',trait:'empEcho',needs:'emp',replaces:'aftershock'},
  sabot:{name:'次口径贯穿',description:'每发可多穿透 2 个目标，弹匣容量 −2。',trait:'pierce',needs:'reload',replaces:'penetrator'},
  speed_loader:{name:'战术快换',description:'装填前摇减半，枪弹射程 −20%。',needs:'reload'},
  spear_tip:{name:'纵深贯流',description:'长剑贯流射程 +45%，命中宽度 −35%。',needs:'thrust',family:'剑刃'},
  sweep:{name:'回旋剑圈',description:'长剑普攻覆盖近乎整圈，触及距离 −28%。',needs:'cleave',family:'剑刃'},
  pulse_mesh:{name:'织网脉冲',description:'电磁脉冲半径 +38%，眩晕时长减半。',needs:'emp'},
  quickstep:{name:'连续短步',description:'闪避耗耐 −42%，冷却 −25%，冲刺距离 −30%。',needs:'dash',family:'冲刺'},
  overdrive:{name:'越障长步',description:'闪避持续时间 +40%，消耗耐力 +30%，仍受墙体阻挡。',needs:'dash',family:'冲刺'},
  dense_guard:{name:'瞬时重盾',description:'个人护盾容量 +55%，持续时间减半，适合应对一次重击。',needs:'guard'},
  field_net:{name:'扩域热阱',description:'热阱半径 +40%，持续时间 −30%。',needs:'field'}
};
const idsOf=ids=>Array.isArray(ids)?ids:[...(ids||[])];
function equipped(gear){
  return Object.values(gear||{}).map(x=>items[x?.def||x]).filter(Boolean);
}
export function offerModifiers(owned,seed=1,roster=[],gear=null,n=3,experimental=false) {
  const ids=idsOf(owned),families=new Set(ids.map(i=>MODIFIERS[i]?.family).filter(Boolean));
  const members=roster.map(a=>a.id||a),loadout=equipped(gear),known=loadout.length>0;
  const enabled=new Set(loadout.flatMap(item=>[...Object.keys(item.bindings||{}),...Object.values(item.bindings||{}),item.skill]));
  const eligible=Object.entries(MODIFIERS).filter(([id,m])=>{
    if(experimental&&m.trait&&m.trait!=='pierce')return false;
    if(ids.includes(id)||families.has(m.family)||(m.ally&&!members.includes(m.ally))||(m.anyAlly&&!members.length))return false;
    if(known&&m.needs&&!enabled.has(m.needs))return false;
    if(known&&m.replaces&&loadout.includes(items[m.replaces]))return false;
    if(known&&id==='guard_counter'&&!enabled.has('guard')&&!members.includes('novi'))return false;
    return true;
  }).map(([id])=>id);
  let state=seed>>>0;
  for(let i=eligible.length-1;i>0;i--){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const j=Math.floor((state/4294967296)*(i+1));
    [eligible[i],eligible[j]]=[eligible[j],eligible[i]];
  }
  return eligible.slice(0,Math.max(0,n));
}
export function modifyRunSkill(ids,id,spec) {
  let s=spec;
  function change(fields){s={...s,...fields};}
  if(ids.has('speed_loader')){
    if(id==='reload')change({windup:s.windup*.5});
    if(s.kind==='projectile')change({range:s.range*.8});
  }
  if(ids.has('spear_tip')&&id==='thrust')change({range:s.range*1.45,width:s.width*.65});
  if(ids.has('sweep')&&id==='cleave')change({range:s.range*.72,angle:Math.PI*1.85});
  if(ids.has('pulse_mesh')&&id==='emp')change({range:s.range*1.38,status:{...s.status,stun:s.status.stun*.5}});
  if(ids.has('dense_guard')&&id==='guard')change({absorb:Math.round(s.absorb*1.55),duration:s.duration*.5});
  if(ids.has('field_net')&&id==='field')change({range:s.range*1.4,duration:s.duration*.7});
  if(s.kind==='dash'){
    if(ids.has('quickstep'))change({cost:{...s.cost,stamina:Math.ceil(s.cost.stamina*.58)},cooldown:s.cooldown*.75,duration:s.duration*.7});
    else if(ids.has('overdrive'))change({cost:{...s.cost,stamina:Math.ceil(s.cost.stamina*1.3)},duration:s.duration*1.4});
  }
  return s;
}
export function applyModifiers(battle,ids=[]) {
  const selected=new Set(idsOf(ids).filter(id=>MODIFIERS[id])),p=battle.p;
  p.runTraits=Object.fromEntries([...selected].map(id=>MODIFIERS[id].trait).filter(Boolean).map(trait=>[trait,true]));
  p.modifyRunSkill=(id,spec)=>modifyRunSkill(selected,id,spec);
  configure(p,p.gear);
  battle.party.setTactics?.([...selected]);return selected;
}
