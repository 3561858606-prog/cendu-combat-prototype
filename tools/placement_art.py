"""Build individually editable city objects from native pixel modules and original sheets."""
import copy
import json
import random
from collections import Counter
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps
from pixels import ART, ROOT, INK, DARK, EDGE, STEEL, GOLD, MINT, PINK, save_json, props
from street_art import game_pixels

OBJECTS = ART / "objects"
OUT = ART / "placements"
N = Image.Resampling.NEAREST
ACCENTS = ["#9fcbbe","#d3987e","#cbad65","#aa91b2","#59949d","#93af77","#ca8490"]
ARCH = {
    "neon":["records","tea","noodles","night-1","night-2","night-4","night-10"],
    "lab":["research","greenhouse","clinic","night-3","night-8","night-11"],
    "base":["clinic","workshop","relay","night-0","night-5","night-10"],
    "plaza":["metro","records","night-0","night-1","night-3","night-5","night-8"],
    "industry":["depot","workshop","pressure_plant","freight","night-6","night-9"],
    "market":["noodles","tea","newsstand","night-2","night-4","night-7"],
    "alley":["tenement","stack","night-2","night-4","night-7","night-10"]
}

def read(path):
    return json.loads(path.read_text())

def values(item):
    return {p["name"]:p["value"] for p in item.get("properties",[])}

