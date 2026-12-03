"""The authored street plan, reusable frontage rules, and Tiled construction entry."""
import argparse
import json
import math
import os
import random
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from pixels import ART, ROOT

T = 16
ZONES = [
    ("neon","霓虹商业街",(0,0,128,80),"#cc78a3","燕灯剧场",2),
    ("lab","高科技实验区",(128,0,128,80),"#85ccc3","玻璃温室",7),
    ("base","安全基地",(0,80,80,80),"#86c8a8","港务测绘站",1),
    ("plaza","中央广场",(80,80,80,80),"#acbdd0","时标中继塔",6),
    ("industry","工业废墟",(160,80,96,176),"#cb986e","西炉换热站",4),
    ("market","地下黑市",(0,160,80,96),"#c790ad","沉廊集市",3),
    ("alley","狭窄巷道",(80,160,80,96),"#9a9abd","折线里",5)]
BUILDINGS = {
    "base":["workshop","relay","lodging","tenement","laundry","clinic","metro","loft"],
    "neon":["records","arcade","noodles","print","tenement","tea","signal","deli"],
    "lab":["research","clinic","relay","inlet","workshop","signal"],
    "market":["noodles","parts","deli","metro","tea","stack","lodging"],
    "industry":["depot","freight","motor","workshop","stack","inlet"],
    "alley":["tenement","loft","tea","lodging","print","records","parts"],
    "plaza":["metro","clinic","tenement","research","deli","signal","laundry"]}
ROADS_X=[(7,1),(22,3),(44,1),(64,3),(84,1),(106,3),(129,1),(150,3),(169,1),(191,3),(212,1),(232,3),(248,1)]
ROADS_Y=[(7,1),(32,3),(52,1),(70,3),(92,1),(116,3),(134,1),(150,3),(168,1),(186,3),(205,1),(224,3),(245,1)]
BRIDGES=(32,70,116,150,186,224)
COURTS=[(26,100,52,115),(82,58,107,73),(26,167,53,187),(108,101,139,129),
        (193,98,222,121),(208,34,238,63),(109,191,132,211),(21,192,58,218),
        (194,134,216,146),(208,161,227,176),(183,16,202,28)]
SPECIAL=[
    ("station",38,109),("workshop",24,109),("metro",51,108.5),
    ("theatre",95,65.5),("records",82,65),("noodles",108,65),
    ("market_gate",39,177),("noodles",26,178),("metro",53,177),
    ("tower",123,106),("metro",107,106),("records",140,105),
    ("foundry",205,108),("depot",220,110),("workshop",192,108),
    ("laboratory",225,41),("research",212,40),("clinic",239,41),
    ("tenement",114,198),("lodging",126,197.5),("print",137,202)]
LANDINGS=[("base","测绘站前庭",38,112),("neon","燕灯街口",95,69),("market","沉廊下市",39,181),
          ("industry","换热厂卸货台",205,114),("alley","折线里南口",121.5,204.5),
          ("plaza","时标广场",123,117),("lab","七号试验场",225,53)]


def inside(x,y,box):
    a,b,c,d=box
    return a<=x<c and b<=y<d


def region(x,y):
    if y<80:
        return "neon" if x<128 else "lab"
    if x>=160:
        return "industry"
    if y<160:
        return "base" if x<80 else "plaza"
    return "market" if x<80 else "alley"


def canal(y):
    if 95<=y<135:
        return (174,186)
    if 166<=y<220:
        return (178,186)
    return (176,183)


def bridge(y):
    return any(abs(y-b)<=3 for b in BRIDGES)


