import {loadVisuals,drawEffect,drawActor,frameAt} from './visuals.js';
import {imageAsset} from '../world.js';
const $=k=>document.getElementById(k),names={idle:'待机',move:'移动',slash_a:'挥斩 · 左',slash_b:'挥斩 · 右',empowered_a:'强化 · 左',empowered_b:'强化 · 右',charge:'被动积蓄',blink:'瞬身',rise:'升龙斩',beam_charge:'解放蓄力',beam:'光束释放',beam_end:'光束收束',hit:'受击',death:'倒下',revive:'复活',attack:'浮游射击',cast:'构筑施法'};
async function start(){
 const art=await loadVisuals(),c=$('stage').getContext('2d');c.imageSmoothingEnabled=false;
 const cache=new Map(),strata=await Promise.all(art.atlas.layers.filter(k=>!k.includes('weapon')).map(k=>imageAsset('./art/squad/lia/'+k+'.png',cache)));
 const pilot=await imageAsset('./art/squad/novi/pilot.png',cache);
 const activeArt=()=>$('actorSelect').value==='novi'?art.novi:art;
 let current='arc',playing=true,time=0,last=0,stack=[];
 for(const cat of new Set(Object.values(art.effects).map(e=>e.category)))$('category').add(new Option(cat,cat));
 function clips(){time=0;$('clip').replaceChildren(...Object.keys(activeArt().atlas.clips).map(id=>new Option(names[id]||id,id)));}
 $('actorSelect').onchange=clips;clips();
 function list(){
  $('effects').replaceChildren();
  for(const [id,d] of Object.entries(art.effects)){
   if(($('category').value&&d.category!==$('category').value)||!(id+d.category+d.name).toLowerCase().includes($('search').value.trim().toLowerCase()))continue;
   const b=document.createElement('button');b.textContent=d.name;b.dataset.effect=id;b.setAttribute('aria-pressed',id===current);b.onclick=()=>{current=id;time=0;list();};$('effects').append(b);
  }
  $('title').textContent=art.effects[current].name;$('source').textContent='来源　'+art.effects[current].source+'　'+art.effects[current].category;
 }
 const settings=()=>({id:current,angle:Number($('rotation').value)*Math.PI/180,sx:Number($('zoom').value)/100,tint:Number($('hue').value),delay:Math.max(0,Number($('delay').value)||0)});
 function badges(){$('layers').replaceChildren();stack.forEach((e,i)=>{const b=document.createElement('button');b.textContent=art.effects[e.id].name+' ×';b.onclick=()=>{stack.splice(i,1);badges();};$('layers').append(b);});}
 $('stack').onclick=()=>{stack.push(settings());badges();};$('clear').onclick=()=>{stack=[];badges();};
 $('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'暂停':'播放';};
 $('step').onclick=()=>{playing=false;$('play').textContent='播放';const ts=$('solo').checked?activeArt().atlas.clips[$('clip').value].durations_ms:art.effects[current].durations_ms,sum=ts.reduce((a,b)=>a+b);let t=time%sum,end=0;for(const ms of ts){end+=ms;if(t<end-.01)break;}time=end%sum;};
 for(const id of ['search','category'])$(id).oninput=list;
 $('clip').onchange=()=>{time=0;};
 function draw(stamp){
  if(playing&&last)time+=Math.min(stamp-last,100)*Number($('speed').value);last=stamp;
  c.fillStyle='#263640';c.fillRect(0,0,360,216);c.fillStyle='#2e414c';
  for(let x=4;x<360;x+=12)for(let y=4;y<216;y+=12)c.fillRect(x,y,1,1);
  const tag=$('clip').value,dir=$('dir').value,clip=activeArt().atlas.clips[tag],i=frameAt(clip.durations_ms,time,true);
  if($('show').checked){
   if($('weapon').checked)drawActor(c,activeArt(),tag,dir,150,128,time,1,i);
   else if($('actorSelect').value==='novi')drawActor(c,{...art.novi,sheet:pilot},tag,dir,150,128,time,1,i);
   else for(const img of strata)c.drawImage(img,(clip.column+i)*80,art.atlas.directions.indexOf(dir)*80,80,80,110,68,80,80);
  }
  const all=[...stack,settings()];if(!$('solo').checked){
   const cycle=Math.max(...all.map(e=>e.delay+art.effects[e.id].durations_ms.reduce((a,b)=>a+b)));
   for(const e of all){const ms=time%cycle-e.delay;if(ms>=0&&ms<art.effects[e.id].durations_ms.reduce((a,b)=>a+b))drawEffect(c,art,e.id,150,116,ms,e);}
  }
  $('frame').textContent='动作 '+(i+1)+' / '+clip.frames+' · '+Math.round(time)+' ms';requestAnimationFrame(draw);
 }
 list();requestAnimationFrame(draw);document.body.dataset.ready='true';
}
start().catch(e=>{$('title').textContent='载入失败 · '+e.message;console.error(e);});
