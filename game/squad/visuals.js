import {imageAsset} from '../world.js';
import {unit,distance} from '../enemies/geometry.js';
import {beamArea} from './lia.js';
import {quantum} from './novi.js';
import {shapeHit} from '../combat/core.js';

export async function loadVisuals(){
  const fetchJSON=async path=>{const r=await fetch(path);if(!r.ok)throw Error(path);return r.json();};
  const [atlas,catalog,noviAtlas]=await Promise.all([fetchJSON('./art/squad/lia/actions.json'),fetchJSON('./art/vfx/catalog.json'),fetchJSON('./art/squad/novi/actions.json')]);
  const cache=new Map(),images={};
  const [sheet,noviSheet,devices]=await Promise.all([imageAsset('./art/squad/lia/actions.png',cache),imageAsset('./art/squad/novi/actions.png',cache),imageAsset('./art/squad/novi/devices.png',cache),
    ...Object.entries(catalog.effects).map(async ([key,e])=>{images[key]=await imageAsset('./art/vfx/'+e.sheet,cache);})]);
  return {atlas,sheet,novi:{atlas:noviAtlas,sheet:noviSheet,devices},effects:catalog.effects,images};
}
export function frameAt(times,ms,loop){
  const end=times.reduce((a,b)=>a+b,0);let p=Math.max(0,ms);
  if(loop)p%=end;
  for(let i=0;i<times.length;i++){if(p<times[i])return i;p-=times[i];}
  return times.length-1;
}
export function drawEffect(c,art,id,x,y,ms,{angle=0,sx=1,sy=sx,alpha=1,loop=false,flip=false,tint=0,frame}={}){
  const d=art.effects[id],image=art.images[id];if(!d||!image)return;
  const n=frame??frameAt(d.durations_ms,ms,loop||d.loop),[w,h]=d.cell;
  c.save();c.translate(Math.round(x),Math.round(y));c.rotate(angle);c.scale(sx,sy*(flip?-1:1));c.globalAlpha*=alpha;
  if(tint)c.filter='hue-rotate('+tint+'deg)';
  c.drawImage(image,(n%d.columns)*w,Math.floor(n/d.columns)*h,w,h,-d.anchor[0],-d.anchor[1],w,h);c.restore();
}
const keys=['front','back','left','right'];
export function drawActor(c,art,clip,dir,x,y,ms,opacity=1,frame){
  const a=art.atlas,d=a.clips[clip]||a.clips.idle,n=frame??frameAt(d.durations_ms,ms,d.loop);
  c.save();c.globalAlpha*=opacity;
  c.drawImage(art.sheet,(d.column+n)*a.cell[0],keys.indexOf(dir)*a.cell[1],...a.cell,
    Math.round(x-a.anchor[0]),Math.round(y-a.anchor[1]),...a.cell);c.restore();
}
function current(a,time){
  if(!a.hp)return ['death',a.deadTime*1000];
  if(time-a.revivedAt<.57)return ['revive',(time-a.revivedAt)*1000];
  if(time-a.hurtAt<.16&&a.stagger)return ['hit',(time-a.hurtAt)*1000];
  const k=a.action;
  if(k){
    if(a.id==='novi')return [k.id==='quantumBolt'?'attack':'cast',k.age*1000];
    if(k.id==='holySlash'){
      const powered=k.released?k.charged:a.charges>0,variant=k.released?k.variant:(a.swing^1);
      return [(powered?'empowered_':'slash_')+(variant?'b':'a'),k.age*1000];
    }
    if(k.id==='holyRise')return [k.released?'rise':'blink',k.released?80+(k.age-k.spec.windup)*1000:k.age*1000];
    if(k.id==='holyBeam'){
      if(!k.released)return ['beam_charge',k.age*1000];
      const elapsed=k.age-k.spec.windup;return elapsed<k.spec.duration?['beam',elapsed*1000]:['beam_end',(elapsed-k.spec.duration)*1000];
    }
  }
  if(a.walking)return ['move',a.stride*12];
  if(time-(a.lastCharge??-10)<.34)return ['charge',(time-a.lastCharge)*1000];
  return ['idle',time*1000];
}
export class SquadView{
  constructor(s,art){this.s=s;this.art=art;this.fx=[];this.after=[];}
  add(id,p,life,options={}){
    if(this.fx.length>=96)this.fx.shift();this.fx.push({id,x:p.x,y:p.y,age:0,life,options});
  }
  event(type,e){
    const hero=e.actor||e.source,member=this.s.party?.members.includes(hero),a=e.actor;
    if(type==='cast'&&member&&e.action.id==='holyBeam'){this.add('effHalo',a,.32,{sx:.68,alpha:.74});this.s.view.sound('charge');}
    if(type==='charge'){a.lastCharge=this.s.core.time;this.add('aura',{x:a.x,y:a.y-16},.40,{sx:.46,alpha:.8});this.add('glint',{x:a.x,y:a.y-31},.32,{sx:.40});this.s.view.sound('charge');}
    if(type==='blink'){this.s.view.sound('blink');
      for(let i=0;i<4;i++)this.after.push({a,x:e.from.x+(e.to.x-e.from.x)*i/4,y:e.from.y+(e.to.y-e.from.y)*i/4,age:0,life:.23-i*.025});
      this.add('blink',e.from,.27,{sx:.53});this.add('trail',e.to,.20,{sx:.48});
    }
    if(type==='deviceBuild'){this.add('quantumAssembly',e.origin,.57,{sx:.62});this.s.view.sound('guard');}
    if(type==='devicePack'){this.add('quantumBreak',{x:e.origin.x,y:e.origin.y-8},.33,{sx:.58});}
    if(type==='fieldAbsorb'){this.add('quantumWard',e.target,.33,{sx:.46,alpha:.8});}
    if(type==='deviceBoost'||type==='squadBond'){this.add('quantumAssembly',a,.5,{sx:.72});}
    if(type==='quantumShot'){this.add('quantumBreak',{x:e.origin.x,y:e.origin.y-13},.14,{angle:Math.atan2(e.u.y,e.u.x),sx:.32});}
    if(type==='release'&&member&&a.id==='lia'){
      if(e.id==='holySlash'){const rr=e.spec.range/35;this.add(e.charged?'arcPlus':'arc',a,.22,{angle:Math.atan2(e.u.y,e.u.x),sx:rr,flip:!!e.variant});
        if(e.charged)this.add('wave',a,.26,{sx:.85,sy:.48,alpha:.53});
      }else if(e.id==='holyRise'){this.add('pillar',e.origin,.33,{sx:.78});this.add('upper',e.origin,.29,{sx:.48,alpha:.72});}
      this.s.view.sound(e.charged?'holyEmpowered':e.id);
    }
    if(type==='beamPulse'){if(e.index===1)this.s.view.shake=Math.max(this.s.view.shake,.09);this.s.view.sound('beamPulse');}
    if(type==='hit'&&member&&e.hit){
      this.add('spark',{x:e.target.x,y:e.target.y-(e.target.def?.hitHeight||12)},.17,{sx:.45,alpha:.95});
      if(e.source.id==='lia'&&e.source.action?.id!=='holyBeam'){this.s.view.sound('holyHit');this.s.hitstop=Math.max(this.s.hitstop||0,.03);this.s.view.shake=Math.max(this.s.view.shake,.13);}
    }
    if(type==='revive'){this.add('regen',e.actor,.68,{sx:.72});this.s.view.sound('revive');}
  }
  tick(dt){for(const list of [this.fx,this.after]){for(const f of list)f.age+=dt;}this.fx=this.fx.filter(f=>f.age<f.life);this.after=this.after.filter(f=>f.age<f.life);}
  collect(c,sorted){
    const s=this.s,art=this.art,party=s.party;
    for(const a of party.members){
      const selected=party.selected===a,[clip,ms]=current(a,s.core.time);
      c.save();c.strokeStyle=selected?'#ffdd8b':'#9bafb0';c.globalAlpha=a.hp?.8:.28;c.beginPath();c.ellipse(Math.round(a.x),Math.round(a.y),10,4,0,0,Math.PI*2);c.stroke();c.restore();
      sorted.push({sortY:a.y,id:2e6+a.navIndex,draw:ctx=>{
        if(a.template.art==='lia')drawActor(ctx,art,clip,a.facing,a.x,a.y,ms,a.hp?1:Math.max(.32,1-a.deadTime*.55));
        else if(a.template.art==='novi')drawActor(ctx,art.novi,clip,a.facing,a.x,a.y,ms,a.hp?1:Math.max(.4,1-a.deadTime*.55));
        else if(a.template.draw)a.template.draw(ctx,a,{clip,ms});
        else{ctx.fillStyle=a.template.color||'#99c6d7';ctx.fillRect(Math.round(a.x)-4,Math.round(a.y)-9,8,8);}
        if(a.hp&&a.charges){
          ctx.fillStyle='#ffdd87';for(let i=0;i<a.charges;i++)ctx.fillRect(Math.round(a.x)-4+i*4,Math.round(a.y)-44,2,2);
          if(!a.action){const sign=['front','left'].includes(a.facing)?-1:1;ctx.fillStyle='#fff0ad';ctx.fillRect(Math.round(a.x)+sign*13,Math.round(a.y)-36,1,3);}
        }
      }});
      if(a.quantum){
        for(const d of a.quantum.slots){
          if(!d.kind)continue;
          const boost=a.quantum.boost>0,x=Math.round(d.x),y=Math.round(d.y);
          if(d.kind==='field'){
            const radius=quantum.field.radius*(boost?quantum.boost.range:1);
            c.save();c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fillStyle='#64ebda15';c.fill();
            c.strokeStyle=boost?'#ffd477ba':'#6ce1cf99';c.setLineDash([7,4]);c.lineDashOffset=-s.core.time*7;c.stroke();c.restore();
          }
          sorted.push({sortY:y,id:2100000+Number(d.id.split(':')[1]),draw:ctx=>{
            const row=d.kind==='field'?1:0,col=Math.floor(s.core.time*(boost?15:8))%6;
            ctx.drawImage(art.novi.devices,32*col,32*row,32,32,x-16,y-25,32,32);
            ctx.fillStyle='#20313c';ctx.fillRect(x-8,y-23,16,2);ctx.fillStyle=boost?'#ffe39c':'#85d9cf';ctx.fillRect(x-8,y-23,Math.ceil(16*d.hp/quantum.integrity),2);
          }});
        }
      }
      const k=a.action;
      if(k?.beam){const age=k.age-k.spec.windup;if(age>=0&&age<k.spec.duration){
        const orig=k.beam.origin,area=beamArea(s.core,orig,k.u,k.spec);
        const angle=Math.atan2(k.u.y,k.u.x),emitterHeight=13;
        c.save();c.translate(orig.x,orig.y);c.rotate(angle);c.fillStyle='#f5d18720';
        c.fillRect(0,-area.width/2,area.range,area.width);c.restore();
        drawEffect(c,art,'beam',orig.x,orig.y-emitterHeight,age*1000,{angle:Math.atan2(k.u.y,k.u.x),sx:area.range/160,sy:area.width/28,alpha:Math.min(1,(k.spec.duration-age)*9),loop:true});
      }}
    }
    for(const f of this.after)drawActor(c,art,'blink',f.a.facing,f.x,f.y,70,.35*(1-f.age/f.life));
    for(const f of this.fx){const d=art.effects[f.id],duration=d.durations_ms.reduce((p,n)=>p+n,0);
      sorted.push({sortY:f.y+3,id:3e6,draw:ctx=>drawEffect(ctx,art,f.id,f.x,f.y,Math.min(duration-1,duration*f.age/f.life),f.options)});}
    this.guide(c);
  }
  guide(c){
    const s=this.s,aim=s.party.aiming,a=aim?.actor;if(!a||!s.pointer)return;
    const point=s.squadPoint(),spec=a.template.skills?.[a.bindings[aim.key]];
    c.save();c.strokeStyle='#ffe8a5';c.fillStyle='#ffcf6622';c.lineWidth=1;
    if(spec?.shape==='rect'){
      const u=unit(a,point),area=beamArea(s.core,a,u,spec);
      for(const t of s.core.opponents(a))if(shapeHit(area,a,u,t)&&s.core.clear(a,t)){
        c.beginPath();c.ellipse(Math.round(t.x),Math.round(t.y),t.radius+2,4,0,0,Math.PI*2);c.stroke();
      }
      c.translate(a.x,a.y);c.rotate(Math.atan2(u.y,u.x));
      c.fillRect(0,-area.width/2,area.range,area.width);c.strokeRect(0,-area.width/2,area.range,area.width);
    }else if(spec?.aim==='position'){
      const validate=s.core.behavior(a,spec)?.canStart;
      const legal=distance(a,point)<=spec.castRange&&s.core.clear(a,point)&&(!validate||validate(s.core,a,{point}));
      c.strokeStyle=legal?'#83eaca':'#f58879';c.setLineDash([3,4]);
      c.beginPath();c.arc(a.x,a.y,spec.castRange,0,Math.PI*2);c.stroke();c.setLineDash([]);
      c.beginPath();c.arc(point.x,point.y,aim.key==='screen'?quantum.field.radius:aim.key==='recall'?quantum.recallRadius:7,0,Math.PI*2);c.stroke();
    }else if(spec?.aim==='lock'){
      c.setLineDash([4,4]);c.beginPath();c.arc(a.x,a.y,spec.castRange,0,2*Math.PI);c.stroke();c.setLineDash([]);
      const t=s.pickEnemy(point);if(t){const validate=s.core.behavior(a,spec)?.canStart;
        const valid=validate?validate(s.core,a,{target:t}):distance(a,t)<=spec.castRange&&s.core.clear(a,t);
        c.strokeStyle=valid?'#9af3b9':'#ff8177';c.strokeRect(t.x-11,t.y-25,22,28);}
    }else{c.strokeRect(Math.round(point.x)-5,Math.round(point.y)-5,10,10);}
    c.restore();
  }
}
