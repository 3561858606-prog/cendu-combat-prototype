// Tiled project extension. All user-painted decals survive a shadow refresh.
function syncCastShadows(map) {
    if (!map || !map.isTileMap) return;
    const ground = map.layers.find(l => l.property("role") === "decals");
    const owners = map.layers.filter(l => ["buildings","entities"].includes(l.property("role")) && l.visible);
    if (!ground || !owners.length) return;
    let tile;
    for (const set of map.tilesets) {
        tile = set.tiles.find(t => t.property("key") === "cast_shadow");
        if (tile) break;
    }
    if (!tile) return;
    const desired = [];
    for (const layer of owners) for (const o of layer.objects) {
        if (!o.visible || !o.tile || !o.tile.objectGroup) continue;
        const h = Math.max(5,Math.min(29,Math.round(o.height*.18)));
        desired.push([o.x+layer.offset.x-ground.offset.x+Math.round(o.width*.055),
                      o.y+layer.offset.y-ground.offset.y+Math.round(h*.45),Math.round(o.width*1.04),h]);
    }
    const old = ground.objects.filter(o => o.property("autoShadow") === true);
    const signature = rows => rows.map(r=>r.join(",")).sort().join("|");
    if (signature(desired) === signature(old.map(o=>[o.x,o.y,o.width,o.height]))) return;
    map.macro("同步街景投影", () => {
        for (const o of old) ground.removeObject(o);
        for (const [x,y,w,h] of desired) {
            const o = new MapObject();
            o.tile=tile; o.x=x; o.y=y; o.width=w; o.height=h;
            o.setProperty("autoShadow",true);
            ground.addObject(o);
        }
    });
}
tiled.assetAboutToBeSaved.connect(syncCastShadows);
