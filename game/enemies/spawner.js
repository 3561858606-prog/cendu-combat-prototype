import {distance,inside} from "./geometry.js";

export class EncounterSpawner {
  constructor(sim, map, random) {
    this.sim=sim; this.random=random; this.timer=0;
    this.safe=map.regions.filter(r=>r.p.noSpawn===true || (r.p.noSpawn===undefined && r.p.key==="base"));
    this.zones=map.points("Encounter").map(point=>{
      const types=point.p.enemyTypes?.split(",").map(s=>s.trim()).filter(Boolean);
      const roster=types?.length?types:sim.catalog.tables[point.p.table];
      if(!roster?.length || roster.some(k=>!sim.catalog.types[k])) throw Error("遭遇表无效 · "+point.name);
      return {point,roster,quota:Math.max(0,Math.floor(point.p.count??3)),interval:Math.max(.25,point.p.respawnSeconds??12),next:0,sequence:0};
    });
  }
  placeInitial(p) {
    const sim=this.sim,z=this.zones.find(zone=>zone.point.p.key===p.p.encounter);
    const type=p.p.enemyType,def=sim.catalog.types[type];
    if(!z || !def || !z.roster.includes(type) || !inside(z.point,p) || sim.enemies.filter(e=>e.zone===z).length>=z.quota ||
       !this.allowed(p,def.padding) || !sim.free(p,def) || !sim.hasExit(p,def.padding))
      throw Error("请检查初始站位、编组配额和通行空间 · "+p.name);
    z.sequence++;
    return sim.add(type,{x:p.x,y:p.y},z);
  }
  allowed(p,padding) {
    const halfW=6+padding, halfH=3+padding;
    return !this.safe.some(r=>p.x+halfW>=r.x && p.x-halfW<r.x+r.w && p.y+halfH>=r.y && p.y-halfH<r.y+r.h);
  }
  tick(dt,view,observers) {
    this.timer-=dt;
    if(this.timer>0 || !observers.length) return;
    this.timer=.25;
    const sim=this.sim,rules=sim.catalog.rules;
    for(const z of this.zones) {
      if(sim.time<z.next || !z.quota) continue;
      const q=z.point;
      if(observers.every(p=>distance(p,{x:q.x+q.w/2,y:q.y+q.h/2})>rules.spawnDistance+Math.hypot(q.w,q.h)/2)) continue;
      const residents=sim.enemies.filter(e=>e.zone===z);
      if(residents.length>=z.quota) continue;
      const kind=z.roster[z.sequence%z.roster.length],def=sim.catalog.types[kind];
      for(let i=0;i<18;i++) {
        const hw=6+def.padding, hh=3+def.padding;
        if(q.w<hw*2 || q.h<hh*2) break;
        const p={x:q.x+hw+this.random()*(q.w-2*hw),y:q.y+hh+this.random()*(q.h-2*hh)};
        if(!this.allowed(p,def.padding) || inside(view,p,Math.max(rules.spawnMargin,sim.atlas.actors[kind].anchor[1])) ||
           observers.some(o=>distance(o,p)<100) || !sim.free(p,def)) continue;
        // Prefer connected grid centers, so an authored rectangle cannot put a unit inside an isolated prop.
        if(!sim.hasExit(p,def.padding)) continue;
        const enemy=sim.add(kind,p,z);
        enemy.sleep=true; z.sequence++; z.next=sim.time+z.interval; break;
      }
    }
  }
}
