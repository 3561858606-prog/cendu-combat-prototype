// Convert a native-pixel barrel socket into the same foot plane used by hit tests.
export const shotHeight=16;

export function gunPose(atlas,e,direction,clip,progress,target,lockedRow=null) {
  const model=atlas.actors[e.type],gun=model.turret;
  if(!gun) return null;
  const sequence=atlas.clips[clip],frame=Math.min(sequence.count-1,Math.max(0,Math.floor(progress*sequence.count)));
  const mount=gun.mounts[direction][sequence.column+frame];
  const x=e.x+mount[0]-model.anchor[0],y=e.y+mount[1]-model.anchor[1];
  let row=lockedRow;
  if(row===null) {
    const dx=target.x-x,dy=target.y-shotHeight-y;
    let best=-Infinity;
    for(const [i,axis] of gun.axes.entries()) {
      const score=(axis[0]*dx+axis[1]*dy)/Math.hypot(...axis);
      if(score>best){best=score;row=i;}
    }
  }
  const recoil=clip==="attack"?3-Math.round(progress):clip==="recover"?Math.round(2*(1-progress)):0;
  const socket=gun.sockets[row][recoil];
  return {row,recoil,x,y,start:{x:x+socket[0]-gun.anchor[0],y:y+socket[1]-gun.anchor[1]+shotHeight}};
}
