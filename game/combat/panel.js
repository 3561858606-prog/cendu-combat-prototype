import {items,skills,slots,slotNames} from './catalog.js';
const $=id=>document.getElementById(id);
const resourceNames={stamina:'体力',energy:'能量',mana:'法力',ammo:'弹药'};
const actions=[['LMB','primary'],['R','special'],['空格','dash'],['Q','q'],['E','e'],['C','aux']];
export class BattlePanel{
  constructor(session){
    this.s=session;this.open=false;this.debug=false;this.sound=false;this.frameMs=16.67;
    document.body.classList.add('battle');$('tactical').hidden=false;
    this.selects={};
    for(const [slot,type] of Object.entries(slots)){
      const label=document.createElement('label');label.textContent=slotNames[slot];
      const select=document.createElement('select');select.id='equip-'+slot;select.add(new Option('空槽',''));
      for(const [id,data] of Object.entries(items))if(data.slot===type)select.add(new Option(data.name,id));
      select.onchange=()=>{if(!session.equip(slot,select.value))session.flash('此组件已装在另一槽位');this.sync();};
      this.selects[slot]=select;label.append(select);$('gearSlots').append(label);
    }
    this.buttons=actions.map(([key,binding])=>{
      const b=document.createElement('button');b.innerHTML='<kbd></kbd><span></span><small></small><i></i>';b.firstChild.textContent=key;
      b.onclick=()=>session.request(binding);$('hotbar').append(b);return b;
    });
    $('gearButton').onclick=()=>this.toggle();$('gearClose').onclick=()=>this.toggle();
    $('trainButton').onclick=()=>{if(!session.paused&&session.p.hp>0)session.training();};
    $('debugButton').onclick=()=>this.toggleDebug();
    $('soundButton').onclick=()=>{this.sound=!this.sound;if(this.sound)session.view.enableAudio();$('soundButton').textContent='声音'+(this.sound?'开':'关');$('soundButton').setAttribute('aria-pressed',String(this.sound));};
    $('restartButton').onclick=()=>session.restart();
    $('controls').innerHTML='<span><kbd>WASD</kbd> 移动</span><span><kbd>Shift</kbd> 奔跑</span><span><kbd>F</kbd> 交互</span>';
  }
  sync(){
    const p=this.s.p;
    for(const [slot,select] of Object.entries(this.selects)){
      select.value=p.gear[slot]||'';
      for(const opt of select.options)opt.disabled=!!opt.value&&Object.entries(p.gear).some(([key,value])=>key!==slot&&value===opt.value);
    }
    this.update();
  }
  reset(){this.open=false;$('loadout').hidden=true;$('defeat').hidden=true;this.sync();}
  toggle(){
    if(this.s.failed||this.s.chart||this.s.p.hp<=0)return;
    this.open=!this.open;$('loadout').hidden=!this.open;this.s.clearInput();this.sync();
    if(this.open)$('equip-weapon').focus();else this.s.renderer.canvas.focus();
  }
  toggleDebug(){this.debug=!this.debug;$('debugReadout').hidden=!this.debug;$('debugButton').setAttribute('aria-pressed',String(this.debug));}
  fail(){$('defeat').hidden=false;$('result').textContent='本次击破 '+this.s.kills+' 台机械敌人';$('restartButton').focus();}
  update(){
    const {p,sim,kills}=this.s;
    $('health').textContent=Math.ceil(p.hp)+' / '+p.stats.hp+ (p.shield?'  ◇ '+p.shield:'');
    $('healthBar').style.width=(100*p.hp/p.stats.hp)+'%';
    $('equippedName').textContent=items[p.gear.weapon]?.name||'徒手';
    $('weaponIcon').style.backgroundPositionY=-(items[p.gear.weapon]?.icon||0)*32+'px';
    $('weaponIcon').style.visibility=p.gear.weapon?'visible':'hidden';
    $('killCount').textContent='击破 '+kills;
    $('resources').textContent=Object.entries(p.grants).map(([key,g])=>resourceNames[key]+' '+Math.floor(p.pools[key]+.00001)+'/'+g.max).join('　');
    for(const [i,[,bind]] of actions.entries()){
      const id=p.bindings[bind],d=skills[id],b=this.buttons[i],cd=p.cooldowns[id]||0;
      const combined=p.bindings.aux&&p.bindings.aux===p.bindings.q;
      b.hidden=bind==='aux'&&combined;
      b.children[0].textContent=bind==='q'&&combined?'Q / C':actions[i][0];
      const item=items[p.gear[bind==='primary'?'weapon':bind]];
      b.children[3].hidden=item?.icon===undefined;
      if(item?.icon!==undefined)b.children[3].style.backgroundPositionY= -item.icon*16+'px';
      b.children[1].textContent=d?.name||'空';b.children[2].textContent=cd>0?cd.toFixed(1)+'s':'';
      b.style.setProperty('--cool',cd&&d?.cooldown?100*cd/d.cooldown+'%':'0%');
      b.disabled=!d||this.s.paused||p.hp<=0;
    }
    if(this.debug)$('debugReadout').textContent='FPS '+Math.round(1000/this.frameMs)+' · '+this.frameMs.toFixed(1)+' ms\n活动 '+sim.enemies.filter(e=>!e.sleep&&e.hp).length+' / '+sim.enemies.length+' · 弹道 '+(this.s.core.bullets.length+sim.shots.length)+'\n'+(p.action?.id||'ready')+' · tick '+this.s.steps;
  }
}
