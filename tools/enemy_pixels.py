"""Articulated pixel masters. All dimensions are world pixels before orthographic projection."""
from pathlib import Path
import json
import math
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "art/enemies"
DEG = math.pi / 180
DIRS = {"front": 12, "back": 192, "left": -77, "right": 77}
CLIPS = {"idle": 6, "move": 8, "turn": 4, "windup": 5, "attack": 4, "recover": 4, "hit": 3, "death": 7}
CELLS = {"hound": (72, 56, 36, 44), "drone": (72, 64, 36, 52), "heavy": (88, 88, 44, 72)}
NAMES = {"hound": "机械猎犬", "drone": "武装无人机", "heavy": "重装机器人"}
# The three steps of each ramp represent shadow, plating and the upper lit surface.
INK = "#101a2b"
GUN = ("#263144", "#465364", "#78939d")
STEEL = ("#384658", "#647484", "#9baeb1")
RED = ("#682f42", "#aa4655", "#ec736a")
BONE = ("#797568", "#b8ae91", "#f2e3ba")
TEAL = ("#255866", "#368582", "#8ed8bf")
GOLD = ("#805137", "#be8047", "#f2b76d")
VIOLET = ("#48465f", "#716b87", "#a4a1ba")
SHELL = ("#5d5755", "#8c8070", "#bbafa1")
REDLIGHT = "#ff6270"
ICE = "#bffff1"


