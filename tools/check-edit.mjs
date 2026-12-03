// Modify a disposable copy with the official Tiled API and reopen it in the game.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const root=fileURLToPath(new URL("../",import.meta.url)), tmp=await mkdtemp(join(tmpdir(),"cendu-edit-"));
const tiled=process.env.TILED_BIN||"/Applications/Tiled.app/Contents/MacOS/Tiled";
const src=join(root,"maps","city.tmj"), id="edit-"+randomUUID(), dest=join(root,"maps",id+".tmj");
const origin=process.env.MAP_URL||"http://127.0.0.1:4178";
const original=JSON.parse(await readFile(src,"utf8"));
const ext=await readFile(join(root,"extensions","shadows.js"),"utf8");
let browser;
try {
  const script=join(tmp,"proof.js");
  const edit=String.raw`
const map=tiled.mapFormat("json").read(src), layers={};
for(const layer of map.layers) layers[layer.property("role")]=layer;
const terrain=map.tilesets[0], floor=layers.ground, actor=layers.points.objects.find(o=>o.className==="Spawn");
actor.x+=32;
const box=layers.entities.objects.find(o=>o.property("target")==="base-cache");
box.x=actor.x+24;box.y=actor.y+56;
const event=new MapObject("临时编辑验证");
event.className="Event";event.x=actor.x-12;event.y=actor.y-12;event.width=24;event.height=24;
event.setProperties({key:"edit-proof",event:"editor.proof"});layers.points.addObject(event);
const brush=floor.edit();
for(let y=4;y<=10;y++) for(let x=4;x<=10;x++) brush.setTile(x,y,terrain.tile(16));
brush.apply();
const border=floor.wangEdit(terrain.wangSets[0]);border.setCorner(7,7,2);border.apply();
syncCastShadows(map);
const msg=tiled.mapFormat("json").write(map,dest);
if(msg) throw new Error(msg);`;
  await writeFile(script,"const src="+JSON.stringify(src)+",dest="+JSON.stringify(dest)+";\n"+ext+"\n"+edit);
  execFileSync(tiled,["--evaluate",script]);
  const edited=JSON.parse(await readFile(dest,"utf8"));
  assert.equal(edited.tilesets[0].source,original.tilesets[0].source);
  const terrain=JSON.parse(await readFile(join(root,"art/tiles/terrain.tsj"),"utf8"));
  const rules=new Map(terrain.wangsets[0].wangtiles.map(t=>[t.tileid,t.wangid]));
  const cells=edited.layers[0].data,fg=edited.tilesets[0].firstgid;
  const mixedTiles=[];
  const ids=(x,y)=>rules.get(cells[y*edited.width+x]-fg);
  for(let y=5;y<=9;y++) for(let x=5;x<=9;x++) {
    const here=ids(x,y),right=ids(x+1,y),below=ids(x,y+1);
    assert.ok(here&&right&&below);
    assert.equal(here[1],right[7]);assert.equal(here[3],right[5]);
    assert.equal(here[5],below[7]);assert.equal(here[3],below[1]);
    if(here.includes(1)&&here.includes(2)) mixedTiles.push([x,y,cells[y*edited.width+x]-fg]);
  }
  assert.equal(mixedTiles.length,4);
  const role=l=>l.properties.find(p=>p.name==="role").value;
  const group=(m,r)=>m.layers.find(l=>role(l)===r).objects;
  const chest=m=>group(m,"entities").find(o=>o.properties?.find(p=>p.name==="target")?.value==="base-cache");
  const before=chest(original), after=chest(edited);
  const cast=group(edited,"decals").filter(o=>o.properties?.some(p=>p.name==="autoShadow"&&p.value));
  const shadowH=Math.max(5,Math.min(29,Math.round(after.height*.18)));
  assert.ok(cast.some(o=>o.x===after.x+Math.round(after.width*.055)&&o.y===after.y+Math.round(shadowH*.45)));
  const originalSpawn=group(original,"points").find(o=>o.type==="Spawn");
  browser=await chromium.launch({channel:"chrome",headless:true});
  const page=await browser.newPage();
  await page.goto(origin+"/?map="+id);await page.waitForFunction(()=>!!window.cityGame);
  const proof=await page.evaluate(({before,after,mixed})=>{
    const {world:w,player:p}=cityGame, tile=w.byKey.get("supply"), b=tile.boxes[0];
    const test=o=>w.canStand(o.x+b.x+4,o.y-o.height+b.y+b.height/2);
    return {spawn:[p.x,p.y],oldChestReleased:test(before),newChestBlocked:!test(after),
            newEvent:w.points("Event").find(o=>o.p.key==="edit-proof")?.p.event,
            brushCells: mixed.map(([x,y])=>w.floorLayers[0].data[y*w.map.width+x]-w.map.tilesets[0].firstgid)};
  },{before,after,mixed:mixedTiles});
  assert.deepEqual(proof.spawn,[originalSpawn.x+32,originalSpawn.y]);
  assert.ok(proof.oldChestReleased&&proof.newChestBlocked);
  assert.equal(proof.newEvent,"editor.proof");
  assert.deepEqual(proof.brushCells,mixedTiles.map(c=>c[2]));
  const report={editor:execFileSync(tiled,["--version"],{encoding:"utf8"}).trim(),
    mapDimensions:[edited.width,edited.height],externalTilesets:edited.tilesets,autoShadows:cast.length,
    mixedTiles,matchedNeighborEdges:100,game:proof};
  await writeFile(join(root,"验收","tiled-edit.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report,null,2));
} finally {
  if(browser) await browser.close();
  await rm(dest,{force:true});await rm(tmp,{recursive:true,force:true});
}
