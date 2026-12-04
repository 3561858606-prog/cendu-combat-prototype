import {items,slots,slotNames} from '../combat/catalog.js';

export const economy = {maxRank:3,upgradeCosts:[4,8,14],failureMaterialRatio:.5};
export const qualities = {
  common:{name:'标准',bonus:0,salvage:2},
  uncommon:{name:'精制',bonus:1,salvage:4},
  rare:{name:'特制',bonus:2,salvage:7}
};
const notes={
  pistol:'八发速射，换弹后可继续射击。', sword:'扇形弧斩，贯流突刺可破重装蓄力。',
  emitter:'副装备键生成吸收伤害的量子护盾。',brace:'生命上限 +24，牺牲副手护盾。',
  runner:'滑步消耗较低，可避开普通攻击。',blink:'短距离相移期间进入无敌。',
  barrier:'主动栏生成护盾，与副手同源技能共享冷却。',emp:'近身脉冲使多个目标减速，并尝试打断。',
  field:'指定位置维持热阱，周期造成灼伤和减速。',seeker:'锁定可见敌人放电，可命中闪避中的目标。',
  mend:'消耗法力修复自身生命。',lining:'移动速度 +12。',feedback:'命中回能 +3，每 0.25 秒最多一次。队友命中已标记的目标也可触发。',
  charger:'有能量池时每秒额外恢复 4。',lens:'解锁队友指挥和目标标记。',
  reflector:'弹道撞墙后可折返一次。六发弹仓，射速较慢。',
  penetrator:'子弹最多贯穿两个额外目标。弹仓容量减少两发。',
  relayScope:'保留小队指挥。队友实际打断敌人出招后，下次普攻额外造成 12 点伤害。',
  capacitor:'护盾实际吸收伤害后，下次普攻额外造成 10 点伤害。',
  coupler:'冲刺起动后，下次普攻额外造成 9 点伤害。',
  aftershock:'电磁脉冲释放 0.36 秒后在原地追加一次半径更大的弱脉冲。'
};
const traitsBySlot = {
  weapon:['power',2],aux:['hp',5],active:['hp',3],mobility:['speed',3],passive:['hp',3],optic:['speed',2]
};
export const lootPool = ['sword','reflector','penetrator','relayScope','capacitor','coupler','aftershock','blink','mend','seeker','brace','field'];
export const gearCatalog = Object.fromEntries(Object.entries(items).map(([id,item])=>[
  id,{id,...item,description:notes[id],attribute:traitsBySlot[item.slot][0],step:traitsBySlot[item.slot][1]}
]));
export const statNames={hp:'生命上限',power:'技能伤害',speed:'移动速度',defense:'防御'};
export function instanceStats(instance){
  const def=gearCatalog[instance.def],quality=qualities[instance.quality];
  return {[def.attribute]:(instance.rank+quality.bonus)*def.step};
}
export function upgradeCost(item){return economy.upgradeCosts[item.rank]??null;}
export function salvageValue(item){
  // A portion of invested material is reclaimed, always below the cost of upgrading.
  return qualities[item.quality].salvage+economy.upgradeCosts.slice(0,item.rank).reduce((a,b)=>a+b/2,0);
}
export function describeItem(item){
  const def=gearCatalog[item.def],[stat,value]=Object.entries(instanceStats(item))[0];
  return qualities[item.quality].name+' · 强化 '+item.rank+'/'+economy.maxRank+' · '+statNames[stat]+' +'+value+'。'+def.description;
}
export function compatibleSlots(defId){return Object.keys(slots).filter(slot=>slots[slot]===gearCatalog[defId]?.slot);}
export function compareItems(item,equipped){
  if(!equipped)return '空槽，装入后启用此装备。';
  const total=i=>{
    const out={...gearCatalog[i.def].stats};
    for(const [key,n] of Object.entries(instanceStats(i)))out[key]=(out[key]||0)+n;
    return out;
  };
  const next=total(item),old=total(equipped);
  const changes=Object.keys(statNames).flatMap(k=>{
    const delta=(next[k]||0)-(old[k]||0);
    return delta?[statNames[k]+' '+(delta>0?'+':'')+delta]:[];
  });
  const previous=gearCatalog[equipped.def];
  return '替换 '+previous.name+'。'+(changes.length?changes.join('，'):'静态属性相同')+'。卸下效果：'+previous.description;
}
export function describeSlots(uid,slotsByUid){return Object.keys(slotsByUid).filter(s=>slotsByUid[s]===uid).map(s=>slotNames[s]).join('、');}