def sheet(path):
    im=Image.open(path).convert("RGBA")
    cutoff = 222 if path.stem == "城市植栽母稿" else 128
    alpha=im.getchannel("A").point(lambda a:255 if a>=cutoff else 0)
    im.putalpha(alpha)
    def gaps(size,count,score):
        result=[0]
        for i in range(1,count):
            mid=round(size*i/count)
            result.append(min(range(mid-size//28,mid+size//28),key=lambda p:(score(p),abs(p-mid))))
        return result+[size]
    ys=gaps(im.height,3,lambda p:alpha.crop((0,p,im.width,p+1)).histogram()[255])
    result=[]
    for top,bottom in zip(ys,ys[1:]):
        xs=gaps(im.width,4,lambda p:alpha.crop((p,top,p+1,bottom)).histogram()[255])
        for left,right in zip(xs,xs[1:]):
            cell=im.crop((left,top,right,bottom))
            result.append(cell.crop(cell.getbbox()))
    return result

def place(out,part,x,y,w,h,flip=False):
    size=(max(1,int(w)),max(1,int(h)))
    scaled=part.resize(size,N)
    out.alpha_composite(ImageOps.mirror(scaled) if flip else scaled,(int(x),int(y)))

def tint(im,r):
    channels=im.split()
    bias=[r.uniform(.83,1.15) for _ in range(3)]
    return Image.merge("RGBA",tuple(c.point(lambda v,k=k:round(v*k)) for c,k in zip(channels,bias))+(channels[3],))

def lamp(size,r,col):
    w,h=size
    out=Image.new("RGBA",size);d=ImageDraw.Draw(out)
    x=w//2; y=r.randint(5,17);end=r.choice([5,w-6]); knee=r.randrange(h//3,h*2//3)
    def stroke(points,width,fill):
        d.line(points,fill=INK,width=width+2);d.line(points,fill=fill,width=width)
    d.rounded_rectangle((x-7,h-6,x+7,h-2),2,fill=STEEL,outline=INK)
    stroke([(x,h-6),(x,knee),(end,y+5)],r.randint(2,4),r.choice([EDGE,STEEL,"#765e52"]))
    bulb=r.randrange(6);a=r.randint(3,6); b=r.randint(3,6)
    if bulb==0:d.ellipse((end-a,y-b,end+a,y+b),fill=col,outline=INK,width=2)
    elif bulb==1:d.polygon([(end,y-b),(end+a,y),(end,y+b+2),(end-a,y)],fill=col,outline=INK)
    elif bulb==2:d.rounded_rectangle((end-a,y-b,end+a,y+b),2,fill=col,outline=DARK,width=2)
    elif bulb==3:
        d.line((end,y-4,end,y+5),fill=EDGE,width=3)
        for yy in [y-4,y+3]:d.ellipse((end-a,yy,end+a,yy+3),fill=col,outline=DARK)
    elif bulb==4:
        d.pieslice((end-a,y-b,end+a,y+b),180,360,fill=EDGE,outline=INK);d.line((end-a,y,end+a,y),fill=col,width=2)
    else:d.polygon([(end-a,y-4),(end+a,y-4),(end+2,y+5),(end-2,y+5)],fill=col,outline=INK)
    d.line((x-2,knee+3,x+2,knee+3),fill=col,width=2)
    return out, (end,y)

def assemble(key,kind,zone,r,images,index):
    src=images[key];w,h=src.size;out=Image.new("RGBA",(w,h));col=r.choice(ACCENTS);light=None
    def module(name,x,y,width,height,flip=False):
        place(out,images[name],x,y,width,height,flip)
    if key.startswith("wet_"):
        color={"wet_blue":(89,148,164),"wet_gold":(192,144,85),"wet_pink":(159,102,139)}[key]
        d=ImageDraw.Draw(out)
        for _ in range(r.randint(2,5)):
            cx=r.randint(w//5,4*w//5);cy=r.randint(4,h-5)
            length=r.randint(6,w//3);depth=r.randint(2,5)
            for j in range(depth):
                span=int(length*(1-abs(2*j/depth-1)*.65))
                a=cx-span+r.randint(-3,3);b=cx+span+r.randint(-3,3)
                d.line((a,cy+j,b,cy+j),fill=(*color,r.randint(35,105)))
    elif key=="stairs":
        d=ImageDraw.Draw(out);inset=r.randrange(3,12)
        for yy in range(1,h-1,r.randint(4,7)):
            d.rectangle((inset,yy,w-inset,yy+3),fill=STEEL,outline=DARK)
            d.line((inset+1,yy+1,w-inset-1,yy+1),fill=EDGE)
        for x in (inset-2,w-inset+2):
            d.line((x,0,x,h-2),fill=col,width=2)
    elif key in ("pocket_pine","planter"):
        species=index%12; alt=(species+r.randrange(1,12))%12
        left=r.choice([True,False]); width=r.uniform(.56,.92); height=r.uniform(.72,.99)
        module("plant-"+str(alt),0 if left else w*.45,h*.46,w*.55,h*.52,r.choice([True,False]))
        module("plant-"+str(species),w*(1-width) if left else 0,h*(1-height),w*width,h*height,r.choice([True,False]))
    elif kind=="building" and key not in ("ruin_wall","container_stack"):
        pool=ARCH.get(zone,ARCH["base"])
        main=r.choice(pool); wing=r.choice([v for v in pool+[key] if v!=main])
        split=r.uniform(.28,.53);left=r.choice([True,False]); low=r.uniform(.43,.86)
        if key in ("greenhouse","pressure_plant","newsstand"):main=key
        mw=w*(1-split+.13);wx=0 if left else w*(1-split)
        module(main,w-mw if left else 0,0,mw,h,r.choice([True,False]))
        module(wing,wx,h*(1-low),w*split,h*low,r.choice([True,False]))
        # Roof equipment varies with the building use and wing height.
        if r.random()<.65:
            detail=r.choice(["tank","generator","duct","window_cool","pallet"])
            sw=r.uniform(.14,.27)*w; sh=min(h*(1-low),sw*r.uniform(.48,.9))
            module(detail,wx+r.uniform(.01,.10)*w,h*(1-low)-sh*.68,sw,sh)
    elif key.startswith("lamp"):
        out,light=lamp((w,h),r,{"lamp":MINT,"lamp_amber":GOLD,"lamp_pink":PINK}[key])
    elif key in ("ruin_wall","container_stack","retaining","market_truss","rail","barricade","undercroft_pier"):
        # Stagger wall bays, choose break position, and vary the footing between bays.
        cuts=sorted([0,r.uniform(.21,.39),r.uniform(.62,.83),1])
        for i,(left,right) in enumerate(zip(cuts,cuts[1:])):
            height=r.uniform(.46,.93) if i!=index%3 else 1
            xa=r.randint(0,w//3);xb=r.randint(w*2//3,w)
            fragment=src.crop((xa,0,xb,h))
            place(out,fragment,w*left,h*(1-height),w*(right-left)+1,h*height,r.choice([True,False]))
        if key in ("ruin_wall","container_stack","retaining"):
            module(r.choice(["pallet","hardcase","duct","generator","plant-9"]),r.uniform(.02,.60)*w,h*.63,r.uniform(.2,.4)*w,h*.36)
    elif kind=="vehicle":
        # Rebuild the wheelbase around a separate cab and service body.
        cut=r.randint(w//3,2*w//3);new=r.randint(w//3,2*w//3)
        place(out,src.crop((0,0,cut,h)),0,0,new,h)
        place(out,src.crop((cut,0,w,h)),new,0,w-new,h)
        sw=r.randint(w//5,w//2)
        module(r.choice(["pallet","hardcase","supply","duct","tank","generator"]),r.randint(2,w-sw-2),0,sw,r.randint(7,14))
        if r.randrange(2):out=ImageOps.mirror(out)
    elif key.startswith("to_"):
        # Keep route lettering and arrows legible.
        out=src.copy();d=ImageDraw.Draw(out); x=r.randrange(4,w-8)
        d.rectangle((x,h-12,x+3,h-2),fill=STEEL,outline=DARK)
        d.line((2,2,r.randrange(12,w-8),2),fill=col,width=2)
    elif key=="wire":
        d=ImageDraw.Draw(out)
        for j in range(r.randint(2,4)):
            start=r.randrange(2,10);end=r.randrange(2,10);dip=r.uniform(5,h*.73)
            pts=[(x,int(start+(end-start)*x/(w-1)+dip*4*x/(w-1)*(1-x/(w-1)))) for x in range(w)]
            d.line(pts,fill=r.choice([INK,DARK,STEEL]),width=r.choice([1,2]))
            for x in range(r.randint(7,28),w,r.randint(19,36)):
                y=pts[x][1];d.line((x,y,x,y+3),fill=DARK);d.point((x,y+3),fill=col)
    else:
        # Asymmetric housing with a swappable external unit or side rack.
        flip=r.choice([True,False]);ratio=r.uniform(.65,.92); height=r.uniform(.76,1)
        module(key,0 if flip else w*(1-ratio),h*(1-height),w*ratio,h*height,False)
        acc=r.choice(["hardcase","crate","duct","generator","pallet","tank","terminal"])
        sw=w*r.uniform(.25,.45);sh=h*r.uniform(.3,.67)
        module(acc,w-sw if flip else 0,h-sh,sw,sh,r.choice([True,False]))
    return tint(out,r),light

def main():
    OUT.mkdir(exist_ok=True)
    base=read(OBJECTS/"city.tsj")
    entries={t["id"]:t for t in base["tiles"]}
    images={Path(t["image"]).stem:Image.open(OBJECTS/t["image"]).convert("RGBA") for t in base["tiles"]}
    for prefix,filename in [("night","街区建筑母稿"),("plant","城市植栽母稿")]:
        for n,part in enumerate(sheet(ART/"source"/(filename+".png"))):
            size=part.size;factor=min(1,(175 if prefix=="night" else 100)/max(size))
            images[f"{prefix}-{n}"]=game_pixels(part,tuple(max(1,round(i*factor)) for i in size))
    source=OUT/"streets.tsj";old=read(source)["tiles"] if source.exists() else []
    reverse={t["id"]:values(t)["prototype"] for t in old}
    base_ids={values(t)["key"]:t["id"] for t in base["tiles"]}
    tiles=[];lookup={};counts=Counter();manifest=[]
    for name in ("city","sample"):
        path=ROOT/"maps"/(name+".tmj");m=read(path);meta=values(m);refs=m["tilesets"]
        first=next(ref["firstgid"] for ref in refs if ref["source"].endswith("/city.tsj"))
        new=first+max(entries)+1
        byrole={values(l)["role"]:l for l in m["layers"]}
        for role in ("buildings","entities","front","decals"):
            for o in byrole[role]["objects"]:
                bits=o["gid"]&0xf0000000;gid=o["gid"]&0x0fffffff
                idx=base_ids[reverse[gid-new]] if gid>=new else gid-first
                t=entries[idx];key=values(t)["key"];kind=values(t)["kind"]
                if key=="cast_shadow":
                    continue
                x=o["x"]+meta["originTileX"]*16;y=o["y"]+meta["originTileY"]*16
                ident=(key,x,y)
                if ident not in lookup:
                    num=counts[key];counts[key]+=1
                    if num==0:
                        lookup[ident]=first+idx
                    else:
                        zone=next((values(z)["key"] for z in byrole["zones"]["objects"] if z["x"]<=o["x"]<z["x"]+z["width"] and z["y"]<=o["y"]<z["y"]+z["height"]),"base")
                        tag=f"{key}-{int(x)}-{int(y)}"
                        addr=len(tiles);lookup[ident]=new+addr
                        frames=t.get("animation",[])
                        parts=[f["tileid"] for f in frames] or [idx]
                        if key=="supply":parts.append(base_ids["supply_open"])
                        for i,pid in enumerate(parts):
                            target=copy.deepcopy(t);target.pop("animation",None)
                            namekey=values(entries[pid])["key"]
                            result,light=assemble(namekey,kind,zone,random.Random(tag),images,num)
                            alias=tag if i==0 else tag+"-"+str(i)
                            result.save(OUT/(alias+".png"))
                            target.update(id=len(tiles),image=alias+".png")
                            target["properties"]=[p for p in target["properties"] if p["name"]!="key"]+props(key=alias,prototype=key)
                            if light:
                                for p in target["properties"]:
                                    if p["name"] in ("lightX","lightY"):p["value"]=light[p["name"]=="lightY"]
                            if key=="supply" and i==0:target["properties"]+=props(openKey=tag+"-1")
                            if frames and i==0:target["animation"]=[dict(tileid=addr+j,duration=f["duration"]) for j,f in enumerate(frames)]
                            tiles.append(target)
                    manifest.append(dict(prototype=key,x=x,y=y,gid=lookup[ident],layer=role))
                o["gid"]=bits|lookup[ident]
        if not any(ref["source"].endswith("/streets.tsj") for ref in refs):refs.append(dict(firstgid=new,source="../art/placements/streets.tsj"))
        save_json(path,m)
    collection={**base,"name":"逐件街景","properties":props(placementCollection=True),"tilecount":len(tiles),"tiles":tiles}
    save_json(source,collection);save_json(ART/"source"/"街景落位.json",manifest)
    print(len(manifest),"placements;",len(tiles),"custom tiles")

if __name__=="__main__":
    main()
