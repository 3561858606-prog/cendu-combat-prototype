const rowIndex={front:0,back:1,left:2,right:3};
export function pose(p,time,atlas){
  let clip='idle',frame=0;
  const k=p.action;
  if(!p.hp){clip='death';frame=Math.floor(p.deadTime/.13);}
  else if(p.dash){clip='dash';frame=Math.floor((1-p.dash.left/p.dash.duration)*6);}
  else if(p.stagger>0){clip='hit';frame=Math.floor((1-p.stagger/.16)*6);}
  else if(k){clip='attack';frame=k.released?3+Math.floor((k.age-(k.spec.windup||0))/(k.spec.recovery||.1)*3):Math.floor(k.age/(k.spec.windup||.1)*3);}
  else if(p.walking){clip='walk';frame=Math.floor(p.stride/4)%6;}
  else {let t=time%1280;frame=atlas.idleMs.findIndex(d=>(t-=d)<0);}
  frame=Math.max(0,Math.min(5,frame));
  const dir=p.facing,grip=atlas.grips[clip][dir][frame];
  return {clip,frame,sx:frame*64,sy:(atlas.clips.indexOf(clip)*4+rowIndex[dir])*64,
    hand:{x:p.x+grip[0]-32,y:p.y+grip[1]-50}};
}
