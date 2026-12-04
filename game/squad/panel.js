import {skills as sharedSkills} from '../combat/catalog.js';
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;};
const orders={follow:'跟随',guard:'驻守',retreat:'撤退',move:'移动',attack:'指定目标',focus:'全队集火',guardPoint:'定点驻守'};
export class SquadPanel{
  constructor(s){
    this.s=s;this.root=document.getElementById('partyPanel');this.root.hidden=false;
    this.head=node('button','','party-head');this.head.title='选择队友或展开指挥面板（1）';this.root.append(this.head);
    this.head.onclick=()=>{if(this.s.party.members.length){this.root.classList.toggle('expanded');this.update();}};
    this.status=node('div','','party-status');this.root.append(this.status);
    this.body=node('div','','party-body');this.root.append(this.body);
    this.list=node('select');this.list.setAttribute('aria-label','选择队友');this.body.append(this.list);
    this.list.onchange=()=>{s.party.select(s.party.members.find(a=>a.id===this.list.value));this.rebuild();};
    this.skills=node('div','','party-skills');this.body.append(this.skills);this.commands=node('div','','party-orders');this.body.append(this.commands);
    for(const [id,label] of Object.entries(orders)){
      const b=node('button',label);b.dataset.order=id;this.commands.append(b);b.onclick=()=>this.order(id);
    }
    const label=node('label','阵型 ');this.formation=node('select');this.formation.setAttribute('aria-label','小队阵型');
    for(const [k,n] of [['vanguard','前卫'],['line','并排'],['rear','后卫']])this.formation.add(new Option(n,k));
    this.formation.onchange=()=>{if(this.allowed())s.formation=s.party.formation=this.formation.value;};label.append(this.formation);this.body.append(label);
    this.hint=node('p');this.hint.setAttribute('role','status');this.root.append(this.hint);
  }
  allowed(){return this.s.commandOnline&&!this.s.paused&&this.s.p.hp>0;}
  show(){this.root.classList.add('expanded');}
  rebuild(){
    const p=this.s.party,a=p.selected;this.root.hidden=!p.members.length;this.forActor=a;this.list.replaceChildren(...p.members.map(m=>new Option(m.template.name,m.id)));this.list.value=a?.id||'';
    this.skills.replaceChildren();this.rows=[];
    if(!a)return;
    for(const [key,id] of Object.entries(a.bindings)){
      const spec=a.template.skills?.[id]||sharedSkills[id];if(!spec)continue;
      const row=node('div'),b=node('button'),label=node('label','自动 '),check=node('input');b.dataset.skill=key;if(spec.icon)b.style.backgroundImage='url('+spec.icon+')';check.type='checkbox';check.checked=a.auto[key];check.dataset.auto=key;
      b.onclick=()=>this.begin(key);check.onchange=()=>{if(this.allowed()){
        a.auto[key]=check.checked;this.s.partyPreferences.set(a.id,{...this.s.partyPreferences.get(a.id),[key]:check.checked});
      }};
      label.append(check);row.append(b,label);this.skills.append(row);this.rows.push({key,spec,b,check});
    }
    this.update();
  }
  begin(key){
    if(!this.allowed())return false;const ok=this.s.party.aim(key);this.show();this.update();
    if(!ok)this.s.flash('当前无法发动');return ok;
  }
  order(kind){
    if(!this.allowed())return;
    const p=this.s.party;p.cancel();
    if(['attack','focus','move','guardPoint'].includes(kind))this.begin(kind);
    else{p.order(p.selected,kind);this.update();}
  }
  key(code){
    if(code==='Escape'&&this.s.party.aiming){this.s.party.cancel();this.update();return true;}
    if(!this.allowed())return false;
    if(['Digit1','Digit2','Tab'].includes(code)){
      const p=this.s.party;if(!p.members.length)return false;
      p.select(p.members[code==='Digit1'?0:code==='Digit2'?Math.min(1,p.members.length-1):(p.members.indexOf(p.selected)+1)%p.members.length]);this.show();this.rebuild();return true;
    }
    const a=this.s.party.selected;
    const key=(a?.template.keys||{KeyZ:'rise',KeyX:'beam'})[code];
    if(key&&a?.bindings[key]){this.begin(key);return true;}
    const order=({KeyT:'follow',KeyY:'guard',KeyV:'retreat',KeyB:'focus',KeyN:'move'})[code];
    if(order){this.order(order);return true;}return false;
  }
  update(){
    const party=this.s.party,a=party?.selected;if(!a)return;
    if(this.forActor!==a||this.list.options.length!==party.members.length){this.rebuild();return;}
    if(this.root.hidden)this.root.hidden=false;
    const ok=this.allowed(),mode=orders[a.order.kind]||'自主';
    this.head.textContent=a.template.name+'　'+Math.ceil(a.hp)+' / '+a.stats.hp+'　▾';
    const pools=Object.entries(a.grants).map(([id,g])=>(id==='energy'?'供能':id)+' '+Math.floor(a.pools[id])+'/'+g.max);
    this.status.textContent=[a.hp?(a.effects.stun?'受控':mode):'倒下 · 安全休息区复活',a.template.describeStatus?.(a)||'',...pools].filter(Boolean).join('　');
    const other=party.members.filter(m=>m!==a).map(m=>m.template.name.split(' · ').at(-1)+' '+Math.ceil(m.hp)+' / '+m.stats.hp);
    if(other.length)this.status.textContent+='　｜ '+other.join('　');
    this.formation.value=party.formation;this.formation.disabled=!ok;
    for(const b of this.commands.children)b.disabled=!a.hp||!ok;
    for(const {key,spec,b,check} of this.rows){
      const cost=spec.cost?.energy;b.title=[cost?'消耗 '+cost+' 供能':'',spec.castRange?'距离 '+spec.castRange:'','冷却 '+spec.cooldown+' 秒'].filter(Boolean).join('　');
      const cd=a.cooldowns[a.bindings[key]]||0;b.textContent=spec.name+(cd>0?' '+cd.toFixed(1)+'s':'');
      b.disabled=!ok||!party.ready(a,key);check.checked=!!a.auto[key];check.disabled=!ok;
    }
    this.hint.textContent=!this.s.commandOnline?'装备全息眼镜可下达指令':party.aiming?(party.aiming.key==='rise'?'点选范围内的敌人':party.aiming.key==='beam'?'移动鼠标调整光束方向，点击释放':'点击战场确认')+' · Esc 取消':'';
  }
}
