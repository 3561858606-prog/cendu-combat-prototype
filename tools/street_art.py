"""Editable pixel construction for shop fronts, street furniture and ground art."""
import math
import random
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from pixels import ART, ROOT, INK, DARK, STEEL, EDGE, TEAL, MINT, GOLD, PINK, canvas, label, props, rgb, save_json, shade


def sprite_cells(sheet,split):
    src=Image.open(ART/"source"/(sheet+".png")).convert("RGBA")
    mask=src.getchannel("A").point(lambda a:255 if a>=125 else 0)
    src.putalpha(mask)
    cells=[]
    for top,bottom in [(0,split),(split,src.height)]:
        cuts=[0]
        for n in (1,2):
            midpoint=round(src.width*n/3)
            # The empty gutter can drift on individual generated rows.
            def score(x):
                band=mask.crop((x,top,x+1,bottom))
                return (band.histogram()[255],abs(x-midpoint))
            cuts.append(min(range(midpoint-34,midpoint+35),key=score))
        cuts.append(src.width)
        for left,right in zip(cuts,cuts[1:]):
            cell=src.crop((left,top,right,bottom))
            cells.append(cell.crop(cell.getchannel("A").getbbox()))
    return cells


def game_pixels(piece,size):
    small=piece.resize(size,Image.Resampling.BOX)
    alpha=small.getchannel("A").point(lambda a:255 if a>=130 else 0)
    image=small.convert("RGB").quantize(colors=72,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert("RGBA")
    image.putalpha(alpha)
    return image


class Library:
    def __init__(self):
        self.tiles = []
        self.names = {}
        self.artwork={}
        for sheet,split,names in [
            ("frontages",536,["research","clinic","relay","stack","tea","freight"]),
            ("furniture",512,["cab","van","patrol","generator","cart","supply"])]:
            self.artwork.update(zip(names,sprite_cells(sheet,split)))

    def add(self, name, image, foot=None, kind="prop", fade=False, light="", radius=0, lamp=None):
        w,h=image.size
        if name in self.artwork:
            source=self.artwork[name]
            image=Image.new("RGBA",(w,h))
            fitted=game_pixels(source,(w-4,h-3))
            image.alpha_composite(fitted,(2,1))
        elif name=="supply_open":
            image=Image.open(ART/"objects"/"supply.png").convert("RGBA")
            lid=image.crop((3,2,w-3,9))
            d=ImageDraw.Draw(image)
            d.rectangle((3,6,w-4,12),fill="#101f2c",outline="#58696a")
            d.line((6,10,w-7,10),fill="#997e58")
            image.alpha_composite(lid.resize((w-6,5),Image.Resampling.NEAREST),(3,0))
        idx=len(self.tiles)
        self.names[name]=idx
        image.save(ART/"objects"/(name+".png"))
        features = dict(key=name, kind=kind, fade=fade)
        if light:
            features.update(light=light,radius=radius,lightX=(lamp or (w//2,h-3))[0],lightY=(lamp or (w//2,h-3))[1])
        tile=dict(id=idx,image=name+".png",imagewidth=w,imageheight=h,properties=props(**features))
        if foot:
            rects = foot if isinstance(foot,list) else [foot]
            tile["objectgroup"]=dict(type="objectgroup",draworder="index",objects=[
                dict(id=i+1,name="footprint",type="",x=x,y=y,width=rw,height=rh,rotation=0,visible=True)
                for i,(x,y,rw,rh) in enumerate(rects)])
        self.tiles.append(tile)
        return idx

    def cycle(self, name, names, durations):
        self.tiles[self.names[name]]["animation"]=[dict(tileid=self.names[n],duration=t) for n,t in zip(names,durations)]

    def finish(self):
        data=dict(type="tileset",version="1.10",tiledversion="1.12.2",name="城建与街具",columns=0,
                  tilecount=len(self.tiles),tilewidth=max(t["imagewidth"] for t in self.tiles),
                  tileheight=max(t["imageheight"] for t in self.tiles),margin=0,spacing=0,
                  grid=dict(orientation="orthogonal",width=16,height=16),objectalignment="bottomleft",tiles=self.tiles)
        save_json(ART/"objects"/"city.tsj",data)


def cabinet(d,x,y,w,h,body,top,depth=5):
    d.rectangle((x,y+depth,x+w-1,y+h-1),fill=INK)
    d.polygon([(x,y+depth),(x+3,y),(x+w-4,y),(x+w-1,y+depth)],fill=top,outline=INK)
    d.rectangle((x+1,y+depth+1,x+w-3,y+h-3),fill=body)
    d.line((x+2,y+depth+1,x+w-4,y+depth+1),fill=shade(top,12))
    d.line((x+w-4,y+depth+3,x+w-4,y+h-4),fill=shade(body,-12))


def vent(d,x,y,w,h):
    d.rectangle((x,y,x+w,y+h),fill=INK)
    d.line((x,y,x+w,y),fill=EDGE)
    for n in range(y+2,y+h,3):
        d.line((x+2,n,x+w-2,n),fill=STEEL)


def fan(d,x,y,rad,phase=0):
    d.ellipse((x-rad,y-rad,x+rad,y+rad),fill=INK,outline="#849397")
    for i in range(4):
        a=i*math.pi/2+phase
        tip=(round(x+(rad-2)*math.cos(a)),round(y+(rad-2)*math.sin(a)))
        edge=(round(x+(rad-2)*math.cos(a+.53)),round(y+(rad-2)*math.sin(a+.53)))
        d.polygon([(x,y),tip,edge],fill="#6a7b87")
    d.rectangle((x-1,y-1,x+1,y+1),fill="#a8a89b")


SHOP = [
    ("relay","RELAY","#45596b","#62c4ba","tower"),("laundry","WASH","#536676","#a6c7d8","flat"),
    ("tea","CHA","#485a68","#ffba72","cafe"),("print","INK","#55536c","#ef8eac","tower"),
    ("motor","D-09","#5c6260","#edac60","garage"),("signal","FM 08","#3f5a68","#64bfda","tower"),
    ("stack","BK-4","#46525d","#c79561","garage"),("lodging","INN","#595868","#ed9c76","flat"),
    ("arcade","PIXEL","#4c4562","#ee7eb5","cafe"),("inlet","H2O","#475d64","#6fcfbd","garage"),
    ("research","ION","#657786","#8ae0d2","flat"),("clinic","CARE","#64767c","#95d9b9","cafe"),
    ("parts","COIL","#514b58","#de9677","garage"),("loft","L-18","#4c586b","#eac77e","tower"),
    ("freight","LOAD","#5c5d60","#cf9763","garage"),("deli","MISO","#57556a","#df91ab","cafe")]


def modular_shop(lib, idx, spec):
    key,sign,body,accent,typ=spec
    r=random.Random(311+idx)
    w={"flat":136,"cafe":130,"tower":100,"garage":156}[typ]+r.choice([-8,0,8])
    h={"flat":108,"cafe":102,"tower":153,"garage":96}[typ]+r.choice([0,6,12])
    im,d=canvas(w,h)
    roof_y=20 if typ!="tower" else 27
    eave=roof_y+int((h-roof_y)*(.34 if typ=="tower" else .41))
    left=3;rgt=w-9
    # Rectangular roof and a thin service face on the east wall.
    d.polygon([(left,roof_y+4),(left+6,roof_y),(rgt-3,roof_y),(rgt+5,roof_y+5),
               (rgt+5,h-9),(rgt,h-3),(left,h-3)],fill=INK)
    d.rectangle((left+2,roof_y+4,rgt-1,eave),fill=shade(body,3))
    d.rectangle((left+3,eave+2,rgt-2,h-7),fill=shade(body,-16))
    d.rectangle((rgt,eave+1,rgt+3,h-9),fill=shade(body,-30))
    for k in range(5):
        x=r.randint(10,w-22); y=r.randint(roof_y+5,eave-4)
        d.line((x,y,min(rgt-4,x+r.randint(7,30)),y),fill=shade(body,-7))
    for x in range(9,rgt-6,28):
        d.line((x,roof_y+5,x,eave-7),fill=shade(body,-8))
    d.line((left+2,roof_y+3,rgt-3,roof_y+3),fill=shade(body,32),width=2)
    d.rectangle((left+1,eave-4,rgt+1,eave+1),fill=INK)
    d.line((left+2,eave-4,rgt,eave-4),fill=shade(body,43))
    for x in range(8,rgt-4,16):
        d.point((x,eave-2),fill=EDGE)
    # Rooftop unit, mast, water reservoir and pipe runs change the silhouette.
    vx=r.randint(12,max(13,w//2))
    cabinet(d,vx,roof_y+2,30,18,"#425361","#79868a",5)
    fan(d,vx+9,roof_y+9,5,idx*.6)
    vent(d,vx+18,roof_y+7,8,6)
    pipex=w-18
    d.line([(pipex,roof_y+8),(pipex,eave-9),(pipex-13,eave-9)],fill=INK,width=5)
    d.line([(pipex-1,roof_y+8),(pipex-1,eave-10),(pipex-13,eave-10)],fill=EDGE,width=2)
    if idx%3==0 or typ=="tower":
        ax=w-28
        d.line((ax,3,ax,roof_y+9),fill=INK,width=3)
        d.line((ax-6,8,ax+8,6),fill=EDGE)
        d.line((ax-4,12,ax+6,11),fill=STEEL)
        d.point((ax,2),fill=accent)
    else:
        d.rectangle((11,roof_y-7,29,roof_y+4),fill=INK)
        d.ellipse((11,roof_y-10,29,roof_y-4),fill=shade(body,30),outline=INK)
        d.line((13,roof_y-3,13,roof_y+1),fill=EDGE)
    # Front windows are grouped in bays; sill, opaque frames and warm interiors.
    win_y=eave+9
    if typ=="tower":
        for row in range(2):
            for x in range(10,rgt-12,20):
                yy=win_y+row*18
                d.rectangle((x,yy,x+13,yy+10),fill=INK)
                d.rectangle((x+2,yy+2,x+10,yy+7),fill=r.choice([accent,"#577384","#997e6a"]))
                d.line((x+7,yy+2,x+7,yy+9),fill=DARK)
                d.line((x-2,yy+11,x+15,yy+11),fill=EDGE)
        win_y+=37
    doorx=w-30
    cabinet(d,doorx,h-40,20,36,"#253342","#536879",3)
    d.rectangle((doorx+4,h-33,doorx+13,h-19),fill=accent)
    d.line((doorx+6,h-29,doorx+12,h-32),fill=shade(accent,23))
    d.point((doorx+15,h-16),fill=GOLD)
    if typ=="garage":
        d.rectangle((10,win_y,doorx-11,h-8),fill=INK)
        for y in range(win_y+3,h-10,3):
            d.line((12,y,doorx-14,y),fill=shade(body,9 if y%2 else 0))
        d.rectangle((13,h-14,doorx-14,h-10),fill=shade(body,-1))
        for x in range(16,doorx-20,13):
            d.line((x,h-10,x+4,h-14),fill=accent,width=3)
    else:
        for x in range(10,doorx-18,23):
            d.rectangle((x,win_y,x+18,h-14),fill=INK)
            d.rectangle((x+2,win_y+2,x+15,h-18),fill=r.choice([accent,shade(body,18),"#7f9295"]))
            d.line((x+3,h-21,x+13,h-26),fill=shade(body,12))
            d.line((x+9,win_y+2,x+9,h-17),fill=DARK,width=2)
            d.line((x-1,h-13,x+19,h-13),fill=EDGE)
    if typ=="cafe":
        ay=win_y-7
        d.polygon([(7,ay),(doorx-7,ay),(doorx-3,ay+12),(5,ay+12)],fill=INK)
        for x in range(8,doorx-8,10):
            d.polygon([(x,ay+1),(x+7,ay+1),(x+7,ay+9),(x-1,ay+9)],fill=accent if (x//10)%2 else shade(body,13))
        d.line((6,ay+11,doorx-4,ay+11),fill=shade(accent,16))
    sx=12 if typ!="tower" else w//3-8
    sw=max(32,len(sign)*6+6)
    d.rectangle((sx-2,eave-13,sx+sw,eave+2),fill=INK)
    d.rectangle((sx,eave-12,sx+sw-2,eave),outline=shade(accent,-36),fill=shade(body,-32))
    label(d,(sx+3,eave-10),sign,accent)
    d.rectangle((1,h-7,rgt,h-4),fill=shade(body,16))
    d.line((2,h-3,rgt-1,h-3),fill=INK,width=2)
    lib.add(key,im,(6,h-int((eave-roof_y)*.85)-7,w-16,int((eave-roof_y)*.85)+3),
            "building",True,accent,26,(sx+sw//2,eave-3))


def street_props(lib):
    for key,body,top,opened in [("supply","#345e61","#619894",False),("supply_open","#345e61","#619894",True),
                                ("crate","#685341","#94795a",False),("hardcase","#435468","#697d85",False)]:
        im,d=canvas(29,23)
        cabinet(d,1,6,27,16,body,top,5)
        for x in (6,21):
            d.rectangle((x,8,x+2,19),fill=DARK)
            d.point((x+1,14),fill=EDGE)
        if key.startswith("supply"):
            if opened:
                d.rectangle((3,2,25,9),fill="#273e48",outline=TEAL)
                d.rectangle((5,10,23,13),fill=INK)
            d.rectangle((11,13,17,16),fill=MINT if not opened else GOLD)
        lib.add(key,im,(2,14,25,8),light="#5dddba" if key=="supply" else "",radius=19)
    for key,col in [("cab","#987152"),("van","#536b80"),("patrol","#486b68")]:
        w=67 if key!="van" else 77
        im,d=canvas(w,38)
        for x in (12,w-19):
            d.rounded_rectangle((x,24,x+10,35),radius=3,fill=INK)
            d.rectangle((x+3,29,x+7,33),fill=STEEL)
        d.polygon([(1,21),(5,14),(14,12),(20,5),(w-20,4),(w-11,13),(w-3,15),(w-1,23),(w-3,29),(2,29)],fill=col,outline=INK)
        d.polygon([(16,13),(22,6),(w-23,6),(w-16,13)],fill="#91b6bd",outline=DARK)
        d.polygon([(27,7),(w-28,7),(w-24,12),(23,12)],fill="#486d7b")
        d.rectangle((7,15,15,20),fill=shade(col,18))
        d.line((7,24,w-5,24),fill=shade(col,-24),width=2)
        d.line((21,17,w-18,17),fill=shade(col,19))
        d.line((w//2,14,w//2,24),fill=shade(col,-23))
        d.rectangle((2,18,7,21),fill=GOLD); d.rectangle((w-9,16,w-4,19),fill=PINK)
        if key=="cab":
            d.rectangle((31,3,39,5),fill=GOLD,outline=INK)
        if key=="van":
            d.rectangle((28,5,52,14),fill=shade(col,13));d.line((30,7,49,7),fill=EDGE)
        lib.add(key,im,(4,20,w-8,12),"vehicle")
    for key,col in [("lamp",MINT),("lamp_amber",GOLD),("lamp_pink",PINK)]:
        im,d=canvas(28,59)
        d.ellipse((6,51,18,57),fill=DARK,outline=INK)
        d.rectangle((10,10,14,52),fill=INK);d.line((11,11,11,50),fill="#657785",width=2)
        d.line([(12,12),(16,5),(24,5)],fill=INK,width=5)
        d.line([(11,10),(16,4),(24,4)],fill=EDGE,width=2)
        d.rectangle((16,5,26,9),fill=INK);d.rectangle((17,8,25,9),fill=col)
        d.rectangle((10,35,14,38),fill=col)
        lib.add(key,im,(8,51,10,6),"lamp",True,col,49,(20,13))
    for key,col in [("rail","#638088"),("barricade","#ca955d")]:
        im,d=canvas(50,24)
        for x in (3,43):
            d.rectangle((x,4,x+3,21),fill=INK);d.line((x+1,4,x+1,19),fill=EDGE)
            d.rectangle((x-2,20,x+6,22),fill=DARK)
        d.rectangle((3,5,46,10),fill=col,outline=INK)
        if key=="rail":
            d.line((4,15,44,15),fill=EDGE,width=2)
        else:
            for x in range(6,40,10):
                d.line((x,9,x+4,6),fill=DARK,width=3)
        lib.add(key,im,(2,17,46,5))
    im,d=canvas(47,29)
    cabinet(d,2,7,43,19,"#38635d","#86a99a",5)
    d.rectangle((4,5,14,12),fill="#e1cea2",outline=INK)
    for x in (17,21,38):
        d.line((x,11,x-1,18),fill="#638b7e")
    d.line((32,16,38,16),fill=MINT,width=2);d.line((35,13,35,19),fill=MINT,width=2)
    lib.add("rest_cot",im,(3,18,40,8),"rest",False,MINT,24,(35,15))
    for key in ("terminal","vendor","beacon"):
        w,h=(25,43) if key!="vendor" else (33,45)
        im,d=canvas(w,h)
        if key=="beacon":
            d.ellipse((2,h-9,w-3,h-2),fill=STEEL,outline=INK)
            cabinet(d,7,13,10,24,DARK,EDGE,3)
            d.polygon([(12,1),(19,9),(12,20),(5,9)],fill="#4c9caa",outline=INK)
            d.line((12,4,14,9),fill=MINT,width=2)
        else:
            cabinet(d,2,3,w-4,h-4,"#405360","#7c8b90",5)
            d.rectangle((5,10,w-6,h-16),fill="#132b39",outline=INK)
            for j in range(3):
                d.line((7,14+j*3,w-10-(j%2)*4,14+j*3),fill=MINT if key=="terminal" else PINK)
            vent(d,6,h-11,w-15,5)
        lib.add(key,im,(3,h-10,w-6,8),"signal",True,MINT if key!="vendor" else PINK,25,(w//2,16))
    im,d=canvas(48,45)
    cabinet(d,5,24,37,18,"#764d46","#aa7b58",4)
    for x in (8,37):
        d.line((x,11,x,29),fill=EDGE,width=2)
    d.polygon([(6,5),(39,5),(46,15),(1,15)],fill="#bc685c",outline=INK)
    for x in range(7,38,9):
        d.line((x,6,x-3,14),fill="#dfb47e",width=3)
    for x in (11,22,32):
        d.ellipse((x,24,x+6,27),fill=GOLD)
    lib.add("cart",im,(5,33,37,9),"prop",True,GOLD,24,(22,20))
    for key in ("tank","generator","planter","pallet","duct","bollard"):
        sizes={"tank":(44,61),"generator":(53,38),"planter":(41,29),"pallet":(38,18),"duct":(54,28),"bollard":(12,20)}
        w,h=sizes[key];im,d=canvas(w,h)
        if key=="tank":
            d.rectangle((4,13,w-5,h-12),fill="#58696c",outline=INK)
            d.ellipse((4,h-22,w-5,h-5),fill="#495c64",outline=INK)
            d.ellipse((4,3,w-5,23),fill="#88928c",outline=INK)
            for y in (25,40):
                d.arc((4,y-8,w-5,y+5),0,180,fill=EDGE,width=2)
            d.line((12,22,12,43),fill="#91a09a",width=2);label(d,(18,25),"03",GOLD)
        elif key=="generator":
            cabinet(d,2,5,w-4,h-6,"#575e60","#88918a",8)
            fan(d,16,21,8);vent(d,30,16,12,12);d.rectangle((34,8,42,10),fill=GOLD)
        elif key=="planter":
            cabinet(d,1,13,w-2,15,"#6b6760","#82857c",4)
            for x,y in [(5,7),(13,3),(22,8),(28,4),(19,1)]:
                d.polygon([(x,y+10),(x+2,y),(x+5,y+5),(x+9,y+1),(x+7,y+11)],fill="#49766b",outline="#2b484a")
        elif key=="pallet":
            for y in (4,8,12):
                d.rectangle((2,y,w-3,y+3),fill="#856c59",outline=DARK)
        elif key=="duct":
            d.line([(2,19),(12,19),(17,11),(w-4,11)],fill=INK,width=13)
            d.line([(2,17),(11,17),(17,9),(w-4,9)],fill="#71838a",width=8)
            for x in (24,36,47):
                d.line((x,5,x,15),fill="#a5a595",width=2)
        else:
            cabinet(d,3,2,7,16,"#586473","#c8a465",3)
            d.line((4,8,8,8),fill=GOLD,width=2)
        lib.add(key,im,(max(2,w//10),h-10,max(6,int(w*.8)),8))
    for i in range(4):
        im,d=canvas(31,26)
        cabinet(d,1,5,29,18,"#455763","#74858a",3)
        fan(d,15,12,9,i*.36)
        lib.add("fan"+str(i),im,(2,17,27,5))
    lib.cycle("fan0",["fan0","fan1","fan2","fan3"],[170]*4)
    for i in range(3):
        im,d=canvas(21,55)
        d.rectangle((8,7,10,53),fill=STEEL)
        d.rectangle((1,3,18,32),fill=DARK,outline=INK)
        d.rectangle((3,5,16,30),outline="#b36e90")
        for j in range(3):
            yy=9+j*7
            d.line([(5,yy),(13,yy),(10,yy+3),(6,yy+3)],fill=MINT if i==j else PINK,width=2)
        lib.add("ticker"+str(i),im,(7,49,5,5),"sign",True,PINK,32,(10,19))
    lib.cycle("ticker0",["ticker0","ticker1","ticker2"],[420,420,420])
    im,d=canvas(132,36)
    for off,c in ((0,INK),(3,"#354653")):
        d.line([(0,4+off),(22,11+off),(44,17+off),(71,20+off),(96,16+off),(131,5+off)],fill=c,width=2)
    for x,y in [(17,12),(42,18),(69,22),(95,18),(117,11)]:
        d.rectangle((x,y,x+2,y+4),fill=GOLD)
    lib.add("wire",im,None,"overhang",True)
    im,d=canvas(120,51)
    d.polygon([(4,5),(113,1),(119,31),(101,37),(84,33),(68,40),(40,35),(22,42),(0,36)],fill="#69435d",outline=INK)
    for x in (12,32,55,78,99):
        d.line((x,5,x-5,33),fill="#97627d",width=2)
    d.line((1,39,116,32),fill="#cd9069")
    lib.add("awning",im,None,"overhang",True)
    im,d=canvas(70,40)
    for j in range(7):
        d.rectangle((2+j%2,6+j*4,67,9+j*4),fill=("#7b8790" if j%2 else "#6b7781"),outline="#374657")
    for x in (0,66):
        d.line((x+1,1,x+1,35),fill="#d9aa70",width=3)
    lib.add("stairs",im,None,"decal")
    for name,r,accent in [("plaza_seal",78,"#8bb2ab"),("boss_seal",66,"#83cbbb"),("base_seal",46,"#bcab80")]:
        im,d=canvas(r*2+1,r*2+1)
        for inset in (2,6,14):
            d.ellipse((inset,inset,2*r-inset,2*r-inset),outline=accent if inset!=6 else "#526976",width=2 if inset==2 else 1)
        for i in range(16):
            a=i*math.pi/8
            d.line([(r+int((r-8)*math.sin(a)),r+int((r-8)*math.cos(a))),
                    (r+int((r-14)*math.sin(a)),r+int((r-14)*math.cos(a)))],fill=accent,width=2)
        d.polygon([(r,22),(r+11,r),(r,r-5),(r-11,r)],outline=accent,width=2)
        d.line((r,r+10,r,r*2-23),fill=accent)
        lib.add(name,im,None,"decal")
    for name,color in [("wet_blue","#588390"),("wet_pink","#925c7c"),("wet_gold","#987a59")]:
        im,d=canvas(65,25)
        for x,y,ln in [(6,7,35),(16,9,33),(3,12,14),(24,12,38),(12,16,31),(31,18,15),(20,21,12)]:
            d.line((x,y,x+ln,y),fill=(*rgb(color),134))
        lib.add(name,im,None,"decal")
    for name,txt in [("mark_s","S / 01"),("mark_n","N / 02"),("mark_d","DOCK"),("mark_l","LAB  7"),("mark_m","MKT"),("mark_p","PLAZA")]:
        im,d=canvas(64,18)
        label(d,(3,2),txt,"#a1aca3",2)
        lib.add(name,im,None,"decal")
    for key,col in [("pool_teal","#41b59f"),("pool_pink","#c35d88"),("pool_gold","#c78d53")]:
        im,d=canvas(96,54)
        for k,alpha in ((0,11),(6,14),(13,18),(22,21)):
            d.ellipse((k,k//2,95-k,53-k//2),fill=(*rgb(col),alpha))
        lib.add(key,im,None,"light")
    im,d=canvas(100,27)
    d.polygon([(0,2),(84,0),(99,18),(93,24),(18,25),(3,17)],fill=(11,18,35,86))
    d.polygon([(2,3),(82,1),(91,13),(86,19),(11,19),(3,14)],fill=(9,17,30,101))
    lib.add("cast_shadow",im,None,"decal")
    # Hand-aligned street names remain readable at the logical game resolution.
    options=["/System/Library/Fonts/STHeiti Medium.ttc","/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"]
    face=next((p for p in options if Path(p).exists()),None)
    for key,title,code,arrow,col in [
        ("to_neon","燕灯街","N  02","N",PINK),("to_base","测绘站","W  01","W",MINT),
        ("to_market","下层市集","S  03","S",GOLD),("to_plaza","中央广场","E  06","E","#abcecf"),
        ("to_labs","试验场","N  07","N",MINT),("to_yard","换热厂","E  04","E",GOLD),
        ("to_alley","折线里","W  05","W","#c4a5cb")]:
        im,d=canvas(80,46)
        for x in (13,68):
            d.rectangle((x,24,x+3,44),fill=INK);d.line((x+1,25,x+1,42),fill=EDGE)
        d.rectangle((1,2,78,27),fill=INK);d.rectangle((3,4,75,24),fill="#234047",outline="#638389")
        d.line((5,25,72,25),fill=col)
        if face:
            mask=Image.new("1",(53,14));ImageDraw.Draw(mask).text((0,-1),title,font=ImageFont.truetype(face,12),fill=1)
            d.bitmap((7,5),mask,fill="#d4e6d9")
        label(d,(7,17),code,col)
        ax,ay=66,13
        vectors={"N":(0,-1),"S":(0,1),"E":(1,0),"W":(-1,0)}
        vx,vy=vectors[arrow];d.line((ax-vx*4,ay-vy*4,ax+vx*4,ay+vy*4),fill=col,width=2)
        d.polygon([(ax+vx*6,ay+vy*6),(ax+vx-vy*4,ay+vy+vx*4),(ax+vx+vy*4,ay+vy-vx*4)],fill=col)
        lib.add(key,im,(10,40,60,5),"sign",True,col,18,(68,15))


def add_landmarks(lib):
    groups = [
        ("landmarks", [("station",188,185),("theatre",208,192),("market_gate",196,147),
                       ("foundry",216,183),("laboratory",218,182),("tower",150,180)]),
        ("streets",[("noodles",145,130),("workshop",155,130),("tenement",128,174),
                    ("records",151,139),("depot",171,139),("metro",136,118)]),
        ("yards",[("pocket_pine",88,74),("container_stack",103,88),("greenhouse",122,115),
                  ("pressure_plant",120,100),("ruin_wall",95,58),("newsstand",85,87)])]
    for sheet,items in groups:
        split={"streets":540,"landmarks":482,"yards":512}[sheet]
        for (key,maxw,maxh),piece in zip(items,sprite_cells(sheet,split)):
            ratio=min(maxw/piece.width,maxh/piece.height)
            size=(round(piece.width*ratio),round(piece.height*ratio))
            pix=game_pixels(piece,size)
            # Fit the two principal entry portals to the 44 px visible actor.
            # Reuse the original lintel, frame and threshold as one pixel module.
            portal={"station":(78,122,121,166,55),"laboratory":(73,140,118,180,56)}.get(key)
            if portal:
                l,t,rr,b,dh=portal
                block=pix.crop((l,t,rr,b)).resize((rr-l,dh),Image.Resampling.NEAREST)
                pix.alpha_composite(block,(l,b-dh))
            w,h=pix.size
            color={"station":"#90e3bb","theatre":"#f576a8","market_gate":"#eb9c78","foundry":"#e59d62",
                   "laboratory":"#76ded1","tower":"#71cadd","noodles":"#f4b774","records":"#e480b0"}.get(key,"#89b8bd")
            lib.add(key,pix,(round(w*.09),round(h*.72),round(w*.82),round(h*.24)),"building",True,color,39,(w//2,round(h*.72)))


def make_walk():
    # Original coat, eye and bag stay intact. Split the lower body at its
    # centerline to articulate alternating feet; move the torso once per stride.
    idle=Image.open(ART/"actor"/"idle.png").convert("RGBA")
    walk=Image.new("RGBA",(32*6,48*4))
    phases=[(0,0,0),(-1,1,-1),(-2,2,0),(0,0,0),(1,-1,-1),(2,-2,0)]
    for row in range(4):
        for col,(left,right,bob) in enumerate(phases):
            f=idle.crop((32*(col%6),row*48,32*(col%6+1),(row+1)*48))
            im=Image.new("RGBA",(32,48))
            line=36 if row<2 else 37
            if row<2:
                for x0,x1,dy in [(0,16,left),(16,32,right)]:
                    im.alpha_composite(f.crop((x0,line,x1,48)),(x0,line+min(1,dy)))
            else:
                for x0,x1,dx in [(0,15,left),(15,32,right)]:
                    im.alpha_composite(f.crop((x0,line,x1,48)),(x0+dx,line+min(0,dx//2)))
            im.alpha_composite(f.crop((0,0,32,line+1)),(0,bob))
            walk.paste(im,(32*col,48*row))
    walk.save(ART/"actor"/"walk.png")


def expansion_props(lib):
    im,d=canvas(64,44)
    d.polygon([(0,7),(3,1),(63,1),(63,42),(0,42)],fill="#4e485b",outline=INK)
    d.rectangle((0,4,63,8),fill="#777582")
    for y in (12,23,34):
        d.line((0,y,63,y),fill="#393446")
        for x in range(6+(y%2)*12,64,26):
            d.line((x,y,x,y+10),fill="#393446")
    d.line((0,14,63,14),fill="#272739",width=3)
    d.line((0,13,63,13),fill="#8b6778")
    for x in (4,53):
        d.rectangle((x,3,x+4,40),fill=DARK)
        d.line((x+1,5,x+1,35),fill="#697083")
        d.point((x+2,8),fill=GOLD)
    lib.add("retaining",im,(0,35,64,8),"wall",True)
    im,d=canvas(128,39)
    for y in (3,23):
        d.rectangle((0,y,127,y+5),fill="#4a4658",outline=INK)
        d.line((1,y+1,126,y+1),fill="#70657a")
    for x in range(0,128,16):
        d.line((x,24,x+12,7),fill=INK,width=4)
        d.line((x,22,x+11,7),fill="#6f6477",width=2)
    for x in (12,82):
        d.rectangle((x,25,x+23,30),fill=INK)
        d.line((x+2,29,x+21,29),fill="#ffd793",width=2)
    lib.add("market_truss",im,None,"overhang",True,GOLD,28,(27,30))
    im,d=canvas(48,65)
    d.rectangle((11,11,34,58),fill="#433c52",outline=INK)
    for y in (12,24,45,55):
        d.rectangle((9,y,36,y+3),fill="#686577",outline=INK)
    d.line((16,17,16,54),fill="#7f697a",width=2)
    d.rectangle((8,54,37,62),fill="#5c5265",outline=INK)
    d.rectangle((15,19,29,22),fill="#d99f75")
    lib.add("undercroft_pier",im,(10,54,27,9),"wall",True)
    im,d=canvas(65,49)
    cabinet(d,1,24,63,22,"#744f58","#a68069",5)
    for x in (3,60):
        d.line((x,8,x,36),fill=DARK,width=3)
    d.polygon([(3,5),(59,2),(64,16),(1,18)],fill="#835274",outline=INK)
    d.line((4,16,61,14),fill=PINK,width=2)
    for x in range(7,56,9):
        d.rectangle((x,26-x%3,x+5,30),fill=("#efa867" if x%2 else "#88b5b0"),outline=DARK)
    label(d,(16,35),"SPARES",GOLD)
    lib.add("parts_stall",im,(2,36,60,9),"prop",True,GOLD,25,(31,24))
    for key,col in [("door_service","#916947"),("door_clean","#507f7a")]:
        im,d=canvas(34,56)
        cabinet(d,1,1,32,54,"#324350","#88928e",5)
        d.rectangle((5,7,28,52),fill=INK)
        d.rectangle((7,8,26,51),fill=col)
        d.line((16,9,16,50),fill=shade(col,-25),width=2)
        d.rectangle((8,12,12,23),fill="#9cc6be")
        d.rectangle((20,12,24,23),fill="#709e9b")
        d.rectangle((22,32,24,35),fill=GOLD)
        d.line((4,53,29,53),fill=EDGE)
        lib.add(key,im,None,"facade")
    for key,col in [("window_lit","#dfb272"),("window_cool","#79b8bc")]:
        im,d=canvas(40,23)
        d.rectangle((1,2,38,19),fill="#75858b",outline=INK)
        d.rectangle((4,5,35,16),fill=col)
        for x in (13,26):
            d.line((x,4,x,18),fill=DARK,width=2)
        d.line((4,14,10,9),fill=shade(col,20));d.line((17,13,23,8),fill=shade(col,12))
        d.rectangle((0,19,39,21),fill=STEEL,outline=INK)
        lib.add(key,im,None,"facade",False,col,19,(20,14))


def main():
    from pixels import make_tiles
    ids=make_tiles()
    lib=Library()
    for i,spec in enumerate(SHOP):
        modular_shop(lib,i,spec)
    street_props(lib)
    add_landmarks(lib)
    expansion_props(lib)
    lib.finish()
    save_json(ART/"source"/"brush-index.json",dict(terrain=ids,objects=lib.names))
    make_walk()


if __name__=="__main__":
    main()