def road_axes(x,y):
    # Service streets dogleg at district entrances; major streets form a loop.
    def vertical(p,w):
        if w==1 and (int(y)//36+p)%4==0:
            return False
        return abs(x-(p+(3 if w==1 and 150<y<224 else 0)))<=w
    def horizontal(p,w):
        if w==1 and (int(x)//42+p)%3==0:
            return False
        return abs(y-(p+(2 if w==1 and 65<x<148 else 0)))<=w
    v=next(((p,w) for p,w in ROADS_X if vertical(p,w)),None)
    h=next(((p,w) for p,w in ROADS_Y if horizontal(p,w)),None)
    return v,h


def road(x,y):
    if any(inside(x,y,b) for b in COURTS):
        return False
    v,h=road_axes(x,y)
    return bool(v or h)


def stable(x,y):
    return ((x*73856093)^(y*19349663)^35111)&0x7fffffff


def district_paving(x,y):
    matches=[]
    for boundary in (80,160):
        if abs(y+.5-boundary)<4:
            matches.append((y+.5-boundary,region(x,boundary-1),region(x,boundary)))
    for boundary in (80,128,160):
        if abs(x+.5-boundary)<4:
            matches.append((x+.5-boundary,region(boundary-1,y),region(boundary,y)))
    for delta,a,b in sorted(matches,key=lambda m:abs(m[0])):
        if a!=b:
            tier=round((delta+4)/2)
            if tier in (1,2,3):
                return f"join_{a}_{b}_{tier}"
            return a if tier==0 else b
    return region(x,y)


class Plan:
    def __init__(self, sample):
        self.ox,self.oy,self.n=(0,64,128) if sample else (0,0,256)
        self.sample=sample
        index=json.loads((ART/"source"/"brush-index.json").read_text())
        self.ids,self.names=index["terrain"],index["objects"]
        self.tiles=json.loads((ART/"objects"/"city.tsj").read_text())["tiles"]
        self.layers={k:[] for k in ("decals","buildings","entities","front","light","solid","zones","points","nav")}
        self.taken=[]

    def intersects(self,x,y,w,h):
        return x+w>=self.ox*T and y+h>=self.oy*T and x<(self.ox+self.n)*T and y<(self.oy+self.n)*T

    def put(self,key,cx,base,role="buildings",name="",**attributes):
        tile=self.tiles[self.names[key]]
        w,h=tile["imagewidth"],tile["imageheight"]
        x,y=round(cx*T-w/2),round(base*T)
        if self.intersects(x,y-h,w,h):
            self.layers[role].append(dict(tile=self.names[key],x=x-self.ox*T,y=y-self.oy*T,w=w,h=h,
                                          name=name,attrs=attributes))

    def feature(self,role,name,typ,x,y,w=0,h=0,**attrs):
        x,y,w,h=[round(v*T) for v in (x,y,w,h)]
        if not self.intersects(x,y,w,h):
            return
        left,top=self.ox*T,self.oy*T
        if w and h:
            right,bottom=min(x+w,left+self.n*T),min(y+h,top+self.n*T)
            x,y=max(x,left),max(y,top)
            w,h=right-x,bottom-y
            if w<=0 or h<=0:
                return
        self.layers[role].append(dict(name=name,cls=typ,x=x-left,y=y-top,w=w,h=h,attrs=attrs))

    def ground(self):
        ids=self.ids; base=[]; detail=[]
        for y in range(self.oy,self.oy+self.n):
            for x in range(self.ox,self.ox+self.n):
                tile=district_paving(x,y)
                mask=sum(1<<i for i,(dx,dy) in enumerate([(0,0),(1,0),(1,1),(0,1)]) if road(x+dx,y+dy))
                lo,hi=canal(y)
                marks=None
                if mask!=0 and mask!=15:
                    gid=ids["wang"]+mask
                else:
                    if mask==15:
                        tile="road"
                    elif any(road(x+dx,y+dy) for dx,dy in ((-1,0),(2,0),(0,-1),(0,2))):
                        tile="walk"
                    gid=ids[tile]+(y%4)*4+x%4
                v,h=road_axes(x,y)
                if mask==15:
                    if v and h and v[1]==3 and h[1]==3:
                        if abs(x-v[0])==2 and abs(y-h[0])<=2:
                            marks="crossV"
                    elif h and h[1]==3 and y==h[0] and x%3!=2:
                        marks="dashH"
                    elif v and v[1]==3 and x==v[0] and y%3!=2:
                        marks="dashV"
                    elif stable(x,y)%53==0:
                        marks="patch"
                    elif stable(x,y)%237==0:
                        marks="sewer"
                if lo<=x<hi:
                    material="grate" if bridge(y) else "water"
                    gid=ids[material]+(y%4)*4+x%4
                    marks=None
                    if bridge(y):
                        marks="railN" if y in [b-3 for b in BRIDGES] else ("railS" if y in [b+3 for b in BRIDGES] else None)
                    elif x in (lo,hi-1):
                        marks="quayE" if x==lo else "quayW"
                    elif stable(x,y)%21==0:
                        marks="ripple0"
                elif inside(x,y,(27,177,53,187)) and (y in (178,179,184,185)) and x in range(32,46):
                    marks="steps"
                elif inside(x,y,(21,192,58,218)):
                    gid=ids["market"]+(y%4)*4+x%4
                    if (y in (192,193,216,217) and 36<=x<=42) or (x in (56,57) and 202<=y<=205):
                        marks="steps"
                    elif x in (32,46) and y%3!=0:
                        marks="tactile"
                elif inside(x,y,(108,101,139,129)) and (x in (110,136) or y in (103,126)):
                    marks="guideV" if x in (110,136) else "guideH"
                elif inside(x,y,(210,42,239,63)) and (x in (212,236) or y in (44,61)):
                    marks="guideV" if x in (212,236) else "guideH"
                elif inside(x,y,(191,109,222,123)) and y in (111,122):
                    marks="hazard"
                elif inside(x,y,(27,108,52,115)) and y==114:
                    marks="tactile" if x%3!=0 else None
                elif (x==0 or y==0 or x==255 or y==255):
                    gid=ids["grate"]+(y%4)*4+x%4;marks="hazard"
                elif mask==0 and stable(x,y)%137==0:
                    marks="rift" if tile=="industry" else "scuff"
                base.append(gid)
                detail.append(ids[marks] if marks else -1)
        return base,detail

    def landmarks(self):
        for key,x,y in SPECIAL:
            self.put(key,x,y)
            self.taken.append((x-6,y-5,x+6,y+1))
        placements=[
            ("rest_cot",33,111,"entities"),("terminal",41.7,111,"entities"),("beacon",35.1,110.4,"entities"),
            ("hardcase",29,111.4,"buildings"),("supply",48,112,"entities"),("crate",48.9,111.4,"buildings"),
            ("lamp",27.8,112,"buildings"),("lamp",46,109.5,"buildings"),("cab",53,119,"buildings"),
            ("planter",30.4,108.7,"buildings"),("planter",43.9,108.6,"buildings"),
            ("base_seal",38,116.7,"decals"),("mark_s",32.7,113.9,"decals"),("wet_gold",38.6,109.8,"decals"),
            ("wire",21,112,"front"),("fan0",27,108.2,"entities"),("duct",24.5,110.4,"buildings"),
            ("pocket_pine",29.2,109,"buildings"),("container_stack",18.8,110.9,"buildings"),
            ("newsstand",57,109.8,"buildings"),("pressure_plant",191.5,114,"buildings"),
            ("ruin_wall",211.3,116.2,"buildings"),("greenhouse",235.3,43.6,"buildings"),
            ("mark_n",92,71.5,"decals"),("wet_pink",95,67,"decals"),("ticker0",88,66.5,"entities"),
            ("cart",101,68,"buildings"),("cab",105,72,"buildings"),("lamp_pink",86,69,"buildings"),
            ("wire",100.7,65,"front"),("planter",91,65.8,"buildings"),("lamp",104,66,"buildings"),
            ("mark_m",38,183.5,"decals"),("stairs",39,180.2,"decals"),("awning",32,180,"front"),
            ("cart",31,180.3,"buildings"),("vendor",42.8,179,"entities"),("supply",46,180,"entities"),
            ("lamp_amber",33.4,181,"buildings"),("wire",45.5,178.5,"front"),("wet_gold",38,179.4,"decals"),
            ("plaza_seal",123,121,"decals"),("mark_p",125,125,"decals"),("beacon",123,107,"entities"),
            ("planter",112,111,"buildings"),("planter",134,111,"buildings"),("rail",112,121,"buildings"),
            ("rail",135,121,"buildings"),("lamp",114,125,"buildings"),("lamp",132,125,"buildings"),
            ("mark_d",202,117,"decals"),("tank",198,111,"buildings"),("tank",197,113.4,"buildings"),
            ("duct",200,112.8,"buildings"),("fan0",209,109.8,"entities"),("generator",213,111,"buildings"),
            ("barricade",215,115,"buildings"),("van",218,118,"buildings"),("crate",200,118,"buildings"),
            ("boss_seal",225,57,"decals"),("mark_l",226,60.7,"decals"),("terminal",229,42.8,"entities"),
            ("generator",215,45,"buildings"),("generator",235,45,"buildings"),("beacon",219,48,"entities"),
            ("beacon",231,48,"entities"),("lamp",213,58,"buildings"),("lamp",237,58,"buildings"),
            ("wire",117,201,"front"),("awning",124,202,"front"),("vendor",129,202,"entities"),
            ("pallet",111,202,"buildings"),("cart",113,203,"buildings"),("wet_pink",119,204.4,"decals")]
        for args in placements:
            key,x,y,_=args
            link={"target":"market-cache" if y>160 else "base-cache"} if key=="supply" else {}
            self.put(*args,**link)
        for key,x,y in [("to_plaza",52.8,113),("to_neon",61,109.4),("to_base",68.3,120.4),
                        ("to_market",60,146.4),("to_neon",104,73.8),("to_market",44,181.8),
                        ("to_yard",146,118.7),("to_labs",188,108),("to_labs",217,58),
                        ("to_alley",156,189.6),("to_plaza",109.4,126.5)]:
            self.put(key,x,y)
        # Two offset rail lines create measurable formation gates without dead ends.
        for y,xs in [(201,[114,117,123,126]),(206,[115,118,124,127])]:
            for x in xs:
                self.put("barricade",x,y)
        for key,x,y in [("pool_teal",34.8,111.3),("pool_gold",38.5,110.8),("pool_pink",94.5,67.7),
                        ("pool_gold",39,179),("pool_teal",224.8,42.5),("pool_gold",205,110)]:
            self.put(key,x,y,"light")
        # The covered lower concourse has three entrances on the same scene.
        for y in (194,216):
            for x in (23,27,31,47,51,55):
                self.put("retaining",x,y)
        for x,y in [(24,201),(24,208),(54,201),(54,208)]:
            self.put("undercroft_pier",x,y)
        for x,y in [(29,199.5),(47.5,200),(28,210),(48,211.5)]:
            self.put("parts_stall",x,y)
            self.put("pool_gold",x,y+1,"light")
        for x in (25,33,41,49,55):
            self.put("market_truss",x,203.5,"front")
        self.put("stairs",39,194,"decals")
        self.put("stairs",39,217.8,"decals")
        self.put("newsstand",52,214)
        self.put("supply",31,210.8,"entities",target="lower-cache")
        self.put("ticker0",43.5,196.5,"entities")
        for key,x,y in [("ruin_wall",198,137.5),("container_stack",212,139),("ruin_wall",208,144),
                        ("pressure_plant",195,145),("van",206,140),("pallet",202,144),
                        ("ruin_wall",218,166),("tank",211,164),("generator",225,172),("duct",215,173),
                        ("greenhouse",187,22),("greenhouse",198,22),("pocket_pine",193,24.5)]:
            self.put(key,x,y)

    def neighborhoods(self):
        # Parcel fronts share access streets. Gaps between rows give a second path behind each block.
        for sy,sw in ROADS_Y:
            for side in (-1,1):
                row=sy-sw-1.4 if side<0 else sy+sw+8.4
                if not self.oy-2<=row<=self.oy+self.n+8 or not 4<=row<=253:
                    continue
                rng=random.Random(17031+sy*59+side)
                cx=3.0
                while cx<252:
                    district=region(cx,row)
                    key=rng.choice(BUILDINGS[district])
                    tile=self.tiles[self.names[key]]
                    w=tile["imagewidth"]/T
                    cx+=w/2
                    y=row+rng.choice([-.6,0,0,.4])
                    box=(cx-w/2-.3,y-4.8,cx+w/2+.3,y+.5)
                    zones=COURTS+self.taken
                    valid=not any(box[0]<b[2] and b[0]<box[2] and box[1]<b[3] and b[1]<box[3] for b in zones)
                    lo,hi=canal(y)
                    valid=valid and (box[2]<lo-1 or box[0]>hi+1)
                    valid=valid and not any(road(x,yy) for x in range(math.floor(box[0]),math.ceil(box[2])+1) for yy in [y-2,y])
                    if valid and cx+w/2<255:
                        self.put(key,cx,y)
                        self.taken.append(box)
                        if rng.random()<.75:
                            kit={"industry":["pallet","crate","duct","fan0","tank"],"lab":["planter","generator","beacon"],
                                 "market":["cart","hardcase","vendor","crate"],"neon":["ticker0","planter","cart"]}.get(district,["planter","hardcase","pallet","bollard"])
                            prop=rng.choice(kit)
                            self.put(prop,cx+w/2-.4,y+.9,"entities" if prop in ("fan0","ticker0") else "buildings")
                        if rng.random()<.43:
                            self.put(rng.choice(["wet_blue","wet_gold","wet_pink"]),cx,y+1.6,"decals")
                        if district in ("market","alley") and rng.random()<.5:
                            self.put("wire",cx,y+.3,"front")
                    cx+=w/2+rng.choice([1,1.5,2,3])
        for y,sw in ROADS_Y:
            if not self.oy-2<y<self.oy+self.n+2:
                continue
            for x in range(10+(y%7),252,11):
                if any(inside(x,y,(a-2,b-1,c+2,d+1)) for a,b,c,d in COURTS):
                    continue
                if canal(y)[0]-2<x<canal(y)[1]+2 or any(abs(x-p)<=w+2 for p,w in ROADS_X):
                    continue
                zone=region(x,y)
                key={"neon":"lamp_pink","market":"lamp_amber","industry":"lamp_amber"}.get(zone,"lamp")
                self.put(key,x,y-sw-.25)
                if stable(x,y)%3==0:
                    self.put(("van" if zone=="industry" else ("cab" if zone in ("neon","market") else "patrol")),x+2,y+sw-.2)
                if sw==3 and stable(x,y)%2:
                    self.put("wet_blue",x+.6,y+sw+.3,"decals")
        # Lower service quays have equipment and lit crossings along both banks.
        for y in range(8,254,8):
            if bridge(y):
                continue
            lo,hi=canal(y)
            self.put("rail",lo-1.4,y)
            self.put("generator" if y%16 else "tank",hi+1.5,y)

    def infill(self):
        # Placeback courts, close short dead-end lanes with pocket gardens, and
        # give every district a different mix of roofs, low cover and open yards.
        dress={"neon":["newsstand","pocket_pine","record_bins"],"base":["pocket_pine","container_stack","greenhouse"],
               "market":["newsstand","record_bins","container_stack"],"lab":["greenhouse","pocket_pine","pressure_plant"],
               "plaza":["pocket_pine","greenhouse","newsstand"],"industry":["ruin_wall","pressure_plant","container_stack"],
               "alley":["ruin_wall","record_bins","newsstand"]}
        for band in range(2,255,8):
            if not self.oy-8<=band<=self.oy+self.n+5:
                continue
            for lane in range(3,254,9):
                rng=random.Random(stable(lane,band))
                for attempt in range(9):
                    cx=lane+rng.uniform(-3.7,3.7); y=band+rng.uniform(-2.6,2.6)
                    zone=region(cx,y)
                    small=attempt>4 or rng.random()<.32
                    if small:
                        key=rng.choice(dress[zone])
                        if key=="record_bins":
                            key=rng.choice(["cart","pocket_pine","pallet","vendor"])
                    else:
                        key=rng.choice(BUILDINGS[zone])
                    tile=self.tiles[self.names[key]]
                    w=tile["imagewidth"]/T
                    blocking_depth=min(6.8,tile["imageheight"]/T*.62)
                    box=(cx-w/2-.3,y-blocking_depth,cx+w/2+.3,y+.5)
                    if box[0]<1.1 or box[2]>254.9 or box[1]<1 or box[3]>255:
                        continue
                    if any(box[0]<c and a<box[2] and box[1]<d and b<box[3] for a,b,c,d in COURTS+self.taken):
                        continue
                    lo,hi=canal(y)
                    if box[2]>lo-1.5 and box[0]<hi+1.5:
                        continue
                    if any(road(x,yy) for x in [box[0],cx,box[2]] for yy in [y-.2,y-blocking_depth*.5,y-blocking_depth]):
                        continue
                    self.put(key,cx,y)
                    self.taken.append(box)
                    if not small and rng.random()<.6:
                        self.put(rng.choice(["hardcase","planter","duct","crate"]),cx+w*.38,y+.65)
                    break

    def data(self):
        for key,name,(x,y,w,h),color,landmark,number in ZONES:
            self.feature("zones",name,"District",x,y,w,h,key=key,color=color,landmark=landmark,number=number,
                         elevation=-1 if key=="market" else 0, **({"noSpawn":True} if key=="base" else {}))
        for key,name,x,y in LANDINGS:
            self.feature("nav",name,"NavAnchor",x,y,key=key)
        self.feature("points","岑渡出生点","Spawn",38,112,key="entry")
        self.feature("points","测绘站行军床","Rest",32,110.8,2.6,1.8,key="station-rest",respawnDX=19,respawnDY=22)
        self.feature("points","港务补给箱","Loot",48,112.7,key="base-cache",table="field-kit",radius=32)
        self.feature("points","黑市装备箱","Loot",46,180.7,key="market-cache",table="market-gear",radius=32)
        self.feature("points","下层寄存箱","Loot",31,211.5,key="lower-cache",table="salvage",radius=32)
        self.feature("points","黑市交换台","Terminal",42.8,179.8,key="market-exchange",radius=34)
        self.feature("points","街区路线终端","Terminal",41.7,111.8,key="station-guide",radius=32)
        self.feature("points","实验区控制台","Terminal",229,43.6,key="lab-terminal",radius=32)
        for k,n,x,y,w,h in [("neon","街口巡游",89,67,12,4),("industry","卸货区",200,114,12,6),
                             ("plaza","广场演练",114,110,18,13),("alley","穿巷测试",118,201,5,6),
                             ("lab","温室守卫",217,43,14,5)]:
            roster, count, delay = {
                "neon": ("hound,drone", 3, 12), "industry": ("heavy,hound", 3, 18),
                "plaza": ("hound,drone,heavy", 4, 15), "alley": ("hound", 2, 10),
                "lab": ("drone,heavy", 3, 16)
            }[k]
            self.feature("points",n,"Encounter",x,y,w,h,key=k+"-encounter",table="elite" if k=="lab" else "standard",
                         enemyTypes=roster,count=count,respawnSeconds=delay)
        self.feature("points","七号试验场","Boss",217,48,16,12,key="lab-arena",table="boss-test")
        self.feature("points","沉廊入口","Event",36,178.8,6,2,key="market-stairs",event="market.enter")
        self.feature("points","有顶回廊","Event",36,193,6,2,key="market-hall",event="concourse.enter")
        self.feature("nav","黑市下层回廊","NavAnchor",39.5,205.5,key="market-lower")
        self.feature("nav","卸货桥中线","NavAnchor",180.5,116.5,key="canal-bridge")
        for k,x,y in [("west",64,116),("north",106,70),("east",191,116),("south",106,186)]:
            self.feature("nav","路口 "+k,"NavAnchor",x+.5,y+.5,key="junction-"+k)
        for y in BRIDGES:
            for yy in (y-3,y+3):
                lo,hi=canal(yy)
                self.feature("solid","桥侧护栏","Block",lo,yy+.2,hi-lo,.52)
        # The map bounds themselves accept a half-foot margin in the runtime.
        for x,y,w,h in [(0,0,256,1),(0,255,256,1),(0,1,1,254),(255,1,1,254)]:
            self.feature("solid","外缘检修带","Block",x,y,w,h)

    def build(self):
        ground,marks=self.ground()
        self.landmarks();self.neighborhoods();self.infill();self.data()
        return dict(n=self.n,title="128 样区" if self.sample else "测试地图",origin=[self.ox,self.oy],
                    ground=ground,marks=marks,layers=self.layers)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("stage",choices=["sample","city"])
    ap.add_argument("--output",type=Path,help="Destination for a fresh map. An existing file is preserved.")
    args=ap.parse_args()
    out=(args.output or ROOT/"maps"/(args.stage+".tmj")).resolve()
    if out.exists():
        ap.error("目标已存在，请用 --output 指向新的 .tmj 文件以保留手工编辑")
    out.parent.mkdir(parents=True,exist_ok=True)
    tiled=os.environ.get("TILED_BIN") or shutil.which("tiled") or "/Applications/Tiled.app/Contents/MacOS/Tiled"
    with TemporaryDirectory() as tmp:
        spec=Path(tmp)/"plan.json"
        spec.write_text(json.dumps(Plan(args.stage=="sample").build(),ensure_ascii=False),encoding="utf-8")
        # Opening an actual map with external references lets the native writer
        # retain shared TSJs; reading two unattached assets would embed copies.
        seed=Path(tmp)/"empty.tmj"
        refs=[dict(firstgid=1,source=str(ART/"tiles"/"terrain.tsj")),dict(firstgid=1000,source=str(ART/"objects"/"city.tsj"))]
        seed.write_text(json.dumps(dict(type="map",version="1.10",orientation="orthogonal",width=1,height=1,
                                        tilewidth=16,tileheight=16,layers=[],tilesets=refs)),encoding="utf-8")
        script=Path(tmp)/"build.js"
        prefix="const inputPath=%s, seedPath=%s, outputPath=%s;\n"%tuple(json.dumps(str(p),ensure_ascii=False) for p in [spec,seed,out])
        shadow=(ROOT/"extensions"/"shadows.js").read_text()
        script.write_text(prefix+shadow+"\n"+(ROOT/"tools"/"tiled-build.js").read_text(),encoding="utf-8")
        subprocess.run([tiled,"--evaluate",str(script)],check=True)
    if not out.is_file():
        raise RuntimeError("Tiled did not write the map")
    print(out)


if __name__=="__main__":
    main()
