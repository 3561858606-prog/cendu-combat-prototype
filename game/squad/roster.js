import {lia} from './lia.js';
import {novi,restoreQuantum} from './novi.js';

export const roster={lia,novi};
const tacticsGroups=[['lia_lance','lia_fan'],['novi_focus','novi_spread'],['novi_economy']];
export function changeTactics(p,ids){
  p.tactics=tacticsGroups.map(group=>[...ids].reverse().find(id=>group.includes(id))).filter(Boolean);
  for(const a of p.members){
    const original=roster[a.id];if(!original)continue;
    const skills={...original.skills};
    if(a.id==='lia'){
      const beam=skills.holyBeam;
      if(p.tactics.includes('lia_lance'))skills.holyBeam={...beam,range:beam.range*1.35,width:beam.width*.6};
      if(p.tactics.includes('lia_fan'))skills.holyBeam={...beam,range:beam.range*.75,width:beam.width*1.7};
    }
    if(a.id==='novi'&&p.tactics.includes('novi_economy')){
      for(const id of ['quantumScreen','quantumDeploy'])skills[id]={...skills[id],cost:{energy:skills[id].cost.energy*.75}};
    }
    a.template={...original,skills};
  }
}
const fields=['x','y','hp','facing','walking','stride','pools','cooldowns','shield','shieldTime','shieldSkill','stagger','deadTime','passiveTime',
  'dash','aim','armor','dodging','invulnerable','charges','chargeTime','hurtAt','revivedAt','lastCharge','swing','auto','goal','returning',
  'decideIn','stickyUntil','route','routeUntil','routeGoal','navIndex','quantum'];
function saveActor(a){
  const data=Object.fromEntries(fields.filter(k=>a[k]!==undefined).map(k=>[k,(['goal','routeGoal'].includes(k)&&a[k])?{x:a[k].x,y:a[k].y}:structuredClone(a[k])]));
  data.id=a.id;data.target=a.target?.id??null;data.order={...a.order,target:a.order.target?.id??null};
  data.effects=Object.fromEntries(Object.entries(a.effects).map(([k,v])=>[k,{...v,source:v.source?.id??null}]));
  const k=a.action;
  data.action=k?structuredClone({...k,target:k.target?.id??null}):null;
  return data;
}
export function partySnapshot(p){
  return {members:p.members.map(saveActor),formation:p.formation,selected:p.selected?.id??null,tactics:[...p.tactics],nextSlot:p.nextSlot};
}
export function restoreParty(p,state,resolve){
  if(!state||!Array.isArray(state.members))return false;
  if(!p.setRoster(state.members.map(m=>m.id)))return false;
  p.formation=state.formation;p.setTactics(state.tactics||[]);
  const byID=id=>id==null?null:resolve?.(id)||[...p.core.actors].find(a=>a.id===id)||p.sim.targets.get(id)||null;
  for(const data of state.members){
    const a=p.members.find(m=>m.id===data.id);
    for(const key of fields)if(key!=='quantum'&&Object.hasOwn(data,key))a[key]=structuredClone(data[key]);
    if(a.id==='novi')restoreQuantum(p,a,data.quantum);
    p.bonuses(a,!!a.hp);
  }
  for(const data of state.members){
    const a=byID(data.id);a.target=byID(data.target);a.order={...data.order,target:byID(data.order.target)};
    if(['focus','attack'].includes(a.order.kind)&&!a.order.target)a.order={kind:'follow'};
    a.effects=Object.fromEntries(Object.entries(data.effects||{}).map(([k,v])=>[k,{...v,source:byID(v.source)}]));
    a.action=data.action?{...structuredClone(data.action),target:byID(data.action.target)}:null;
  }
  p.nextSlot=state.nextSlot??p.members.length;p.select(byID(state.selected));return true;
}
