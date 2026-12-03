"""Source for the 16 px street tiles, small signage and Tiled terrain brush."""
from pathlib import Path
import json
import random
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art"
INK, DARK, STEEL, EDGE = "#101a2b", "#1d2d40", "#435767", "#728392"
TEAL, MINT, GOLD, PINK = "#3ca59e", "#91ebcb", "#efad60", "#f175a0"


def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def props(**values):
    kinds = {str: "string", int: "int", float: "float", bool: "bool"}
    return [dict(name=k, type=kinds[type(v)], value=v) for k, v in values.items()]


def canvas(w, h):
    im = Image.new("RGBA", (w, h))
    return im, ImageDraw.Draw(im)


def rgb(col):
    return tuple(bytes.fromhex(col.lstrip("#")))


def shade(col, d):
    return tuple(max(0, min(255, v + d)) for v in rgb(col))


def label(d, xy, text, color, scale=1):
    # A binary mask keeps all lettering on the world-pixel grid.
    font = ImageFont.load_default(size=9)
    w = max(1, int(font.getlength(text)) + 2)
    mask = Image.new("1", (w, 11))
    ImageDraw.Draw(mask).text((0, -2), text, font=font, fill=1, stroke_width=0)
    if scale != 1:
        mask = mask.resize((w*scale, 11*scale), Image.Resampling.NEAREST)
    d.bitmap(xy, mask, fill=color)


