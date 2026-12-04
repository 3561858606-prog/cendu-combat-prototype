"""Original pixel cels for Novi. Coordinates are grid pixels; the ORA retains each production layer."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
import json, math, xml.etree.ElementTree as ET
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2] / 'art/squad/novi'
SIZE = 64
DIRECTIONS = ['front', 'back', 'left', 'right']
LAYERS = ['drive', 'distant_arm', 'body', 'coat', 'near_arm', 'hair', 'glasses', 'weapon', 'scan']
CLIPS = {
    'idle': [260, 200, 170, 260, 170, 240], 'move': [95]*6,
    'attack': [55, 50, 45, 55, 75, 90], 'cast': [60, 75, 70, 65, 70, 75],
    'hit': [55, 65, 65], 'death': [85, 90, 110, 130, 170, 250],
    'revive': [75, 80, 85, 95, 110, 125],
}
dark='#252a40'; ink='#35374c'; shadow='#53566b'; silver='#9198aa'; mid='#bac2cf'
light='#dce2e5'; white='#faf6e9'; gold='#de942b'; lamp='#ffe477'; yellow='#f5bc45'
blue='#408ba1'; cyan='#82e5df'; mint='#d3fff0'
blush='#ce948d'; skin='#e6b39f'; peach='#f7d0b0'; navy='#354258'; steel='#63748a'

def blank(n=64):return Image.new('RGBA',(n,n))
def pen(im):return ImageDraw.Draw(im)
def shape(d,points,color,outline=dark):d.polygon(points,fill=color,outline=outline)
def ln(d,points,color,w=1):d.line(points,fill=color,width=w)
def disk(d,box,c,edge=None):d.ellipse(box,fill=c,outline=edge)
def reflected(im):return im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
def shift(im,x,y):
    out=blank();out.alpha_composite(im,(x,y));return out

def head(view,phase):
    im=blank(32); d=pen(im);front=view=='front';side=view in ('left','right');back=view=='back'
    # A short asymmetric bob, with stepped curls reading against the jacket collar.
    shape(d,[(6,7),(9,4),(14,3),(15,1),(17,3),(20,2),(20,4),(24,5),(27,9),(27,13),(28,16),(26,18),(27,20),(24,20),(25,22),(21,22),(19,20),(12,21),(9,23),(6,21),(4,19),(6,18),(4,16),(5,12)],mid)
    shape(d,[(6,9),(9,6),(12,5),(17,4),(22,5),(25,8),(25,13),(22,17),(20,17),(18,16),(11,17),(7,16)],light,light)
    ln(d,[(7,10),(10,7),(14,6)],white,2);ln(d,[(18,5),(21,6),(24,8)],white)
    ln(d,[(7,16),(5,18),(7,19),(9,18)],silver);ln(d,[(24,16),(26,17),(25,19),(23,19)],silver)
    if back:
        ln(d,[(10,8),(9,12),(10,16),(9,19)],mid);ln(d,[(16,6),(19,10),(19,15),(21,18),(22,18)],mid)
        ln(d,[(11,20),(14,17),(15,20),(18,18),(20,20)],silver)
    else:
        shape(d,[(8,11),(12,9),(21,10),(23,12),(22,17),(19,20),(15,21),(11,19),(8,16)],skin,blush)
        shape(d,[(9,12),(14,10),(22,11),(22,15),(20,18),(16,20),(12,18),(10,16)],peach,peach)
        eyes=[(10,14),(18,14)] if front else [(9,14)]
        if phase!='blink':
            for x,y in eyes:
                ln(d,[(x,y),(x+2,y-1)],ink);ln(d,[(x+1,y),(x+1,y+2)],blue);d.point((x+1,y),mint)
        else:
            for x,y in eyes:ln(d,[(x,y+1),(x+2,y)],ink)
        if front:
            d.point((15,18),blush);ln(d,[(15,19),(17,19)],'#b47770')
        else:d.point((8,16),peach);ln(d,[(10,18),(12,18)],blush)
        shape(d,[(7,10),(11,6),(19,6),(23,9),(23,12),(21,12),(19,10),(19,12),(16,11),(14,8),(13,12),(10,13),(11,10),(8,13)],light,light)
        ln(d,[(11,8),(14,6),(18,6)],white);ln(d,[(19,8),(22,10),(23,13)],mid)
        for x,y in [(6,14),(23,14)]:
            if side and x==6:continue
            shape(d,[(x,y-3),(x+2,y-2),(x+3,y+3),(x+1,y+6),(x-1,y+5),(x+1,y+2)],mid,silver)
            ln(d,[(x,y-2),(x+1,y),(x+1,y+2)],light)
    # Sculpt the fringe and curled temple locks with broad, low-contrast value groups.
    ln(d,[(8,10),(10,7),(14,5),(16,5)],mid)
    ln(d,[(10,9),(13,7),(16,6)],white)
    ln(d,[(18,6),(21,8),(22,10)],mid)
    if not back:
        if side:
            shape(d,[(18,8),(23,9),(25,13),(25,17),(23,19),(20,20),(18,18),(20,17),(18,16),(17,13),(15,12)],mid,silver)
            shape(d,[(18,9),(21,10),(23,13),(23,16),(21,17),(20,15),(19,12)],light,light)
            ln(d,[(20,19),(23,19),(24,17)],white)
            disk(d,(22,12,26,16),steel,ink);d.point((24,14),cyan)
        else:
            ln(d,[(15,8),(16,10),(18,12)],mid)
            ln(d,[(23,16),(23,18),(21,20)],light)
            ln(d,[(6,18),(7,20),(9,20)],white)
    else:
        ln(d,[(7,15),(8,17),(11,18),(13,16)],light)
        ln(d,[(15,18),(18,16),(20,17),(22,17)],light)
    # A single brass conductor pin breaks symmetry, including left/right views.
    px=22 if not back else 8
    ln(d,[(px,8),(px+2,6)],gold,2);d.point((px+2,6),lamp)
    return reflected(im) if view=='right' else im

def glasses(view,phase):
    im=blank(32);d=pen(im)
    if view!='back':
        xs=[8,17] if view=='front' else [7]
        for x in xs:
            ln(d,[(x+1,13),(x+4,13),(x+5,14),(x+5,16),(x+4,17),(x+1,17),(x,16),(x,14),(x+1,13)],ink)
            d.point((x+1,14),mint)
        if view=='front':ln(d,[(14,14),(16,14)],shadow)
        else:ln(d,[(13,14),(20,13)],ink)
        if phase!='blink':
            for x in xs:d.point((x+2,15),blue);d.point((x+2,14),cyan)
        if phase=='scan':ln(d,[(xs[0]+1,15),(xs[0]+4,14)],cyan)
    else:
        ln(d,[(6,14),(7,14)],ink);ln(d,[(24,14),(26,13)],ink)
    return reflected(im) if view=='right' else im

def body(view):
    im=blank();d=pen(im);side=view in ('left','right');back=view=='back'
    # Feet are bare against the dark magnetic deck.
    for x,o in ([(28,0),(33,1)] if not side else [(29,1),(33,0)]):
        shape(d,[(x-2,36),(x+1,36),(x+2,41),(x+1,46),(x+2,47),(x+1,48),(x-2,48),(x-3,47),(x-1,45),(x-2,42)],skin,blush)
        ln(d,[(x,40),(x+1,41),(x,45)],peach)
        ln(d,[(x-2,47),(x,47)],peach)
    shape(d,[(28,26),(31,24),(35,25),(38,28),(36,33),(38,37),(35,39),(31,38),(28,39),(25,37),(27,32)],navy,ink)
    shape(d,[(29,26),(33,25),(35,27),(34,30),(31,32),(28,29)],light,shadow)
    if not back:
        ln(d,[(31,27),(31,30)],dark);d.point((31,29),yellow)
        ln(d,[(27,34),(33,35),(36,34)],gold);d.point((31,35),lamp)
        ln(d,[(30,36),(29,38)],steel)
    return reflected(im) if view=='right' else im

def coat(view,i,moving):
    im=blank();d=pen(im);k=int(moving and i in (1,2,5))
    if view=='back':
        shape(d,[(25,25),(29,24),(35,24),(38,27),(38,33),(41+k,39),(36,41),(32,38),(28,41),(22-k,39),(25,33)],mid,ink)
        shape(d,[(26,26),(30,25),(34,26),(36,29),(36,33),(39,38),(35,39),(32,36),(29,38),(24,38),(27,32)],light,light)
        ln(d,[(25,37),(29,38),(32,35),(37,38)],gold,2)
        ln(d,[(29,29),(32,31),(35,29)],steel);d.point((32,31),cyan)
    else:
        for x,s in [(27,-1),(35,1)]:
            if view in ('left','right') and s==-1:continue
            shape(d,[(x,25),(x+s*3,26),(x+s*3,31),(x+s*(4+k),37),(x+s*(5+k),39),(x+s,40),(x-1*s,37),(x,31)],mid,ink)
            ln(d,[(x+s,27),(x+s*2,29),(x+s,34),(x+s*2,36)],white)
            ln(d,[(x+s,37),(x+s*3,37)],yellow,2)
        if view in ('left','right'):
            ln(d,[(33,28),(36,30),(37,34)],silver,2)
    return reflected(im) if view=='right' else im

def arm(view,i,clip,far):
    im=blank();d=pen(im);s=-1 if far else 1;side=view in ('left','right')
    if side:s=1 if far else -1
    x=31+s*6;y=27
    pose=clip in ('attack','cast') and not far
    k=([1,3,5,5,3,1][i] if pose else 0)
    elbow=(x+s*(2+k//2),y+4-k//2)
    wrist=(elbow[0]+s*(1+k//2),elbow[1]+3-k)
    ln(d,[(x,y),elbow,wrist],ink,5);ln(d,[(x,y),elbow,wrist],mid if far else light,3)
    ln(d,[(x,y),(x+s,y+2)],gold,2);ln(d,[(wrist[0]-1,wrist[1]-1),(wrist[0]+1,wrist[1]-1)],yellow)
    ln(d,[wrist,(wrist[0]+s,wrist[1]+2)],blush,2);d.point((wrist[0]+s,wrist[1]+1),peach)
    return reflected(im) if view=='right' else im

def board(view,i,moving):
    im=blank();d=pen(im);side=view in ('left','right');b=49
    if not side:
        shape(d,[(18,b),(22,b-3),(40,b-3),(45,b),(43,b+3),(36,b+5),(27,b+5),(20,b+3)],steel)
        shape(d,[(20,b),(25,b-2),(38,b-2),(43,b),(39,b+2),(24,b+2)],light,ink)
        ln(d,[(21,b+1),(24,b+2),(26,b+2)],yellow);ln(d,[(38,b+2),(42,b+1)],yellow)
        ln(d,[(27,b+4),(36,b+4)],cyan)
        for x in (23,39):ln(d,[(x,b+4),(x,b+5+i%2)],blue)
    else:
        shape(d,[(16,50),(21,46),(27,47),(39,47),(45,45),(43,50),(37,53),(22,53)],steel)
        ln(d,[(18,50),(22,48),(37,49),(43,47)],light);ln(d,[(35,51),(41,49)],yellow,2)
        ln(d,[(21,52),(32,52)],cyan);ln(d,[(40,52),(42+i%2,53)],blue)
    if moving:
        for x in [23,37]:ln(d,[(x,b+6),(x+1,b+7+i%3)],cyan)
    return reflected(im) if view=='right' else im

def pod(d,x,y,n,extended=0):
    shape(d,[(x-5,y-1),(x-3,y-4),(x+1,y-4),(x+4,y-2),(x+5,y+1),(x+2,y+4),(x-2,y+4),(x-5,y+2)],steel,ink)
    shape(d,[(x-4,y),(x-2,y-3),(x,y-3),(x+1,y-1),(x,y+1),(x-3,y+2)],white,silver)
    ln(d,[(x+1,y-3),(x+3,y-2),(x+4,y)],yellow,2)
    disk(d,(x,y,x+3,y+3),blue,navy);d.point((x+1,y+1),mint)
    if extended:
        ln(d,[(x+2,y+1),(x+5+extended,y+1)],ink,3);ln(d,[(x+3,y),(x+4+extended,y)],light)
        ln(d,[(x+5+extended,y),(x+5+extended,y+1)],cyan)

def anim(view,clip,i):
    out={k:blank() for k in LAYERS};side=-1 if view=='left' else 1
    bob=[0,0,-1,-1,0,1][i%6];dx=dy=0
    if clip=='move':dx=side*[0,1,1,0,-1,-1][i];dy=bob
    if clip=='attack':dx=side*[0,-1,-1,1,1,0][i]
    if clip=='hit':dx=-side*[2,2,0][i];dy=[0,2,1][i]
    if clip=='cast':dy=[0,1,0,-1,-2,-1][i]
    out['drive']=board(view,i,clip=='move');out['body']=body(view);out['coat']=coat(view,i,clip=='move')
    out['distant_arm']=arm(view,i,clip,True);out['near_arm']=arm(view,i,clip,False)
    out['hair'].alpha_composite(head(view,'blink' if clip=='idle' and i==5 else ''),(16,6))
    out['glasses'].alpha_composite(glasses(view,'scan' if clip in ('cast','attack') else 'blink' if clip=='idle' and i==5 else ''),(16,6))
    for layer in ['body','coat','near_arm','distant_arm','hair','glasses']:out[layer]=shift(out[layer],dx,dy+bob)
    # Orbiting modules converge and extend into a barrel during the shot.
    w=pen(out['weapon']);nearx=49 if side>0 else 14
    px=nearx+side*[0,1,1,0,-1,-1][i%6];py=29+bob
    if clip in ('death','revive'):py+=([0,2,5,9,14,17] if clip=='death' else [17,14,9,5,2,0])[i]
    tmp=blank();pod(pen(tmp),16,14,i,[0,1,3,4,1,0][i] if clip=='attack' else 0)
    tile=tmp.crop((9,8,29,21));tile=reflected(tile) if side<0 else tile
    out['weapon'].alpha_composite(tile,(px-(13 if side<0 else 7),py-6))
    if clip=='cast' or clip=='attack' and i in (1,2,3):
        d=pen(out['scan']);cx=px;cy=py-4-i%3;v=3+i%3
        ln(d,[(cx-v,cy),(cx,cy-v//2),(cx+v,cy),(cx,cy+v//2),(cx-v,cy)],cyan)
        d.point((cx-v-2,cy-2),mint)
    if clip in ('death','revive'):
        f=(i if clip=='death' else 5-i)/5
        angle=round(68*f)*(-1 if side>0 else 1)
        for k in ['body','coat','near_arm','distant_arm','hair','glasses']:
            # Collapse around the hips; deck shuts down beneath the knees.
            out[k]=out[k].rotate(angle,Image.Resampling.NEAREST,center=(31,34),translate=(int(-side*10*f),round(10*f)))
        out['drive']=shift(out['drive'],0,round(f*3))
        if clip=='revive' and i<4:
            d=pen(out['scan']);ln(d,[(17,49-i*7),(43,49-i*7)],cyan);d.point((46,49-i*7),mint)
    return out

def machines():
    sheet=Image.new('RGBA',(32*6,32*2))
    for row in range(2):
        for i in range(6):
            im=blank(32);d=pen(im);y=i%3//2
            shape(d,[(5,23),(11,20),(21,20),(26,23),(22,26),(10,26)],steel,ink)
            ln(d,[(9,23),(13,24),(20,24),(23,23)],cyan)
            if row==0:
                for x in (9,21):ln(d,[(x,22),(x+1 if x<15 else x-1,17)],gold,2)
                pod(d,15,16-y,i,2);ln(d,[(11,11-y),(13,9-y),(18,9-y)],light)
                d.point((15,8-y),cyan)
            else:
                for x,h in [(9,6),(15,11),(21,6)]:
                    shape(d,[(x-2,21),(x-2,19-h),(x,17-h),(x+2,19-h),(x+2,21)],silver,ink)
                    ln(d,[(x,17-h),(x,15-h+y)],cyan)
                ln(d,[(8,13-y),(15,8-y),(22,13-y)],blue)
            sheet.alpha_composite(im,(i*32,row*32))
    sheet.save(ROOT/'devices.png')
    for name,pos in [('turret',(0,0)),('field',(0,32))]:
        x,y=pos;sheet.crop((x+5,y+5,x+25,y+25)).save(ROOT/'icons'/(name+'.png'))
    for name in ['bolt','boost','recall']:
        im=blank(20);d=pen(im)
        if name=='bolt':pod(d,8,10,0,2)
        if name=='boost':
            for x in [4,10]:ln(d,[(x,15),(x+5,10),(x,5)],yellow,3)
            d.point((15,6),mint)
        if name=='recall':
            ln(d,[(15,5),(9,5),(5,9),(5,13),(9,16),(15,15)],cyan,2)
            shape(d,[(14,2),(19,5),(14,8)],yellow,gold)
        im.save(ROOT/'icons'/(name+'.png'))

def build():
    (ROOT/'source').mkdir(parents=True,exist_ok=True);(ROOT/'icons').mkdir(exist_ok=True)
    cols=sum(map(len,CLIPS.values()));sheets={k:Image.new('RGBA',(cols*SIZE,4*SIZE)) for k in LAYERS}
    chart={'cell':[64,64],'anchor':[32,54],'directions':DIRECTIONS,'layers':LAYERS,'clips':{}};column=0
    for clip,times in CLIPS.items():
        chart['clips'][clip]={'column':column,'frames':len(times),'durations_ms':times,'loop':clip in ('idle','move')}
        for r,view in enumerate(DIRECTIONS):
            for i in range(len(times)):
                for k,v in anim(view,clip,i).items():sheets[k].alpha_composite(v,((column+i)*64,r*64))
        column+=len(times)
    final=Image.new('RGBA',(cols*64,256))
    for k,im in sheets.items():
        if k=='weapon':final.save(ROOT/'pilot.png')
        final.alpha_composite(im)
    final.save(ROOT/'actions.png');(ROOT/'actions.json').write_text(json.dumps(chart,indent=2)+'\n')
    doc=ET.Element('image',{'version':'0.0.3','w':str(final.width),'h':'256','name':'Novi'});stack=ET.SubElement(doc,'stack')
    with ZipFile(ROOT/'source/novi.ora','w',ZIP_DEFLATED) as z:
        z.writestr('mimetype','image/openraster',compress_type=ZIP_STORED)
        for k,v in reversed(sheets.items()):
            buf=BytesIO();v.save(buf,'PNG');path='data/'+k+'.png';z.writestr(path,buf.getvalue())
            ET.SubElement(stack,'layer',{'name':k,'src':path,'x':'0','y':'0','visibility':'visible','opacity':'1','composite-op':'svg:src-over'})
            if k in ('drive','glasses','weapon'):v.save(ROOT/(k+'.png'))
        z.writestr('stack.xml',ET.tostring(doc,encoding='utf-8'));z.write(ROOT/'actions.png','mergedimage.png')
    machines()

if __name__=='__main__':build()
