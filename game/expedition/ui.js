import {gearCatalog,describeItem,upgradeCost,salvageValue,compatibleSlots,compareItems,qualities} from './gear.js';
import {slotNames} from '../combat/catalog.js';
import {missions} from './routes.js';
import {operationOptions} from './operations.js';
import {MODIFIERS,offerModifiers} from './modifiers.js';
import {EVENT_TYPES,eventHint} from './challenges.js';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const resultNames={death:'行动失败',abandon:'已放弃远征',extract:'提前撤离成功',victory:'中央安保机已击破'};
const allyNames={lia:'莉娅',novi:'诺薇'};
const titles={nearby:'选择现场交互',camp:'港务测绘站',bag:'背包与构筑',codex:'发现图鉴',pause:'远征暂停',orders:'街区行动图',abandon:'放弃本次远征？',rest:'前线休整',mods:'选择局内改装',report:'远征结算',box:'检查装备箱',boss:'中央安保机',extract:'呼叫撤离',objective:'行动简报',event:'街区事件',storage:'存档需要处理'};
export class ExpeditionPanel {
  constructor(exp){
    this.exp=exp;this.root=$('expModal');this.list=$('expBody');this.footer=$('expFooter');this.notice=$('expNotice');
    $('gearButton').onclick=()=>this.show(exp.running?'bag':'camp');
    $('trainButton').hidden=true;$('expPause').hidden=false;$('expPause').onclick=()=>this.show('pause');
    $('expObjective').onclick=()=>this.show('orders');
    document.body.classList.add('expedition');
    const legend=document.querySelector('#chart .legend');legend.replaceChildren();
    for(const text of ['◆ 主目标','? 可选事件','+ 休整','▣ 装备箱','↑ 撤离','! 安保机','虚线 当前追踪路线'])legend.append(make('span',text));
  }
  text(str,tag='p',parent=this.list,cls=''){const el=make(tag,str,cls);parent.append(el);return el;}
  group(cls,parent=this.list){const el=make('div',null,cls);parent.append(el);return el;}
  button(label,fn,{parent=this.footer,cls='',disabled=false,id=''}={}){
    const b=make('button',label,cls);b.type='button';if(id)b.dataset.action=id;
    b.disabled=disabled;b.onclick=()=>{this.exp.error='';fn();this.notice.textContent=this.exp.error||'';};parent.append(b);return b;
  }
  close(){
    const x=this.exp;
    if(x.screen==='mods'||x.screen==='storage')return;
    if(x.screen==='report')return this.show('camp');
    if(!x.running)return this.show('camp');
    this.show(x.screen==='abandon'?'pause':'');
  }
  show(screen){
    const x=this.exp;
    if(screen==='storage')x.persistenceBlocked=true;
    if(x.persistenceBlocked)screen='storage';
    x.screen=screen;x.b.clearInput();this.root.hidden=!screen;this.confirm=null;this.notice.textContent='';
    document.body.classList.toggle('exp-dialog',!!screen);
    if(screen){this.render();this.root.focus({preventScroll:true});}
    else x.b.renderer.canvas.focus({preventScroll:true});
    this.hud();
  }
  render(){
    const x=this.exp,s=x.screen;
    $('expTitle').textContent=titles[s]||'';this.list.replaceChildren();this.footer.replaceChildren();
    this.notice.textContent=x.error||(!x.store.readable?x.store.error:'');
    const fn=this[s];if(typeof fn==='function')fn.call(this);
    if(!['camp','mods','report','storage','pause'].includes(s))this.button(x.running?'返回街区':'返回营地',()=>this.close(),{id:'back'});
  }
  camp(){
    const x=this.exp,store=x.store,p=store.state.profile,r=x.run;
    this.text(r?'远征进度已保存':'营地准备','h3');
    this.text(r?'种子 '+r.seed+' · '+(r.world?.route.completed||0)+'/2 项主要目标 · 随队 '+(r.roster.map(k=>allyNames[k]).join('、')||'单人'):
      '在两个地区完成任务。第一项目标后可回港撤离，两项完成后可前往七号试验场。');
    if(!r){
      this.text('出战队伍','h4');
      const group=this.group('crew');
      for(const [id,name,desc] of [['lia','圣光勇者 · 莉娅','近身破招 / 直线光束'],['novi','量子博士 · 诺薇','远程火控 / 炮台与屏障']]){
        const label=make('label'),c=make('input');c.type='checkbox';c.value=id;c.checked=p.roster.includes(id);
        c.onchange=()=>{const selected=[...group.querySelectorAll(':checked')].map(v=>v.value);if(!x.check(store.setRoster(selected)))c.checked=!c.checked;this.notice.textContent=x.error||'';};
        const sprite=make('i',null,'crew-pixel '+id);sprite.setAttribute('aria-hidden','true');label.append(sprite,c,make('b',name),make('small',desc));group.append(label);
      }
      this.text('诺薇在场时岑渡防御 +1。莉娅打断蓄力后，诺薇恢复 6 供能，浮游炮优先攻击该目标 2.5 秒。两次接力相隔至少 5 秒。');
      this.text('当前主武器　'+(gearCatalog[store.loadout().weapon]?.name||'空槽')+'　／　强化材料 '+p.materials);
      this.button('整备装备',()=>this.show('bag'),{id:'bag'});
    }
    this.button(r?'继续远征':'出发探索',()=>r?x.enter():x.start(store.state.profile.roster),{cls:'primary',id:r?'continue':'depart',disabled:!store.readable});
    this.button('图鉴',()=>this.show('codex'),{id:'codex'});
    if(store.state.lastReport)this.button('上次行动报告',()=>this.show('report'));
    const link=make('a','进入旧版战斗演练');link.href='?mode=training';this.footer.append(link);
    this.text('WASD 移动，Shift 奔跑，鼠标普攻，R 武器动作，空格闪避，Q / E 主动技能。F 交互，M 地图，J 追踪，G 背包，Esc 暂停。','small');
  }
  bag(){
    const x=this.exp,store=x.store,current=x.run||store.state.profile,bag=store.inventory();
    this.text('长期材料 '+store.state.profile.materials+(x.run?'　／　本局材料 '+x.run.materials+'　／　补给 '+x.run.supply:''),'p');
    const grid=this.group('bag-grid'),left=this.group('bag-list',grid),right=this.group('item-details',grid);
    if(!bag.some(i=>i.uid===this.selected))this.selected=bag[0]?.uid;
    for(const item of bag){
      const slot=Object.keys(current.slots).find(k=>current.slots[k]===item.uid);
      this.button((slot?'◆ ':'')+gearCatalog[item.def].name+'　+'+item.rank,()=>{this.selected=item.uid;this.confirm=null;this.render();},{parent:left,cls:item.uid===this.selected?'selected':'',id:'item-'+item.uid});
    }
    const item=bag.find(i=>i.uid===this.selected);
    if(!item){this.text('背包为空。', 'p',right);return;}
    const def=gearCatalog[item.def],used=Object.keys(current.slots).find(k=>current.slots[k]===item.uid);
    this.text(def.name,'h3',right);this.text(describeItem(item),'p',right);
    this.text(item.temporary?'试验借用 · 本局结束回收':x.run?.loot.some(i=>i.uid===item.uid)?'本局缴获 · 成功撤离入库':'营地库存 · 随队保留','small',right);
    const update=(ok)=>{if(x.check(ok)){if(x.running)x.syncGear();this.render();}};
    for(const slot of compatibleSlots(item.def)){
      if(slot===used){this.button('卸下 · '+slotNames[slot],()=>update(store.unequip(slot)),{parent:right,id:'unequip-'+slot});continue;}
      const old=bag.find(i=>i.uid===current.slots[slot]);
      this.text(slotNames[slot]+'　'+compareItems(item,old),'small',right);
      this.button('装入 '+slotNames[slot],()=>update(store.equip(item.uid,slot)),{parent:right,id:'equip-'+slot});
    }
    if(!x.run){
      const cost=upgradeCost(item);
      this.button(cost===null?'强化已满':'强化至 +'+(item.rank+1)+' · '+cost+' 材料',()=>update(store.upgrade(item.uid)),{parent:right,disabled:cost==null||store.state.profile.materials<cost,id:'upgrade'});
      if(!used)this.destructive('熔炼 · 回收 '+salvageValue(item)+' 材料','smelt',()=>update(store.smelt(item.uid)),right);
    }
    if(!used&&(!x.run||x.run.loot.some(i=>i.uid===item.uid)))this.destructive('丢弃装备','discard',()=>update(store.discard(item.uid)),right);
    this.button('装备图鉴',()=>this.show('codex'));
  }
  destructive(label,id,act,parent){
    const armed=this.confirm===id;
    this.button(armed?'确认'+label:label,()=>{if(armed){this.confirm=null;act();}else{this.confirm=id;this.render();}},{parent,id,cls:armed?'danger':''});
  }
  codex(){
    const x=this.exp,seen=x.store.state.profile.discovered;
    this.text('装备发现 '+Object.keys(gearCatalog).filter(k=>seen.includes(k)).length+' / '+Object.keys(gearCatalog).length+'　·　即使行动失败，发现记录仍然保留。');
    const list=this.group('codex-list');for(const [id,def] of Object.entries(gearCatalog)){
      const cell=this.group('catalog-entry',list);this.text(seen.includes(id)?def.name:'未鉴定 · '+Object.keys(slotNames).filter(k=>compatibleSlots(id).includes(k)).map(k=>slotNames[k])[0],'strong',cell);
      this.text(seen.includes(id)?def.description:'在街区战利品中发现。','small',cell);
    }
    const records=seen.filter(id=>!gearCatalog[id]);if(records.length)this.text('行动发现　'+records.join('、'));
  }
  pause(){
    const x=this.exp;this.text('模拟已暂停。保存退出可从当前位置继续，包括冷却、在途攻击与场上装置。');
    this.button('继续行动',()=>this.show(''),{id:'resume',cls:'primary'});this.button('保存并返回营地',()=>x.saveExit(),{id:'save-exit'});
    this.button('查看行动图',()=>this.show('orders'));this.button('放弃远征',()=>this.show('abandon'),{id:'abandon'});
  }
  abandon(){this.text('本局尚未入库的装备将失去，保留一半本局材料。');this.button('确认放弃',()=>this.exp.settle('abandon'),{cls:'danger',id:'confirm-abandon'});}
  storage(){this.text(this.exp.error||'写入失败。刷新后可继续上一次成功保存的位置。');this.button('重新读取存档',()=>location.reload(),{cls:'primary'});}
  report(){
    const r=this.exp.store.state.lastReport;if(!r)return;
    this.text(resultNames[r.outcome],'h3');
    const d=r.details;this.text('种子 '+r.seed+'　·　行动 '+Math.floor((d.elapsed||0)/60)+' 分 '+Math.floor(d.elapsed%60)+' 秒');
    this.text('主要目标 '+d.completed+'/2　／　击破 '+d.kills+'　／　支线完成 '+d.events);
    this.text('材料入库 '+r.materials+' / '+r.earnedMaterials+'　·　已清除补给 '+r.discardedSupply);
    for(const [title,list] of [['带回装备',r.loot],['失去或归还',r.lost]]){
      this.text(title+'　'+list.length+' 件','h4');if(list.length)this.text(list.map(i=>qualities[i.quality].name+' '+gearCatalog[i.def].name).join('、'));
    }
    this.text('本局改装　'+(d.mods?.map(k=>MODIFIERS[k].name).join('、')||'无'));
    this.button('返回营地',()=>this.show('camp'),{cls:'primary',id:'camp'});
  }
  nearby(){
    const x=this.exp,list=this.group('option-list');
    for(const m of this.nearOptions)this.button(m.glyph+'　'+m.label,()=>{this.show('');x.interact(m);},{parent:list,id:'near-'+m.id});
  }
  orders(){
    const x=this.exp,r=x.route;this.text('主目标 '+r.completed+'/2 · '+x.taskText(),'h3');
    const marks=x.markers().filter(m=>m.kind!=='drop'),list=this.group('option-list');
    for(const m of marks)this.button(m.glyph+'　'+m.label+'　·　'+Math.round(Math.hypot(m.x-x.b.p.x,m.y-x.b.p.y)/16)+' 格',()=>x.track(m.id),{parent:list,id:'track-'+m.id});
    this.text('点击地点即可切换追踪。M 打开全图查看各标记的位置。');
    this.text('已选改装　'+(r.mods.map(id=>MODIFIERS[id].name).join('、')||'无'));
  }
  mods(){
    const x=this.exp,p=x.route.pending[0];this.text('选取一项，持续到本次远征结束。');
    const list=this.group('option-list');this.button('保存并返回营地',()=>x.saveExit(),{id:'save-exit'});
    for(const id of p.options)this.button(MODIFIERS[id].name+'　'+MODIFIERS[id].description,()=>x.takeMod(id),{parent:list,id:'mod-'+id});
  }
  box(){
    const x=this.exp,box=this.target;this.text(box.label,'h3');this.text('选取一件装备并获得 3 补给。打开背包后可选择替换槽位。');
    const list=this.group('option-list');for(const id of box.options)this.button(gearCatalog[id].name+'　'+gearCatalog[id].description,()=>x.box(box,id),{parent:list,id:'loot-'+id});
  }
  objective(){
    const x=this.exp,t=this.target,m=missions[t.type];
    this.text(m.name+' · '+m.steps[t.stage],'h3');
    this.text('地点　'+t.stops[t.stage].district+'　／　进度 '+(t.stage+1)+' / '+t.stops.length);
    this.text('清除起点护卫后，前往地图上的接驳标记。装置沿街推进时可分头搜索装备、参加支线或休整；贴近装置和使用沿路加速器可缩短行程。');
    this.text((t.stage?'完成主要目标获得 7 材料':'完成首段获得 3 材料')+'、4 补给及一项局内改装。无兼容改装时额外获得 3 材料。');
    for(const op of operationOptions(t))this.button(op.label+'　'+op.description,()=>x.activateObjective(op.id),{parent:this.list,cls:'route-choice',id:op.id==='mapped'?'start-objective':'start-breach'});
  }
  event(){
    const x=this.exp,e=this.target,spec=EVENT_TYPES[e.type];this.text(spec.name,'h3');
    if(e.status!=='ready'){this.text(eventHint(e));return;}
    if(spec.choices.some(op=>op.reward.includes('改装')))this.text('改装无可用候选时，返还 3 强化材料。','small');
    const list=this.group('option-list');
    for(const op of spec.choices)this.button(op.label+'　'+op.risk+'　'+op.reward,()=>{if(!x.choose(e,op.id))x.error='当前条件无法执行此选项';},{parent:list,id:'event-'+op.id});
  }
  rest(){
    const x=this.exp,p=this.target,open=x.safe(p);this.text(p.label,'h3');
    this.text((open?'区域安全':'近处仍有敌人，需先脱战')+'　·　复活剩余 '+p.revive+' 次　·　额外服务剩余 '+p.service+' 次');
    this.button('复活阵亡队友',()=>x.service(p,'revive'),{disabled:!open||!p.revive||!x.b.party.members.some(a=>!a.hp),id:'revive'});
    this.button('恢复 58% 生命并补充资源',()=>x.service(p,'heal'),{disabled:!open||!p.service,id:'heal'});
    const available=offerModifiers(x.route.mods,x.run.seed,x.run.roster,x.store.loadout()).length>0;
    this.button(available?'采购一项改装 · 6 补给':'暂无兼容改装',()=>x.service(p,'mod'),{disabled:!open||!p.service||x.run.supply<6||!available,id:'service-mod'});
  }
  boss(){
    this.text('七号试验场 · 中央安保机','h3');
    this.text('进入战斗前可调整装备和队友自动权限。锁定充能时可尝试打断；冲压红区亮起后横移；散热时集中输出或优先清理维修机。');
    this.button('解除首领封锁',()=>this.exp.activateBoss(),{cls:'danger',id:'start-boss'});
  }
  extract(){
    const x=this.exp;this.text('返回港务测绘站，将本局缴获的永久装备与 '+x.run.materials+' 材料入库。局内改装、借用装备和补给清除。');
    this.button('确认撤离',()=>x.settle('extract'),{cls:'primary',id:'extract'});
  }
  hud(){
    const x=this.exp,r=x.route,card=$('expObjective');
    card.hidden=!x.running;$('expPause').hidden=!x.running;
    if(!x.running)return;
    const mark=x.focusMark();
    const heading=mark?['东','东南','南','西南','西','西北','北','东北'][(Math.round(Math.atan2(mark.y-x.b.p.y,mark.x-x.b.p.x)/(Math.PI/4))+8)%8]:'';
    const line=mark?heading+' '+Math.round(Math.hypot(mark.x-x.b.p.x,mark.y-x.b.p.y)/16)+' 格　'+mark.label:'';
    const status=r.events.find(e=>e.status==='active');
    card.children[0].textContent='远征目标　'+r.completed+'/2'+(r.completed?'　·　可撤离':'');
    card.children[1].textContent=x.taskText();card.children[2].textContent=status?eventHint(status):line;
    card.children[3].textContent='补给 '+x.run.supply+'　材料 '+x.run.materials+'　·　追踪地点 ›';
  }
}