class Rig:
    def __init__(self, cell, angle, fall=0, jerk=0):
        self.w, self.h, self.ax, self.ay = cell
        self.c, self.s = math.cos(angle*DEG), math.sin(angle*DEG)
        self.fall, self.jerk = fall, jerk
        self.parts = []
        self.weapon = False

    def project(self, p):
        x, y, z = p
        # A fall tips the whole assembly around its foot; joints collapse separately.
        tilt = self.fall*.90
        x, z = x*math.cos(tilt) + z*math.sin(tilt)*.49, max(1, z*math.cos(tilt) - x*math.sin(tilt)*.30)
        y += self.jerk * z / 30
        depth = y*self.c-x*self.s
        return ((round(self.ax+x*self.c+y*self.s), round(self.ay+depth*.46-z)), depth+z*.58)

    def add(self, center, painter, bias=0):
        self.parts.append((self.project(center)[1]+bias, self.weapon, painter))

    def line(self, a, b, width, ramp, bias=0):
        p = self.project(a)[0]
        q = self.project(b)[0]
        def paint(d):
            d.line([p,q], INK, width+2)
            d.line([p,q], ramp[1], width)
            if width > 2:
                d.line([(p[0]-1,p[1]-1),(q[0]-1,q[1]-1)], ramp[2], max(1,width//3))
        self.add(tuple((m+n)/2 for m,n in zip(a,b)), paint, bias)

    def light(self, p, color, size=2, bias=2):
        (x,y),_ = self.project(p)
        self.add(p, lambda d:d.rectangle((x-size//2,y,x+(size-1)//2,y+max(0,size//3)),fill=color), bias)

    def plate(self, x,y,z, w,l,h, ramp, cut=2, lean=0):
        # z is the bottom of the plate. A chamfered rim keeps faces legible at 1×.
        a,b = w/2,l/2
        k = min(cut,a*.65,b*.65)
        ring = [(-a+k,-b),(a-k,-b),(a,-b+k),(a,b-k),(a-k,b),(-a+k,b),(-a,b-k),(-a,-b+k)]
        base = [(x+i,y+j,z) for i,j in ring]
        top = [(x+i,y+j+lean,z+h) for i,j in ring]
        pb = [self.project(p)[0] for p in base]
        pt = [self.project(p)[0] for p in top]
        faces = []
        for i in range(8):
            j=(i+1)%8
            if pt[j][0] >= pt[i][0]:
                continue
            faces.append(([pt[i],pt[j],pb[j],pb[i]], ramp[1] if (pt[i][1]-pt[j][1])<1 else ramp[0]))
        def paint(d):
            for poly,color in faces:
                d.polygon(poly, fill=color)
                d.line(poly[2:], INK, 1)
            d.polygon(pt, fill=ramp[2])
            # Lower lip and left rim describe the bevel without outlining every panel.
            for i in range(8):
                j=(i+1)%8
                if pt[j][0]<pt[i][0] and h>3:
                    d.line([pt[i],pt[j]],ramp[1])
        self.add((x,y,z+h*.5),paint)

    def rotor(self, x,y,z, radius, phase, ramp):
        (cx,cy),_=self.project((x,y,z))
        r=radius
        def paint(d):
            box=(cx-r,cy-round(r*.43),cx+r,cy+round(r*.43))
            d.ellipse((box[0],box[1]+2,box[2],box[3]+3),fill=INK)
            d.ellipse(box,fill=ramp[1],outline=ramp[2],width=2)
            d.ellipse((box[0]+3,box[1]+2,box[2]-3,box[3]-1),fill=INK)
            for i in range(3):
                a=phase+i*math.tau/3
                d.line([(cx,cy),(cx+round((r-3)*math.cos(a)),cy+round((r-3)*.35*math.sin(a)))],ramp[2],1)
            d.point((cx,cy),ICE)
        self.add((x,y,z),paint)

    def render(self):
        body=Image.new("RGBA",(self.w,self.h))
        visible=Image.new("RGBA",body.size)
        for _,weapon,paint in sorted(self.parts,key=lambda part:part[0]):
            layer=Image.new("RGBA",body.size)
            paint(ImageDraw.Draw(layer))
            if weapon:
                visible.alpha_composite(layer)
            else:
                body.alpha_composite(layer)
                visible.paste((0,0,0,0),(0,0),layer.getchannel("A"))
        merged=Image.alpha_composite(body,visible)
        return body,visible,merged


def hound(r, gait, breath, tension, attack, fall, flash, variant):
    bob=breath+abs(math.sin(gait))*.8
    hip=15+bob-5*tension+4*attack-10*fall
    stretch=4*attack-2*tension
    for side in (-1,1):
        for end in (-1,1):
            stride=math.sin(gait)*side*end*5
            lift=max(0,math.cos(gait)*side*end)*3 if gait else 0
            root=(side*5,end*9,hip)
            knee=(side*6,end*9-4+stride*.45,hip*.60+lift)
            heel=(side*7,end*9+(2 if end<0 else -2)+stride,4+lift+4*attack)
            toe=(side*7,end*(10+attack*5)+stride+2,1+lift+4*attack)
            r.line(root,knee,5,RED if end>0 else STEEL)
            r.line(knee,heel,3,GUN)
            r.line(heel,toe,2,BONE)
            r.plate(toe[0],toe[1]+1,toe[2]-1,4,6,2,GUN)
            r.light(knee,"#c78571",2)
    r.line((0,-10,hip+2),(0,-19,hip+7+3*tension),3,GUN)
    r.line((0,-19,hip+7+3*tension),(0,-26,hip+6+5*tension),2,RED)
    r.plate(0,-6,hip-2,12,13,6,GUN,3)
    r.plate(0,5,hip-1,15,15,8,RED,4,-2)
    r.plate(0,1,hip+7,8,12,2,BONE,2)
    for j in (-3,0,3):
        r.plate(0,j,hip+8,5,1,1,GUN,0)
    neck=hip+5+2*tension
    r.line((0,8,hip+3),(0,15+stretch,neck),5,GUN)
    r.plate(0,15+stretch,neck-1,11,10,7,STEEL,3)
    for side in (-1,1):
        r.line((side*4,13+stretch,neck+3),(side*5,10+stretch,neck+(9 if variant==0 else 13)),3,RED)
    r.plate(0,20+stretch,neck,9,7,4,RED,2,1)
    r.plate(0,20+stretch,neck+4,10,3,2,GUN,1)
    for side in (-1,1):
        r.light((side*3,22+stretch,neck+5),flash or "#ff555e",3,5)
        r.light((side*3,23+stretch,neck+5),flash or "#ffb4a2",1,5)
    for side in (-1,1):
        r.light((side*4.6,18+stretch,neck+4),flash or REDLIGHT,3,4)
    r.weapon=True
    r.plate(0,20+stretch,neck-3-2*attack,8,9+2*attack,2,GUN,2)
    for s in (-1,1):
        r.line((s*3,22+stretch,neck),(s*3,23+stretch,neck-3-attack),1,BONE,3)
    r.weapon=False
    if variant:
        r.plate(0,-6,hip+4,13,14,10,SHELL,3)


def drone(r, gait, breath, tension, attack, fall, flash, variant, phase):
    z=25+breath+math.sin(gait)*1.4+2*tension-3*attack-18*fall
    for s in (-1,1):
        span=(15 if not variant else 10)+2*tension
        r.line((s*3,0,z),(s*span,-2,z+3),4,GUN)
        r.rotor(s*span,-2,z+4,9 if not variant else 6,phase*math.tau+s*.8,TEAL)
        r.line((s*span,-3,z+2),(s*(span+2),-9,z+5),2,STEEL)
        r.light((s*(span+5),0,z+4),flash or ICE,2)
    if variant:
        r.rotor(0,-12,z+6,8,phase*5,TEAL)
    r.plate(0,0,z-6,13,15,8,STEEL,4)
    r.plate(0,-1,z+1,14,15,4,TEAL,4,1)
    r.plate(0,-2,z+5,5,9,1,BONE,1)
    r.plate(0,7,z-1,9,6,4,GUN,2)
    r.light((0,10,z+1), flash or ICE,4,4)
    r.line((0,-6,z+3),(0,-9,z+11),1,GUN)
    r.light((0,-9,z+11),REDLIGHT,1)
    # Gun cradles below the hull, independently replaceable per animation frame.
    drone_gun(r,z,attack,flash)
    r.mount=r.project((0,0,z-9))[0]


def drone_gun(r,z,attack,flash):
    r.weapon=True
    r.plate(0,3,z-11,8,10,5,VIOLET)
    r.plate(0,10-3*attack,z-10,5,13,4,GUN,1)
    r.plate(0,15-3*attack,z-10,6,3,4,TEAL,1)
    r.light((0,17-3*attack,z-8), flash or ICE,2,5)
    r.weapon=False
    r.muzzle=r.project((0,17-3*attack,z-8))[0]


def heavy(r,gait,breath,tension,attack,fall,flash,variant):
    dip=3*tension+6*attack+17*fall
    hip=23+breath-dip
    for s in (-1,1):
        stride=s*math.sin(gait)
        lift=max(0,3*math.cos(gait)*s) if gait else 0
        r.plate(s*9,2+4*stride,lift,11,15,6,GUN,3,1)
        r.plate(s*9,2+4*stride,4+lift,10,10,10,GOLD,2,-1)
        r.line((s*9,0,hip+2),(s*9,1+4*stride,9+2*stride),6,STEEL)
        r.plate(s*9,6+3*stride,9,8,4,5,SHELL,1)
    r.plate(0,0,hip-4,21,15,8,GUN,3)
    r.plate(0,0,hip+3,26,16,14,SHELL,4,-1)
    r.plate(0,5,hip+7,20,9,10,GOLD,3)
    for side in (-1,1):
        for j in range(3):
            r.line((side*(7-j),9.8,hip+15-j*2),(side*(3-j*.5),10.4,hip+14-j*2),1,GUN,3)
        r.light((side*9,7,hip+18),BONE[2],2)
        r.light((side*8,7.5,hip+4),GOLD[2],2)
    for s in (-1,1):
        r.plate(s*7,-6,hip+14,6,9,8,STEEL,2)
        r.plate(s*7,-6,hip+22,4,5,1,GUN,1)
    r.plate(0,1,hip+17,12,13,8,GUN,3,1)
    r.plate(0,1,hip+24,14,12,3,GOLD,3,1)
    r.line((-5,8.4,hip+21),(5,8.4,hip+21),2,GUN,5)
    r.light((0,9.2,hip+21),flash or "#ff8a51",7,7)
    r.light((-2,9.3,hip+21),flash or "#fff2b2",2,8)
    for s in (-1,1):
        # One oversized piledriver and one bracing hand keep the silhouette asymmetric.
        big=(s==1 or variant)
        reach=(6+12*attack-6*tension) if big else (1+4*math.sin(gait))
        elbow=hip+5+(18*tension if big else 2*tension)-5*attack
        fist=hip-7+(30*tension if big else 0)-(9*attack if big else 0)
        x=s*(20 if big else 17)
        r.line((s*13,0,hip+14),(x,-1,elbow+1),7,GUN)
        r.plate(s*15,-1,hip+9,12 if big else 10,15,11,GOLD if big else SHELL,4)
        r.plate(s*15,-1,hip+20,7,9,1,STEEL,2)
        r.light((s*16,6.5,hip+15),BONE[2],3,3)
        r.line((x,-1,elbow),(x,reach,fist+3),6,STEEL)
        r.weapon=True
        r.plate(x,reach,max(1,fist),13 if big else 8,15 if big else 8,13 if big else 6,GOLD if big else GUN,3)
        if big:
            for j in (-3,1):
                r.plate(x+j,reach,max(1,fist)+13,2,11,1,GUN,0)
            r.plate(x,reach+2,max(0,fist-2),12,13,4,STEEL,2)
            for band in (5,9):
                r.line((x+5,reach-3,max(1,fist)+band),(x+6,reach+4,max(1,fist)+band-1),2,GUN,3)
            r.light((x,reach+8,max(2,fist)+7),flash or "#ffd88e",4,4)
        r.weapon=False


def make_frame(kind, clip, i, direction, variant=0, socket=False):
    n=CLIPS[clip]; t=i/max(1,n-1); phase=i/n
    gait=phase*math.tau+.001 if clip=="move" else 0
    breath=round(math.sin(phase*math.tau)*(1.6 if kind=="drone" else 1)) if clip in ("idle","move") else 0
    tension=t if clip=="windup" else 0
    attack=(1-t*.25) if clip=="attack" else (.7*(1-t) if clip=="recover" else 0)
    fall=t if clip=="death" else 0
    jerk=([4,-2,1][i] if clip=="hit" else 0)
    order=("front","right","back","left")
    previous=order[order.index(direction)-1]
    sweep=(DIRS[direction]-DIRS[previous])%360
    angle=DIRS[direction]-(1-t)*sweep if clip=="turn" else DIRS[direction]
    r=Rig(CELLS[kind],angle,fall,jerk)
    flash=("#fff5bc" if i%2==0 else "#ff9256") if clip=="windup" else ("#514850" if fall>.55 else None)
    args=(r,gait,breath,tension,attack,fall,flash,variant)
    if kind=="drone": drone(*args,phase=phase)
    elif kind=="hound": hound(*args)
    else: heavy(*args)
    return getattr(r,socket) if socket else r.render()


def effects():
    # Rows and durations can be reused by any behavior. Muzzle and bolt face right.
    clips={"bolt":(4,60),"muzzle":(4,30),"bite":(4,45),"slam":(6,55),"spark":(5,36),"pulse":(4,55)}
    sheet=Image.new("RGBA",(6*64,len(clips)*64))
    for row,(name,(count,_)) in enumerate(clips.items()):
        folder=OUT/"effects"/name; folder.mkdir(parents=True,exist_ok=True)
        for i in range(count):
            im=Image.new("RGBA",(64,64)); d=ImageDraw.Draw(im)
            if name=="bolt":
                d.polygon([(22-i,32),(31,29),(38,30),(41,32),(36,34),(30,34)],fill="#358d9b")
                d.line([(27,32),(38,32)],ICE,2); d.point((22-i,33),"#74cdbe")
            elif name=="muzzle":
                length=[7,15,9,4][i]
                d.polygon([(31,32),(34,27+i),(35,30),(32+length,32),(36,34),(34,37-i)],fill="#8ee5d1")
                d.line([(32,32),(30+length,32)],"#fffbcb",2)
            elif name in ("slam","pulse"):
                rad=(8+i*4) if name=="slam" else 8+i*5
                color="#f0ae69" if name=="slam" else "#abf5d9"
                if i==0:
                    d.ellipse((4,4,60,60),outline=color,width=1)
                for j in range(6):
                    d.arc((32-rad,32-rad,32+rad,32+rad),j*60+i*3,j*60+44+i*3,color,2)
                if name=="slam":
                    for j in range(8):
                        a=j*math.tau/8
                        d.line([(32+int(rad*math.cos(a)),32+int(rad*math.sin(a))),(32+int((rad+3)*math.cos(a)),32+int((rad+3)*math.sin(a)))],BONE[2],2)
            elif name=="bite":
                for s in (-1,1):
                    d.line([(26-i,s*(8-i)+32),(34+i,s*4+32),(38,32+s)],"#fb9c87",2)
            else:
                for j in range(7):
                    a=j*2.4; rad=2+i*2
                    d.line([(32+int(rad*math.cos(a)),32+int(rad*math.sin(a))),(32+int((rad+4-i//2)*math.cos(a)),32+int((rad+4-i//2)*math.sin(a)))],"#ffdf9c",1)
            im.save(folder/f"{i:02}.png"); sheet.paste(im,(i*64,row*64))
    sheet.save(OUT/"effects.png")
    return {k:{"row":r,"count":n,"frameMs":ms} for r,(k,(n,ms)) in enumerate(clips.items())}


def export():
    OUT.mkdir(parents=True,exist_ok=True)
    atlas={"directions":list(DIRS),"clips":{},"actors":{},"effects":effects()}
    offset=0
    for name,n in CLIPS.items():
        atlas["clips"][name]={"column":offset,"count":n}; offset+=n
    for kind,(w,h,ax,ay) in CELLS.items():
        dest=OUT/kind; dest.mkdir(exist_ok=True)
        sheets=[Image.new("RGBA",(w*offset,h*4)) for _ in range(3)]
        for clip,count in CLIPS.items():
            gallery=[]
            for i in range(count):
                page=Image.new("RGB",(w*4,h),"#23303c")
                for row,direction in enumerate(DIRS):
                    frames=make_frame(kind,clip,i,direction)
                    for sheet,frame in zip(sheets,frames):
                        sheet.paste(frame,((atlas["clips"][clip]["column"]+i)*w,row*h))
                    folder=dest/"frames"/direction/clip
                    folder.mkdir(parents=True,exist_ok=True); frames[2].save(folder/f"{i:02}.png")
                    page.paste(frames[2],(row*w,0),frames[2])
                gallery.append(page.resize((w*4*2,h*2),Image.Resampling.NEAREST))
            (dest/"gif").mkdir(exist_ok=True)
            timing=json.loads((ROOT/"game/enemies/catalog.json").read_text())["types"][kind]["timing"]
            duration=timing.get(clip,{"idle":960,"move":640,"turn":160}.get(clip,480))
            gallery[0].save(dest/"gif"/f"{clip}.gif",save_all=True,append_images=gallery[1:],duration=round(duration/count/10)*10,loop=0,disposal=2)
        for name,im in zip(("body","weapon","sheet"),sheets): im.save(dest/f"{name}.png")
        idle_top=min(make_frame(kind,"idle",0,d)[2].getbbox()[1] for d in DIRS)
        atlas["actors"][kind]={"cell":[w,h],"anchor":[ax,ay],"labelHeight":ay-idle_top+6}
    # A steerable gun uses the same mount and geometry as the composed frame masters.
    mounts={d:[make_frame("drone",clip,i,d,socket="mount") for clip,n in CLIPS.items() for i in range(n)] for d in DIRS}
    gun_sheet=Image.new("RGBA",(48*4,48*32))
    sockets=[]; axes=[]
    for row in range(32):
        angle=row*360/32; axes.append([round(math.sin(angle*DEG),5),round(.46*math.cos(angle*DEG),5)])
        positions=[]
        for col in range(4):
            gun=Rig((48,48,24,30),angle)
            drone_gun(gun,10,col/3,None)
            positions.append(gun.muzzle)
            gun_sheet.paste(gun.render()[2],(48*col,48*row))
        sockets.append(positions)
    gun_sheet.save(OUT/"drone/turret.png")
    atlas["actors"]["drone"]["turret"]={"cell":48,"anchor":[24,29],"mounts":mounts,"sockets":sockets,"axes":axes}
    (OUT/"atlas.json").write_text(json.dumps(atlas,indent=2)+"\n")
    boards()
    attack_reel(atlas)


def boards():
    fontpath="/System/Library/Fonts/STHeiti Medium.ttc"
    def font(n):
        try: return ImageFont.truetype(fontpath,n)
        except OSError: return ImageFont.load_default(size=n)
    def paste(im,part,x,y,scale):
        part=part.resize((part.width*scale,part.height*scale),Image.Resampling.NEAREST)
        im.paste(part,(x,y),part)
    for concepts in (True,False):
        img=Image.new("RGB",(1060,544),"#14232e"); d=ImageDraw.Draw(img)
        d.text((34,23),"基础敌人  /  轮廓选案" if concepts else "基础敌人  /  四向像素定稿",font=font(29),fill="#ebeee4")
        d.text((36,70),"每组左侧为备选草稿，右侧为采用方案" if concepts else "同一地面比例    正面  ·  背面  ·  左侧  ·  右侧",font=font(15),fill="#9db8bc")
        notes=["低伏脊线  /  红色双目","双涵道  /  悬挂式发射器","不对称肩线  /  工业桩锤"]
        for row,kind in enumerate(CELLS):
            y=105+row*140; d.line((35,y,1022,y),fill="#3a5059")
            d.text((36,y+35),NAMES[kind],font=font(24),fill="#f0e9db")
            d.text((36,y+74),notes[row],font=font(14),fill="#a5bcb9")
            views=[("right",1),("right",0)] if concepts else [(k,0) for k in DIRS]
            for j,(direction,v) in enumerate(views):
                part=make_frame(kind,"idle",0,direction,v)[2]
                w,h,ax,ay=CELLS[kind]; xx=(430+j*370 if concepts else 355+j*186)
                paste(img,part,xx-ax*2,y+111-ay*2,2)
        img.save(OUT/("概念选案.png" if concepts else "四向定稿.png"))


def attack_reel(atlas):
    defs=json.loads((ROOT/"game/enemies/catalog.json").read_text())["types"]
    try:
        font=ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc",18)
        small=ImageFont.truetype("/System/Library/Fonts/STHeiti Light.ttc",14)
    except OSError:
        font=small=ImageFont.load_default(size=16)
    gallery=[]
    for t in range(0,2900,50):
        im=Image.new("RGB",(756,271),"#192623");d=ImageDraw.Draw(im)
        d.text((20,13),"攻击节奏  /  三种基础敌人",font=font,fill="#e9eadd")
        for j,(kind,defn) in enumerate(defs.items()):
            x=j*250+3;y=206
            d.rectangle((x+6,47,x+244,260),fill="#24332f")
            d.line((x+15,y,x+235,y),fill="#4a594d")
            d.text((x+18,55),defn["name"],font=font,fill=defn["color"])
            d.text((x+157,59),defn["serial"],font=small,fill="#bdc8b9")
            t1=t-250;clip="idle";phase=0
            for key in ("windup","attack","recover"):
                dur=defn["timing"][key]
                if 0<=t1<dur:
                    clip=key;phase=t1/dur;break
                t1-=dur
            col=min(CLIPS[clip]-1,int(phase*CLIPS[clip]))
            face="front" if kind=="heavy" else "right" if kind=="hound" else "front"
            frame=Image.open(OUT/kind/"frames"/face/clip/f"{col:02}.png")
            w,h,ax,ay=CELLS[kind];frame=frame.resize((w*2,h*2),Image.Resampling.NEAREST)
            im.paste(frame,(x+123-ax*2,y-ay*2),frame)
            caption={"idle":"待机","windup":"前摇","attack":"攻击","recover":"收招"}[clip]
            d.text((x+18,226),caption,font=small,fill="#dce4d5")
            d.rectangle((x+74,234,x+220,237),fill="#526056")
            if clip!="idle":d.rectangle((x+74,234,x+74+int(146*phase),237),fill=defn["color"])
        gallery.append(im)
    gallery[0].save(OUT/"攻击节奏.gif",save_all=True,append_images=gallery[1:],duration=50,loop=0,disposal=2)


if __name__=="__main__":
    export()
