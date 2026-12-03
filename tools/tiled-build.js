// Run in the official Tiled scripting engine. layout.py supplies these paths.
const inputFile = new TextFile(inputPath, TextFile.ReadOnly);
const plan = JSON.parse(inputFile.readAll());
inputFile.close();
const map = tiled.mapFormat("json").read(seedPath);
const [ground, city] = map.tilesets;
map.orientation = TileMap.Orthogonal;
map.setSize(plan.n, plan.n);
map.setTileSize(16, 16);
map.layerDataFormat = TileMap.CSV;
map.setProperty("title", plan.title);
map.setProperty("originTileX", plan.origin[0]);
map.setProperty("originTileY", plan.origin[1]);
map.setProperty("saveRevision", 1);

function pavement(name, role, cells) {
    const layer = new TileLayer(name);
    layer.width = plan.n;
    layer.height = plan.n;
    layer.setProperty("role", role);
    map.addLayer(layer);
    const edit = layer.edit();
    cells.forEach((id,i) => {
        if (id >= 0) edit.setTile(i % plan.n, Math.floor(i / plan.n), ground.tile(id));
    });
    edit.apply();
}

pavement("基础地形", "ground", plan.ground);
pavement("道路与装饰", "road", plan.marks);
const groups = [
    ["地面标绘", "decals"], ["建筑与障碍物", "buildings"], ["动态实体", "entities"],
    ["前景遮挡", "front"], ["光影与特效", "light"], ["碰撞边界", "solid"],
    ["区域边界", "zones"], ["出生与功能点", "points"], ["寻路锚点", "nav"]
];
for (const [name, role] of groups) {
    const layer = new ObjectGroup(name);
    layer.setProperty("role", role);
    layer.visible = !["solid","zones","points","nav"].includes(role);
    for (const d of plan.layers[role]) {
        const obj = new MapObject(d.name);
        if (d.tile !== undefined) obj.tile = city.tile(d.tile);
        else if (d.w === 0 && d.h === 0) obj.shape = MapObject.Point;
        obj.x = d.x; obj.y = d.y;
        obj.width = d.w; obj.height = d.h;
        if (d.cls) obj.className = d.cls;
        obj.setProperties(d.attrs);
        layer.addObject(obj);
    }
    map.addLayer(layer);
}
syncCastShadows(map);
const error = tiled.mapFormat("json").write(map, outputPath);
if (error) throw new Error(error);
