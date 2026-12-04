import {unit} from '../enemies/geometry.js';
import {imageAsset} from '../world.js';
import {rules,items,skills} from './catalog.js';
import {pose} from './poses.js';

export async function loadHeroArt(){
  const base='./art/combat/',cache=new Map();
  const [atlas,body,gear,visor,equipment,rifle]=await Promise.all([fetch(base+'atlas.json').then(r=>r.json()),
    ...['body','gear','visor','equipment'].map(id=>imageAsset(base+id+'.png',cache)),imageAsset(base+'items/reflector.png',cache)]);
  return {atlas,body,gear,visor,equipment,rifle};
}
const tau=Math.PI*2,teal='#70f6de',amber='#ffc278',rose='#ff837b';
function ring(c,x,y,r,color){
  c.strokeStyle=color;c.beginPath();c.arc(Math.round(x),Math.round(y),r,0,tau);c.stroke();
}
function shape(c,o,u,s,color){
  c.save();c.translate(Math.round(o.x),Math.round(o.y));c.rotate(Math.atan2(u.y,u.x));
  c.fillStyle=color+'18';c.strokeStyle=color+'bc';c.beginPath();
  if(s.shape==='rect')c.rect(0,-s.width/2,s.range,s.width);
  else if(s.shape==='sector'){c.moveTo(0,0);c.arc(0,0,s.range,-s.angle/2,s.angle/2);c.closePath();}
  else c.arc(0,0,s.range,0,tau);
  c.fill();c.stroke();c.restore();
}
export class BattleView{
  constructor(session){this.s=session;this.reset();}
  reset(){this.fx=[];this.shake=0;this.lastHit=null;}
  sound(id){
    if(!this.s.panel?.sound||!this.audio)return;
    const buffer=this.samples?.get(id);
    if(buffer){const ctx=this.audio,node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;
      gain.gain.value=id==='beamPulse'?.15:.22;node.connect(gain);gain.connect(ctx.destination);node.start();return;}
    const a=this.audio,o=a.createOscillator(),g=a.createGain(),f=({shot:610,slash:260,thrust:315,emp:115,hit:185,guard:540,dash:380,reload:420,holyHit:260,holySlash:440,holyRise:700,holyBeam:142,charge:830,revive:960})[id]||335;
    const rise=['charge','revive','holyRise'].includes(id),long=id==='holyBeam'||id==='revive',duration=long?.27:rise?.15:.105;
    o.type=id==='shot'?'square':id==='holyHit'?'sawtooth':'triangle';o.frequency.setValueAtTime(f,a.currentTime);
    o.frequency.exponentialRampToValueAtTime(f*(rise?1.62:.48),a.currentTime+duration*.85);
    g.gain.setValueAtTime(id==='holyHit'?.014:.035,a.currentTime);g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+duration);
    o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+duration+.01);
  }
  enableAudio(){
    try{
      this.audio??=new AudioContext();this.audio.resume().catch(()=>{});
      if(!this.samples){
        this.samples=new Map();
        const cues=this.s.squadView.art.atlas.audio||{};
        for(const [id,url] of Object.entries(cues))fetch(url).then(r=>{if(!r.ok)throw Error(url);return r.arrayBuffer();})
          .then(bytes=>this.audio.decodeAudioData(bytes)).then(buffer=>this.samples.set(id,buffer)).catch(()=>{});
      }
    }catch{}
  }
  event(kind,e){
    const fx=(type,data,life)=>this.fx.push({type,...data,life,age:0});
    if(kind==='hit'){
      if(e.loss||e.absorbed)fx('number',{x:e.target.x,y:e.target.y-(e.target.type==='heavy'?50:37),label:e.loss?'−'+e.loss:'◇ '+e.absorbed,color:e.target===this.s.p?rose:e.absorbed&&!e.loss?teal:amber},.59);
      if(e.target===this.s.p){this.shake=.12;this.lastHit=this.s.core.time;this.sound('hit');}
    }else if(kind==='echo')fx('emp',e,.26);
    else if(kind==='impact')fx('impact',e,.12);
    else if(kind==='release'&&!e.actor.template){fx(e.spec.fx,e,.19);this.sound(e.spec.fx);}
  }
  tick(dt){
    this.shake=Math.max(0,this.shake-dt);
    for(const f of this.fx)f.age+=dt;
    this.fx=this.fx.filter(f=>f.age<f.life);
  }
  hero(c){
    const {p,core,hero}=this.s,base=pose(p,core.time*1000,hero.atlas),x=Math.round(p.x),y=Math.round(p.y);
    const draw=img=>c.drawImage(img,base.sx,base.sy,64,64,x-32,y-50,64,64);
    const weapon=items[p.gear.weapon];
    let aim=p.action?.u||p.aim;
    if(!p.action&&weapon?.wield?.muzzle&&this.s.pointer)aim=unit({x:base.hand.x,y:base.hand.y+rules.bulletHeight},this.s.aimPoint());
    const angle=Math.atan2(aim.y,aim.x);
    const weaponDraw=()=>{
      if(!p.hp||!weapon?.wield)return;
      const {row,pivot,restAngle=0}=weapon.wield;
      let swing=restAngle;
      if(p.action?.spec.fx==='slash'){
          const k=p.action;
          swing=k.released?-1+Math.min(1,(k.age-k.spec.windup)/.12)*2.1:-.45-Math.min(1,k.age/k.spec.windup)*.6;
      }else if(p.action?.spec.fx==='thrust')swing=0;
      else if(p.action?.spec.fx==='reload')swing=-.85;
      c.save();c.translate(Math.round(base.hand.x),Math.round(base.hand.y));c.rotate(angle+swing);
      if(aim.x<0)c.scale(1,-1);
      c.drawImage(weapon.wield.image==='rifle'?hero.rifle:hero.equipment,0,16*row,32,16,-pivot[0],-pivot[1],32,16);c.restore();
    };
    c.save();c.fillStyle='#10192588';c.beginPath();c.ellipse(x+1,y+1,p.hp?11:17,3,0,0,tau);c.fill();
    const behind=p.facing==='back'||(p.facing==='left'&&aim.y<-.45);
    if(behind)weaponDraw();
    if(this.lastHit!==null&&core.time-this.lastHit<.13)c.filter='brightness(1.65)';
    draw(hero.body);draw(hero.gear);if(p.gear.optic)draw(hero.visor);
    c.filter='none';if(!behind)weaponDraw();
    if(p.shield>0){c.strokeStyle=teal;c.fillStyle='#54cebf18';c.beginPath();c.ellipse(x,y-16,19,24,0,0,tau);c.fill();c.stroke();}
    c.restore();
  }
  collect(c,sorted){
    const {core,p}=this.s;
    c.save();
    for(const z of core.zones)shape(c,z,z.u,z.spec,'#ffa171');
    if(p.action&&!p.action.released&&p.action.spec.shape){
      const k=p.action;shape(c,k.spec.aim==='position'?k.point:k.spec.aim==='lock'?k.target:p,k.u,k.spec,'#a2d2c6');
    }
    for(const b of core.bullets){
      sorted.push({sortY:b.y,id:1e7,draw:c=>{
        c.strokeStyle=teal;c.lineWidth=2;c.beginPath();c.moveTo(b.x-b.u.x*7,b.y-rules.bulletHeight-b.u.y*7);
        c.lineTo(b.x,b.y-rules.bulletHeight);c.stroke();c.lineWidth=1;c.fillStyle='#e9ffdf';c.fillRect(Math.round(b.x),Math.round(b.y-rules.bulletHeight),2,2);
      }});
    }
    for(const f of this.fx){
      const o=f.origin||f,progress=f.age/f.life;
      if(['slash','thrust','emp'].includes(f.type)){
        c.save();c.globalAlpha=1-progress;shape(c,o,f.u,f.spec,f.type==='emp'?teal:amber);
        if(f.type==='emp')ring(c,o.x,o.y,Math.max(1,progress*f.spec.range),teal);
        c.restore();continue;
      }
      if(f.type==='number')continue;
      sorted.push({sortY:o.y+2,id:1e7,draw:ctx=>{
        ctx.save();ctx.globalAlpha=1-progress;
        if(f.type==='shot'||f.type==='impact'){
          const px=Math.round(o.x),py=Math.round(o.y-rules.bulletHeight);ctx.fillStyle=f.type==='shot'?amber:teal;
          ctx.fillRect(px-4,py-1,9,2);ctx.fillRect(px-1,py-4,2,8);ctx.fillStyle='#fff3cd';ctx.fillRect(px-1,py-1,3,3);
        }else if(f.type==='lock'){ctx.strokeStyle=teal;ctx.beginPath();ctx.moveTo(o.x,o.y-16);ctx.lineTo(f.point.x,f.point.y-16);ctx.stroke();}
        else if(['dash','heal','guard','reload'].includes(f.type))ring(ctx,o.x,o.y-9,3+progress*13,teal);
        ctx.restore();
      }});
    }
    c.restore();
  }
  overlay(c){
    const s=this.s,p=s.p;
    c.save();c.font='bold 9px monospace';c.textAlign='center';
    for(const f of this.fx.filter(f=>f.type==='number')){
      c.globalAlpha=Math.min(1,(f.life-f.age)*6);const y=Math.round(f.y-f.age*20);
      c.lineWidth=2;c.strokeStyle='#15212b';c.strokeText(f.label,f.x,y);c.fillStyle=f.color;c.fillText(f.label,f.x,y);
    }
    c.globalAlpha=1;c.lineWidth=1;
    const charge=p.gearCharge;
    if(p.hp>0&&charge&&(charge.interruptShot||charge.shieldCounter||charge.dashShot)){
      const label=charge.interruptShot?'接力 +12':charge.shieldCounter?'反击 +10':'机动 +9';
      c.font='bold 9px system-ui';c.lineWidth=3;c.strokeStyle='#13202c';c.fillStyle='#ffe29b';
      c.strokeText(label,Math.round(p.x),Math.round(p.y)-47);c.fillText(label,Math.round(p.x),Math.round(p.y)-47);
      c.lineWidth=1;c.font='bold 9px monospace';
    }
    for(const a of s.core.actors){
      if(!a.hp)continue;
      const tag=a.effects.stun?'✦':a.effects.burn?'▲':a.effects.slow?'≈':a===p.marked?'⌖':'';
      if(tag){c.fillStyle=a.effects.burn?amber:teal;c.fillText(tag,a.x,a.y-(a.type==='heavy'?61:39));}
      if(s.panel.debug){
        ring(c,a.x,a.y,a.radius,rose);c.strokeStyle=teal;c.strokeRect(a.x-6-(a.def?.padding||0),a.y-3-(a.def?.padding||0),12+2*(a.def?.padding||0),5+2*(a.def?.padding||0));
        c.fillStyle='#def1df';c.fillText((a.state||'hero')+' '+Math.ceil(a.hp),a.x,a.y+13);
      }
    }
    if(s.panel.debug){
      const r=s.renderer,cross=r.camera;
      c.strokeStyle='#e9b98c8c';for(const q of s.world.solids.query(cross.x,cross.y,r.canvas.width,r.canvas.height))c.strokeRect(q.x,q.y,q.w,q.h);
      const skill=skills[p.bindings.primary];if(skill?.shape)shape(c,p,p.aim,skill,amber);
    }
    c.restore();
  }
}
