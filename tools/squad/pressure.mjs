// Shared real-frame load, executed inside each live game via Playwright evaluate.
export async function measurePressure({expedition=false}={}){
    const b=cityGame.battle,p=b.p,s=b.sim; b.party.setRoster(['lia','novi']);b.squadPanel.rebuild();
    const x=cityGame.expedition,checkpoints=[],save=x?.save;
    if(expedition){
      if(!x?.running||x.route.tasks[x.route.completed].status!=='active')throw Error('正式行动尚未开始');
      x.save=function(){
        const before=performance.now(),revision=this.store.state.revision,ok=save.call(this);
        checkpoints.push({time:this.route.elapsed,durationMs:performance.now()-before,revision,nextRevision:this.store.state.revision,ok});
        return ok;
      };
    }
    p.invulnerable=true;for(const a of b.party.members){a.invulnerable=true;for(const k in a.auto)a.auto[k]=true;}
    const types=['hound','drone','heavy'];let spawned=0;
    for(let y=-176;y<=176&&spawned<22;y+=18)for(let x=-172;x<=172&&spawned<22;x+=21){
      const pos={x:p.x+x,y:p.y+y},r=Math.hypot(x,y),type=types[spawned%3],def=s.catalog.types[type];
      if(r>42&&r<170&&s.free(pos,def)&&s.visible(p,pos)&&s.hasExit(pos,def.padding)){s.add(type,pos);spawned++;}
    }
    if(expedition&&spawned<18){
      for(let y=-210;y<=210&&spawned<22;y+=22)for(let x=-210;x<=210&&spawned<22;x+=23){
        const pos={x:p.x+x,y:p.y+y},type=types[spawned%3],def=s.catalog.types[type];
        if(Math.hypot(x,y)>50&&s.free(pos,def)&&s.hasExit(pos,def.padding)){s.add(type,pos);spawned++;}
      }
    }
    for(const e of s.enemies)e.hp=e.stats.hp=3500;
    const frameTimes=[],fxs=[],actives=[],ids=['quantumAssembly','quantumBreak','quantumWard','spark','arc','wave','rift','effHalo'];
    let last,count=0,art=0,start=b.steps,peakDevices=0,elapsed=0;const pad=30,minSamples=1200;
    return new Promise(resolve=>{function render(stamp){
      count++;
      while(b.squadView.fx.length<72){
        const j=art++,angle=j*2.39996;
        b.squadView.add(ids[j%ids.length],{x:p.x+Math.cos(angle)*(42+j%77),y:p.y+Math.sin(angle)*(28+j%63)},.67+(j%9)*.04,{sx:.44+(j%5)*.11,alpha:.59});
      }
      if(count>pad&&last!==undefined){
        elapsed+=stamp-last;frameTimes.push(stamp-last);fxs.push(b.squadView.fx.length);
        actives.push(s.enemies.filter(e=>e.hp&&!e.sleep).length);
        peakDevices=Math.max(peakDevices,b.party.members[1].quantum.slots.filter(d=>d.kind).length);
      }
      last=stamp;
      if(frameTimes.length<minSamples||(expedition&&elapsed<16_000)){requestAnimationFrame(render);return;}
      const t=frameTimes.toSorted((a,b)=>a-b),sum=t.reduce((x,y)=>x+y,0);
      if(expedition)x.save=save;
      resolve({spawned,samples:t.length,checkpoints,operation:expedition?{kind:x.route.tasks[x.route.completed].operation.kind,status:x.route.tasks[x.route.completed].status,
        seed:x.run.seed,lastSnapshotBytes:new TextEncoder().encode(localStorage.getItem(x.store.key)).length}:undefined,seconds:sum/1000,renderFPS:1000*t.length/sum,medianMs:t[Math.trunc(t.length/2)],
        p95Ms:t[Math.trunc(t.length*.95)],p99Ms:t[Math.trunc(t.length*.99)],worstMs:t.at(-1),over25ms:t.filter(v=>v>25).length,
        peakDevices,activeEnemies:[Math.min(...actives),Math.max(...actives)],effects:[Math.min(...fxs),Math.max(...fxs)],simulationSteps:b.steps-start,
        note:'英雄/同伴无敌、敌人测试生命3500；AI、寻路、伤害、弹体、图集渲染与固定步长照常；测试器维持至少72个公共特效。'});
    }requestAnimationFrame(render);});
  
}