def slab_sheet(kind, base, seed):
    im = Image.new("RGBA", (64, 64), base)
    d = ImageDraw.Draw(im)
    r = random.Random(seed)
    if kind not in ("road", "water"):
        row_h = {"alley": 8, "market": 12, "grate": 16, "industry": 32,
                 "lab": 32, "plaza": 32}.get(kind, 16)
        if 64 % row_h:
            row_h = 16
        widths = {"alley": 23, "market": 32, "plaza": 32, "base": 32,
                  "lab": 32, "grate": 16, "industry": 32}
        width = widths.get(kind, 32)
        if 64 % width:
            width = 16
        for y in range(0, 64, row_h):
            off = (y // row_h % 2)*width//2 if kind not in ("grate", "lab") else 0
            for x in range(off-width, 64, width):
                d.rectangle((x, y, x+width-1, y+row_h-1), fill=shade(base, r.choice([-2, 0, 2])))
                d.line((x, y, x+width-1, y), fill=shade(base, -13))
                d.line((x, y+1, x, y+row_h-1), fill=shade(base, -11))
                d.line((x+1, y+1, x+width-2, y+1), fill=shade(base, 5))
                if kind in ("lab", "industry", "grate"):
                    d.point((x+3, y+3), fill=shade(base, 18))
                    d.point((x+width-3, y+row_h-3), fill=shade(base, -18))
                if kind == "grate":
                    for n in range(3, width-2, 3):
                        d.line((x+n, y+4, x+n, y+row_h-5), fill=shade(base,-16))
                if kind == "plaza":
                    d.line((x+3, y+4, x+3, y+9), fill=shade(base, 11))
    for _ in range(56 if kind == "road" else 25):
        x, y = r.randrange(64), r.randrange(64)
        k = r.choice([-7, -4, 4, 8])
        d.line((x, y, x+r.choice([0, 0, 1, 3]), y), fill=shade(base, k))
    if kind == "road":
        d.line([(6, 23),(11,22),(16,22),(19,21)],fill=shade(base, 8))
        d.line([(38,47),(42,47),(44,49),(49,48)],fill=shade(base,-9))
    if kind == "water":
        for _ in range(18):
            x,y = r.randrange(64), r.randrange(64)
            d.line((x,y,x+r.randrange(2,13),y),fill=r.choice(["#274354","#2b4b58","#325461"]))
    return im


def make_tiles():
    tiles, meta, ids = [], [], {}
    floors = {"road":"#273446", "walk":"#465668", "base":"#465c64",
              "neon":"#434c64", "market":"#483e52", "industry":"#4b5054",
              "alley":"#3e4657", "plaza":"#52616c","lab":"#536875",
              "water":"#1b3347","grate":"#465762"}
    floorsheets = {}
    for i,(name,col) in enumerate(floors.items()):
        sheet = floorsheets[name] = slab_sheet(name,col,83+i)
        ids[name] = len(tiles)
        for y in range(4):
            for x in range(4):
                meta.append(dict(id=len(tiles),properties=props(surface=name,blocked=name=="water")))
                tiles.append(sheet.crop((16*x,16*y,16*x+16,16*y+16)))
    # Corner order NW, NE, SE, SW. At each common edge both tiles sample
    # the same two corner states, including saddle patterns 5 and 10.
    wangtiles = []
    ids["wang"] = len(tiles)
    for mask in range(16):
        im = Image.new("RGBA",(16,16))
        corners = [(mask>>i)&1 for i in range(4)]
        for y in range(16):
            for x in range(16):
                u,v = x/15,y/15
                a,b,c,d = corners
                value = (a*(1-u)+b*u)*(1-v)+(d*(1-u)+c*u)*v
                if value < .45:
                    pix = floorsheets["walk"].getpixel((x,y))
                elif value < .52:
                    pix = rgb("#74818a")
                elif value < .60:
                    pix = rgb("#182737")
                else:
                    pix = floorsheets["road"].getpixel((x,y))
                im.putpixel((x,y),pix)
        idx=len(tiles)
        meta.append(dict(id=idx,properties=props(surface="road" if mask==15 else "walk")))
        wangtiles.append(dict(tileid=idx,wangid=[0,1+corners[1],0,1+corners[2],0,1+corners[3],0,1+corners[0]]))
        tiles.append(im)
    for i in range(16):
        for typ,c in (("walk",1),("road",2)):
            wangtiles.append(dict(tileid=ids[typ]+i,wangid=[0,c,0,c,0,c,0,c]))
    marks = ["dashH","dashV","crossH","crossV","sewer","patch","hazard",
             "railN","railS","quayE","quayW","steps","ripple0","ripple1","ripple2",
             "guideH","guideV","laneH","laneV","tactile","scuff","rift"]
    for name in marks:
        im,d=canvas(16,16)
        if name in ("dashH","dashV","guideH","guideV","laneH","laneV"):
            color = {"dash":"#b6a777","guide":"#639e9b","lane":"#76818b"}[name[:-1]]
            d.line((1,8,12,8),fill=color, width=2 if name.startswith("dash") else 1)
            if name.endswith("V"):
                im=im.transpose(Image.Transpose.ROTATE_90)
        elif name.startswith("cross"):
            d.rectangle((1,1,5,14),fill="#abb4ad")
            d.rectangle((11,1,15,14),fill="#9ca8a5")
            d.line((2,7,4,7),fill="#798991")
            if name.endswith("V"):
                im=im.transpose(Image.Transpose.ROTATE_90)
        elif name=="sewer":
            d.ellipse((1,3,14,13),fill="#1c2a38",outline="#657282")
            for y in (6,8,10):
                d.line((4,y,11,y), fill="#405367")
        elif name=="patch":
            d.polygon([(0,11),(5,8),(14,9),(12,11),(15,12),(6,13)],fill="#31475b")
            d.line((4,11,9,11),fill="#486275")
        elif name=="hazard":
            d.rectangle((0,5,15,11),fill="#363940")
            for n in (-8,0,8,16):
                d.polygon([(n,11),(n+3,11),(n+9,5),(n+6,5)],fill="#c49552")
        elif name.startswith("rail"):
            for y,c in ((2,INK),(3,"#8c9da0"),(5,"#485467"),(11,INK),(12,"#7b8991"),(14,"#333e52")):
                d.line((0,y,15,y), fill=c)
            d.rectangle((2,0,4,15),fill="#57606a")
        elif name.startswith("quay"):
            d.rectangle((1,0,6,15),fill="#1a2a38")
            d.rectangle((2,0,3,15),fill="#829396")
            d.line((5,0,5,15),fill="#506975")
            for y in (3,11):
                d.point((3,y),fill=GOLD)
            if name=="quayW":
                im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        elif name=="steps":
            d.rectangle((0,0,15,15),fill="#475469")
            for y in (1,5,9,13):
                d.line((0,y,15,y),fill="#83909a")
                d.line((0,y+1,15,y+1),fill="#263345")
        elif name.startswith("ripple"):
            frame=int(name[-1])
            d.line((2+frame,8,8+frame,8),fill="#507786")
            d.point((11,10+frame%2),fill="#375c72")
        elif name=="tactile":
            for y in (3,7,11):
                for x in (3,7,11):
                    d.rectangle((x,y,x+1,y+1),fill="#a78b5b")
        elif name=="scuff":
            d.line([(1,10),(6,8),(8,8),(12,4)],fill="#73777c")
        elif name=="rift":
            d.line([(1,0),(5,4),(4,7),(10,10),(11,15)],fill="#262c3c",width=2)
        ids[name]=len(tiles)
        tiles.append(im)
    meta.append(dict(id=ids["ripple0"],animation=[dict(tileid=ids["ripple"+str(k)],duration=300) for k in (0,1,2,1)]))
    # Eight-tile district thresholds gradually exchange paving colour and joins.
    # Every strip is modular and retains the 64 px slab repeat on both sides.
    pairs=[("neon","base"),("neon","plaza"),("lab","plaza"),("lab","industry"),
           ("base","market"),("plaza","alley"),("base","plaza"),("market","alley"),
           ("neon","lab"),("plaza","industry"),("alley","industry")]
    for first,second in pairs:
        for level in (1,2,3):
            key=f"join_{first}_{second}_{level}"
            ids[key]=len(tiles)
            mix=Image.blend(floorsheets[first],floorsheets[second],level/4)
            for y in range(4):
                for x in range(4):
                    meta.append(dict(id=len(tiles),properties=props(surface="walk")))
                    tiles.append(mix.crop((16*x,16*y,16*x+16,16*y+16)))
    cols=16
    atlas=Image.new("RGBA",(cols*16, ((len(tiles)+cols-1)//cols)*16))
    for i,im in enumerate(tiles):
        atlas.paste(im,(i%cols*16,i//cols*16))
    atlas.save(ART/"tiles"/"terrain.png")
    terrain = dict(type="tileset",version="1.10",tiledversion="1.12.2",name="街面与过渡",tilewidth=16,tileheight=16,
                   tilecount=atlas.width*atlas.height//256,columns=cols,margin=0,spacing=0,image="terrain.png",
                   imagewidth=atlas.width,imageheight=atlas.height,tiles=meta,
                   wangsets=[dict(name="人行道 ↔ 沥青",type="corner",tile=ids["wang"]+3,
                                  colors=[dict(name=n,color=c,tile=ids[k],probability=1) for n,c,k in
                                          [("人行道","#80969d","walk"),("沥青","#344359","road")]],wangtiles=wangtiles)])
    save_json(ART/"tiles"/"terrain.tsj",terrain)
    return ids
