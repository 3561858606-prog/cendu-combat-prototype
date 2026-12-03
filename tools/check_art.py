"""Check pixels, clip rectangles, native terrain transitions and OpenRaster sources."""
import io
import json
import zipfile
from collections import Counter
from xml.etree import ElementTree as ET
from PIL import Image, ImageChops
from pixels import ART, ROOT, save_json


def main():
    sets=[json.loads(p.read_text()) for p in (ART/"tiles"/"terrain.tsj",ART/"objects"/"city.tsj")]
    terrain,city=sets
    atlas=Image.open(ART/"tiles"/terrain["image"]).convert("RGBA")
    index=json.loads((ART/"source"/"brush-index.json").read_text())
    ids=index["terrain"]
    def crop(idx):
        x=idx%terrain["columns"]*16;y=idx//terrain["columns"]*16
        return atlas.crop((x,y,x+16,y+16))
    walk,road=crop(ids["walk"]),crop(ids["road"])
    corners=[crop(ids["wang"]+i) for i in range(16)]
    masks=[]
    transition_edges=0
    for im in corners:
        pixels=[]
        for y in range(16):
            row=[]
            for x in range(16):
                v=im.getpixel((x,y))
                if v[:3]==(116,129,138):style=2
                elif v[:3]==(24,39,55):style=3
                elif v==walk.getpixel((x,y)):style=0
                elif v==road.getpixel((x,y)):style=1
                else:raise AssertionError((x,y,v))
                row.append(style)
            pixels.append(row)
        masks.append(pixels)
    for a in range(16):
        for b in range(16):
            if (a>>1)&1==b&1 and (a>>2)&1==(b>>3)&1:
                assert all(masks[a][y][15]==masks[b][y][0] for y in range(16))
                transition_edges+=1
            if (a>>3)&1==b&1 and (a>>2)&1==(b>>1)&1:
                assert masks[a][15]==masks[b][0]
                transition_edges+=1
    assert transition_edges==128
    count=Counter()
    with zipfile.ZipFile(ART/"source"/"城区像素素材.ora") as ora:
        assert ora.testzip() is None
        tree=ET.fromstring(ora.read("stack.xml"))
        layers={l.get("name"):l for l in tree.iter("layer")}
        for tile in city["tiles"]:
            image=Image.open(ART/"objects"/tile["image"]).convert("RGBA")
            assert image.size==(tile["imagewidth"],tile["imageheight"]) and image.getbbox()
            for rect in tile.get("objectgroup",{}).get("objects",[]):
                assert 0<=rect["x"]<rect["x"]+rect["width"]<=image.width
                assert 0<=rect["y"]<rect["y"]+rect["height"]<=image.height
                count["objectFootprints"]+=1
            key=tile["image"][:-4]
            layer=Image.open(io.BytesIO(ora.read(layers[key].get("src")))).convert("RGBA")
            assert layer.tobytes()==image.tobytes()
            count["matchingObjectLayers"]+=1
        layer=Image.open(io.BytesIO(ora.read(layers["terrain"].get("src")))).convert("RGBA")
        assert layer.tobytes()==atlas.tobytes()
        flat=Image.open(io.BytesIO(ora.read("mergedimage.png"))).convert("RGB")
        assert ImageChops.difference(flat,Image.open(ART/"素材索引.png").convert("RGB")).getbbox() is None
    maps={}
    for stage in ("sample","city"):
        m=json.loads((ROOT/"maps"/(stage+".tmj")).read_text())
        for layer in m["layers"][:2]:
            assert len(layer["data"])==m["width"]*m["height"]
        assert all(m["layers"][0]["data"])
        assert m["tilesets"][1]["firstgid"]>max(m["layers"][0]["data"])
        painted={gid-1 for layer in m["layers"][:2] for gid in layer["data"] if gid}
        maps[stage]={"paintedGroundCells":len(m["layers"][0]["data"]),"distinctPaintedTiles":len(painted)}
    nonempty=sum(bool(crop(i).getbbox()) for i in range(terrain["tilecount"]))
    report=dict(objectTiles=len(city["tiles"]),nonemptyTerrainAndMarkTiles=nonempty,
                cornerPatterns=16,compatibleFullPixelEdges=transition_edges,sourceSheets=5,
                mixedDistrictPairs=sum(k.startswith("join_") for k in ids)//3,
                **count,maps=maps)
    save_json(ROOT/"验收"/"art-check.json",report)
    print(report)


if __name__=="__main__":
    main()
