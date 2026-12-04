// Each write replaces one localStorage record. Nothing becomes visible in memory until setItem succeeds.
import {items,slots,starter} from '../combat/catalog.js';
import {configure} from '../combat/core.js';
import {gearCatalog,qualities,instanceStats,salvageValue,upgradeCost,economy} from './gear.js';

export const SAVE_VERSION=1;
const copy=value=>structuredClone(value);
const has=(object,key)=>typeof key==='string'&&Object.hasOwn(object,key);
const count=value=>Number.isSafeInteger(value)&&value>=0;
const validRoster=ids=>Array.isArray(ids)&&ids.length<=2&&new Set(ids).size===ids.length&&ids.every(id=>['lia','novi'].includes(id));
function fresh(){
  const bag=Object.keys(gearCatalog).filter(id=>!['reflector','penetrator','relayScope','capacitor','coupler','aftershock'].includes(id))
    .map(def=>({uid:'camp-'+def,def,quality:'common',rank:0}));
  return {version:SAVE_VERSION,revision:0,serial:0,profile:{
    items:bag,slots:Object.fromEntries(Object.entries(starter).map(([slot,def])=>[slot,'camp-'+def])),
    discovered:bag.map(i=>i.def),materials:0,roster:['lia']
  },run:null,lastReport:null};
}
const inventory=s=>[...s.profile.items,...(s.run?.loot||[])];
function validate(s){
  if(s?.version!==SAVE_VERSION)throw Error('存档版本不受支持，原文件已保留');
  if(!count(s.revision)||!count(s.serial)||!count(s.profile?.materials)||!Array.isArray(s.profile.items)||!validRoster(s.profile.roster)||
    !Array.isArray(s.profile.discovered)||s.profile.discovered.some(id=>typeof id!=='string'))throw Error('营地档案不完整');
  if(s.run&&(!count(s.run.materials)||!count(s.run.supply)||!Array.isArray(s.run.loot)||!validRoster(s.run.roster)||
     !Number.isSafeInteger(s.run.seed)||!s.run.id||!Array.isArray(s.run.claims)||new Set(s.run.claims).size!==s.run.claims.length))throw Error('远征档案不完整');
  const bag=inventory(s),index=new Map(bag.map(i=>[i.uid,i]));
  if(index.size!==bag.length||bag.some(i=>!has(gearCatalog,i.def)||!has(qualities,i.quality)||!count(i.rank)||i.rank>economy.maxRank||!i.uid)||
    s.profile.items.some(i=>i.temporary))throw Error('装备实例损坏');
  const verify=(loadout,available)=>{
    if(!loadout||typeof loadout!=='object')throw Error('缺少装备配置');
    const seen=new Set();
    for(const [slot,uid] of Object.entries(loadout)){
      if(!has(slots,slot))throw Error('未知装备槽');
      if(!uid)continue;
      const obj=available.get(uid);
      if(!obj||items[obj.def].slot!==slots[slot]||seen.has(obj.def))throw Error('装备栏指向无效或重复实例');
      seen.add(obj.def);
    }
  };
  verify(s.profile.slots,new Map(s.profile.items.map(i=>[i.uid,i])));
  if(s.run)verify(s.run.slots,index);
  return s;
}
function requireState(test,message){if(!test)throw Error(message);}
function discoverOn(s,key){if(!s.profile.discovered.includes(key))s.profile.discovered.push(key);}
function requireCamp(s){requireState(!s.run,'请在营地操作');}
function requireRun(s){requireState(s.run,'请先出发');return s.run;}
function addRewards(state,sourceId,reward){
  const run=requireRun(state);
  requireState(typeof sourceId==='string'&&sourceId.length>0&&!run.claims.includes(sourceId),'奖励已领取或来源无效');
  const {materials=0,supply=0,equipment=[]}=reward;
  requireState(count(materials)&&count(supply)&&Array.isArray(equipment),'奖励数量无效');
  const issued=equipment.map((spec,index)=>{
    const {def,quality=qualityFor(run.seed,sourceId,index),temporary=false}=typeof spec==='string'?{def:spec}:spec;
    requireState(has(gearCatalog,def)&&has(qualities,quality),'未知装备或品质');
    const uid=run.id+'/'+sourceId+'/'+index;
    return {uid,def,quality,rank:0,...(temporary?{temporary:true}:{})};
  });
  run.materials+=materials;run.supply+=supply;run.claims.push(sourceId);
  for(const item of issued){run.loot.push(item);discoverOn(state,item.def);}
}
function qualityFor(seed,source,index){
  let hash=2166136261^seed;
  for(const char of source+'#'+index)hash=Math.imul(hash^char.charCodeAt(0),16777619);
  const roll=(hash>>>0)%100;
  return roll<12?'rare':roll<47?'uncommon':'common';
}
export class ExpeditionStore{
  constructor(storage=globalThis.localStorage,key='cendu.expedition.v1'){
    this.storage=storage;this.key=key;this.error='';this.state=fresh();this.readable=true;this.writeAccess=true;
    try{const value=storage.getItem(key);if(value)this.state=validate(JSON.parse(value));}
    catch(e){this.readable=false;this.error=e.message;}
    // Web Locks arbitrate between real browser tabs for the entire play session. In-memory test adapters use revision checks.
    if(globalThis.window&&globalThis.navigator?.locks&&storage===window.localStorage){
      this.writeAccess=false;
      const acquire=()=>{
        this.lockAbort=new AbortController();
        navigator.locks.request('save:'+key,{signal:this.lockAbort.signal},async()=>{
          // The waiting tab must first reload to discard any simulation based on an older revision.
          this.writeAccess=true;
          await new Promise(resolve=>{this.releaseLock=resolve;});
          this.writeAccess=false;
        }).catch(()=>{});
      };
      acquire();globalThis.addEventListener('pagehide',()=>{this.lockAbort.abort();this.releaseLock?.();});
      globalThis.addEventListener('pageshow',event=>{if(event.persisted)acquire();});
    }
  }
  inventory(){return inventory(this.state);}
  loadout(){
    const current=this.state.run||this.state.profile,bag=new Map(this.inventory().map(i=>[i.uid,i.def]));
    return Object.fromEntries(Object.entries(current.slots).map(([slot,uid])=>[slot,bag.get(uid)||'']));
  }
  apply(hero){
    const current=this.state.run||this.state.profile,bag=new Map(this.inventory().map(i=>[i.uid,i])),bonus={};
    for(const uid of Object.values(current.slots)){
      const item=bag.get(uid);
      if(item)for(const [stat,v] of Object.entries(instanceStats(item)))bonus[stat]=(bonus[stat]||0)+v;
    }
    hero.bonuses.equipment=bonus;
    return configure(hero,this.loadout());
  }
  transaction(change,{capture=true}={}){
    try{
      requireState(this.readable,this.error||'请检查存档版本');
      requireState(this.writeAccess,'另一游戏窗口正在使用此存档，请回到原窗口');
      const raw=this.storage.getItem(this.key),version=raw?JSON.parse(raw).revision:0;
      requireState(version===this.state.revision,'此窗口的档案已过期，请刷新后继续');
      const next=copy(this.state);
      change(next);
      if(capture&&next.run&&this.captureWorld){
        const world=this.captureWorld();if(world!==undefined)next.run.world=copy(world);
      }
      next.revision++;validate(next);
      this.storage.setItem(this.key,JSON.stringify(next));
      this.state=next;this.error='';return true;
    }catch(e){this.error=e.message;return false;}
  }
  setRoster(ids){return this.transaction(s=>{
    requireCamp(s);requireState(validRoster(ids),'出战队伍无效');s.profile.roster=[...ids];
  });}
  start(seed,roster=this.state.profile.roster){return this.transaction(s=>{
    requireCamp(s);requireState(Number.isSafeInteger(seed)&&validRoster(roster),'种子或阵容无效');
    s.serial++;s.profile.roster=[...roster];
    s.run={id:'exp-'+s.serial,seed:seed>>>0,roster:[...roster],loot:[],slots:{...s.profile.slots},materials:0,supply:0,claims:[],world:null};
  },{capture:false});}
  checkpoint(world){return this.transaction(s=>{requireRun(s).world=copy(world);},{capture:false});}
  mutateRun(fn){return this.transaction(s=>{const r=requireRun(s);requireState(fn(r,s.profile)!==false,'远征状态未更改');});}
  discover(key){if(this.state.profile.discovered.includes(key))return true;
    return this.transaction(s=>{requireState(typeof key==='string'&&key.length,'记录标识无效');discoverOn(s,key);});}
  reward(sourceId,reward,updateRun){return this.transaction(s=>{
    addRewards(s,sourceId,reward);
    if(updateRun)requireState(updateRun(s.run)!==false,'奖励条件尚未完成');
  });}
  pickup(sourceId,def,quality){return this.reward(sourceId,{equipment:[{def,quality}]});}
  equip(uid,slot){return this.transaction(s=>{
    const bag=inventory(s),item=bag.find(i=>i.uid===uid),current=s.run||s.profile;
    requireState(item&&items[item.def].slot===slots[slot],'当前槽位不兼容');
    for(const [other,otherUid] of Object.entries(current.slots))
      if(other!==slot&&bag.some(i=>i.uid===otherUid&&i.def===item.def))current.slots[other]='';
    current.slots[slot]=uid;
  });}
  unequip(slot){return this.transaction(s=>{
    const current=s.run||s.profile;requireState(has(slots,slot)&&current.slots[slot],'该槽位已卸下');current.slots[slot]='';
  });}
  discard(uid){return this.transaction(s=>{
    const current=s.run||s.profile,list=s.run?s.run.loot:s.profile.items;
    const index=list.findIndex(i=>i.uid===uid);requireState(index>=0,'出发前的装备受保护，可在营地整理');
    requireState(!Object.values(current.slots).includes(uid),'请先卸下装备');list.splice(index,1);
  });}
  upgrade(uid){return this.transaction(s=>{
    requireCamp(s);const item=s.profile.items.find(i=>i.uid===uid);
    requireState(item,'未找到装备');const cost=upgradeCost(item);
    requireState(cost!==null,'已经达到最高档位');requireState(s.profile.materials>=cost,'长期材料不足');
    s.profile.materials-=cost;item.rank++;
  });}
  smelt(uid){return this.transaction(s=>{
    requireCamp(s);const i=s.profile.items.findIndex(item=>item.uid===uid);requireState(i>=0,'未找到装备');
    requireState(!Object.values(s.profile.slots).includes(uid),'请先卸下装备');
    s.profile.materials+=salvageValue(s.profile.items[i]);s.profile.items.splice(i,1);
  });}
  settle(outcome,expectedRunId=this.state.run?.id,details={}){
    return this.transaction(s=>{
      const r=requireRun(s);requireState(r.id===expectedRunId,'远征记录已变更');
      requireState(['victory','extract','death','abandon'].includes(outcome),'未知结算方式');
      const success=['victory','extract'].includes(outcome),loot=success?r.loot.filter(i=>!i.temporary):[],lost=r.loot.filter(i=>!loot.includes(i));
      const materials=success?r.materials:Math.floor(r.materials*economy.failureMaterialRatio);
      if(success){
        s.profile.items.push(...loot);
        const returning=new Set(s.profile.items.map(i=>i.uid));
        s.profile.slots=Object.fromEntries(Object.entries(r.slots).map(([slot,uid])=>[slot,returning.has(uid)?uid:'']));
      }
      s.profile.materials+=materials;
      s.lastReport={runId:r.id,seed:r.seed,outcome,success,roster:r.roster,materials,earnedMaterials:r.materials,loot,lost,discardedSupply:r.supply,details:copy(details)};
      s.run=null;
    });
  }
}
