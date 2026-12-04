import {phaseName} from './variants.js';

const tau=2*Math.PI;
function disk(c,x,y,r) {
  c.beginPath();c.arc(x,y,r,0,tau);
}
function segment(c,a,b,height=0) {
  c.beginPath();c.moveTo(a.x,a.y-height);c.lineTo(b.x,b.y-height);c.stroke();
}
export function specialTell(c,e,sim) {
  const k=e.lock;
  if(!k||e.state!=='windup')return false;
  c.save();
  if(k.vent||k.repair) {
    c.strokeStyle=k.vent?'#79eddb':'#99ee95';c.lineWidth=1.5;c.setLineDash([3,3]);
    disk(c,e.x,e.y-4,(k.vent?28:13)+Math.sin(e.age*8)*3);c.stroke();
    const parent=k.repair&&sim.enemies.find(t=>t.id===e.challenge.parent&&t.hp>0);
    if(parent)segment(c,{x:e.x,y:e.y-12},{x:parent.x,y:parent.y-42});
  } else if(k.rays||k.rail) {
    c.strokeStyle=k.rail?'#fd514b60':'#65e5c8';c.lineWidth=k.rail?13:1;
    for(const ray of k.rays||[k])segment(c,k.start,ray.end, k.rail?0:16);
    if(k.rail){c.strokeStyle='#fff2b9';c.lineWidth=1;c.setLineDash([5,4]);segment(c,k.start,k.end);}
  } else {
    if(k.seals)for(const p of k.seals){c.strokeStyle='#ff894b';c.setLineDash([3,3]);disk(c,p.x,p.y,20);c.stroke();}
    c.restore();return false;
  }
  c.restore();return true;
}
export function hazardArt(c,h) {
  c.save();c.fillStyle=h.warm>0?'#ffb46b19':'#fa623529';c.strokeStyle=h.warm>0?'#f5b575':'#ff774b';
  if(h.warm>0)c.setLineDash([4,3]);
  disk(c,h.x,h.y,h.radius);if(h.inner){c.moveTo(h.x+h.inner,h.y);c.arc(h.x,h.y,h.inner,0,tau,true);}
  c.fill('evenodd');c.stroke();
  if(h.kind==='seal'&&h.warm<=0){
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3,x=Math.round(h.x+Math.cos(angle)*(h.radius-3)),y=Math.round(h.y+Math.sin(angle)*(h.radius-3));
      c.fillStyle='#402e37';c.fillRect(x-2,y-8,5,8);c.fillStyle='#ff8456';c.fillRect(x-1,y-8,3,5);c.fillStyle='#ffe0a1';c.fillRect(x-1,y-9,3,2);
    }
  }
  c.restore();
}
export function variantArt(c,art,e,clip,progress,dir,sprite) {
  if(!e.variant)return false;
  const x=Math.round(e.x),y=Math.round(e.y);
  if(e.variant==='securityBoss'){
    // Reuse the armored chassis and two unmanned pods, with an original articulated relay tower.
    const lift=clip==='death'?Math.floor(progress*17):Math.round(Math.sin(e.clipTime*5)*1.4);
    const heating=e.challenge.phase==='vent'&&e.state!=='death';
    const light=heating?'#6fecdc':'#ff8167',body='#334551',shadow='#192732',edge='#7f9b9d';
    c.save();c.translate(x,y);
    for(const sign of [-1,1]){
      const span=sign*25;
      c.fillStyle=shadow;c.fillRect(Math.min(0,span),-33+lift,25,8);
      c.fillStyle=edge;c.fillRect(Math.min(0,span),-33+lift,25,2);
      sprite(c,art,'drone',dir,clip,progress,span,-13+lift,.66);
      c.fillStyle=body;c.fillRect(span-3,-38+lift,6,16);
      c.fillStyle=light;c.fillRect(span-2,-38+lift,4,3);
    }
    sprite(c,art,'heavy',dir,clip,progress,0,0,1.22);
    if(clip!=='death'||progress<.54) {
      c.fillStyle=shadow;c.fillRect(-11,-63+lift,22,17);c.fillRect(-16,-57+lift,32,6);
      c.fillStyle=body;c.fillRect(-10,-62+lift,20,13);c.fillStyle=edge;c.fillRect(-9,-62+lift,18,2);
      c.fillStyle=light;c.fillRect(-8,-57+lift,16,3);c.fillStyle='#fff4cd';c.fillRect(-2,-57+lift,4,2);
      for(const sign of [-1,1]){c.fillStyle=edge;c.fillRect(sign*8,-71+lift,2,8);c.fillStyle=light;c.fillRect(sign*8-1,-72+lift,3,2);}
    }
    if(e.hp>0){
      c.font='bold 7px sans-serif';c.textAlign='center';c.fillStyle='#141e30';c.fillRect(-37,-89,74,12);
      c.fillStyle=light;c.fillText(phaseName[e.challenge.phase]||'中央安保机',0,-80);
    }
    c.restore();return true;
  }
  if(e.hp<=0)return false;
  if(e.variant==='repairDrone') {
    c.fillStyle='#8df2a4';c.fillRect(x-1,y-38,3,9);c.fillRect(x-4,y-35,9,3);return false;
  }
  const h=e.def.hitHeight+14;
  c.fillStyle='#1d2d37';c.fillRect(x-7,y-h-7,14,8);
  c.fillStyle=e.def.color;
  for(const sign of [-1,1]){
    c.fillRect(x+sign*5-1,y-h-6,3,4);c.fillRect(x+sign*3-1,y-h-3,3,3);
  }
  return false;
}
