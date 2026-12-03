"""Build Lia's four directional action cels from the approved layered pixel drawings."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
import json, math, xml.etree.ElementTree as E
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[2]/'art/squad/lia'
SRC=ROOT/'source'
meta=json.loads((SRC/'idle.json').read_text())
D=meta['rows']; N=80; A=(40,60); inset=(24,14)
layers={k:Image.open(SRC/(k+'.png')).convert('RGBA') for k in meta['layer_order_back_to_front']}
def empty():return Image.new('RGBA',(N,N))
def cel(key,r,n=0):return layers[key].crop((n*32,r*48,(n+1)*32,(r+1)*48))
def place(dst,im,offset=(0,0)):dst.alpha_composite(im,(inset[0]+offset[0],inset[1]+offset[1]))
def rotate(img,angle,pivot):return img.rotate(angle,Image.Resampling.NEAREST,center=pivot)
def write_ora(path,imgs,merged):
    doc=E.Element('image',{'version':'0.0.3','w':str(merged.width),'h':str(merged.height),'name':path.stem});stack=E.SubElement(doc,'stack')
    def png(im):
        s=BytesIO();im.save(s,'PNG');return s.getvalue()
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        z.writestr('mimetype','image/openraster',compress_type=ZIP_STORED)
        for name,im in reversed(list(imgs.items())):
            file='data/'+name+'.png';z.writestr(file,png(im));E.SubElement(stack,'layer',{'name':name,'src':file,'x':'0','y':'0','opacity':'1','visibility':'visible','composite-op':'svg:src-over'})
        z.writestr('stack.xml',E.tostring(doc,encoding='UTF-8'));z.writestr('mergedimage.png',png(merged))
clips={
 'idle':meta['durations_ms'],'move':[90,90,90,90,90,90],'slash_a':[55,65,50,60,60,60],'slash_b':[55,65,50,60,60,60],
 'empowered_a':[55,65,50,60,60,60],'empowered_b':[55,65,50,60,60,60],'charge':[70,75,95,100],
 'blink':[25,30,40,45],'rise':[45,35,55,55,65,95,50],'beam_charge':[70,80,80,90],
 'beam':[120,160,120,160,120,160],'beam_end':[60,60,60],'hit':[45,55,60],
 'death':[90,100,110,150,200,250],'revive':[75,85,100,100,100,110]}
# Rotate the reference grip-to-tip vector onto the ground-plane direction for each view.
angles={'front':-176,'back':16,'left':79,'right':-79}
uppercut={'front':[-163,-172,-144,-95,-64,-40,-30],'back':[124,140,110,72,37,12,4],
          'left':[128,140,108,80,52,23,9],'right':[-128,-139,-110,-79,-48,-17,-5]}
def frames(clip,r,i):
    d=D[r];side=(-1 if d in ('left','front') else 1); f=(len(clips[clip])-1);t=i/max(1,f)
    base=empty(); blade=empty(); hands=empty()
    if clip=='idle':
        sort=meta['layer_order_back_to_front']; group='sword_far' if d=='back' else 'sword_near'
        for k in sort:
            if k==group:place(blade,cel(k,r,i))
            elif k=='grip' and d!='back':place(hands,cel(k,r,i))
            else:place(base,cel(k,r,i))
        return base,blade,hands
    dx=dy=angle=extra=0;phase=[0,1,2,3,4,5][i%6];fall=0
    attack=clip.startswith(('slash','empowered'))
    if attack:
        alternate=clip.endswith('_b'); sweep=[-59,-83,-18,48,70,8][i]
        angle=angles[d]+sweep*(1 if alternate else -1);dx=side*[0,-1,1,3,2,0][i];dy=[1,2,0,-1,0,1][i]
    elif clip=='rise':
        angle=uppercut[d][i]; dy=[2,3,1,-2,-3,-1,0][i];dx=side*[0,0,1,2,2,1,0][i]
    elif clip in ('beam_charge','beam','beam_end'):
        angle=angles[d]*({'beam_charge':(.3+.7*t),'beam':1,'beam_end':1-.8*t}[clip]);dx=side*(2 if clip=='beam' else 1);dy=int(i%3==0)
    elif clip=='move':dy=[0,-1,-1,0,-1,-1][i];angle=side*[0,3,2,0,-3,-2][i]
    elif clip=='charge':angle=side*[0,9,14,3][i];dy=[0,-1,-1,0][i]
    elif clip=='blink':dx=side*[0,-1,2,1][i];dy=[1,2,0,-1][i];angle=side*[0,19,44,10][i]
    elif clip=='hit':dx=-side*[2,2,0][i];dy=[1,2,0][i];angle=side*18*(1-t)
    elif clip=='death':fall=side*[0,12,35,58,78,84][i];dy=int(2*t);angle=side*48*t
    elif clip=='revive':dy=round(3*(1-t));angle=side*22*(1-t)
    attachment=meta['directions'][d][0]['hand_right']
    grip=(inset[0]+attachment[0]+dx,inset[1]+attachment[1]+dy)
    for k in meta['layer_order_back_to_front']:
        if k.startswith('sword') or k in ('forearms','grip','grip_far'):continue
        tile=cel(k,r,phase if clip=='move' else 0)
        if k=='body':
            top=tile.crop((0,0,32,36));place(base,top,(dx,dy))
            for left,right,foot in [(0,16,0),(16,32,3)]:
                lift=[0,-1,-2,0,1,0][(i+foot)%6] if clip=='move' else 0
                advance=(1 if d=='right' else -1)*[0,2,1,0,-1,-2][(i+foot)%6] if clip=='move' and r>=2 else 0
                place(base,tile.crop((left,36,right,48)),(left+advance,36+lift))
        else:
            lag=(int(clip=='move' and i in (2,3)) if k.startswith('cape') else 0)
            place(base,tile,(dx+(side*lag),dy+lag))
    sword='sword_far' if d=='back' else 'sword_near';metal=cel(sword,r)
    if clip.startswith('empowered') or clip in ('charge','beam_charge','beam','rise'):
        # Light travels through the existing gold inlay. Transparent blade windows keep their exact alpha.
        highlight=(i*5)%29
        for y in range(3,32):
            for x in range(32):
                cr,cg,cb,alpha=metal.getpixel((x,y))
                if alpha and cr>190 and cr>cg+16 and cg>cb+20:
                    metal.putpixel((x,y),(255,251,215,alpha) if abs((31-y)-highlight)<5 else (255,219,146,alpha))
    place(blade,metal,(dx,dy));blade=rotate(blade,angle,grip)
    if clip=='move' or clip in ('charge','hit','death','revive','blink'):
        for k in ('forearms','grip_far','grip'):place(hands,cel(k,r),(dx,dy))
    else:
        # Two hand contacts follow the red grip when the blade changes inclination.
        ax,ay=meta['directions'][d][0]['hand_left'];offx=ax-attachment[0];offy=ay-attachment[1]
        rad=math.radians(angle);support=(round(grip[0]+offx*math.cos(rad)+offy*math.sin(rad)),round(grip[1]-offx*math.sin(rad)+offy*math.cos(rad)))
        pen=ImageDraw.Draw(hands);shoulder=(inset[0]+(18 if side<0 else 13)+dx,inset[1]+25+dy)
        elbow=(int((shoulder[0]+grip[0])/2)+2,inset[1]+31+dy)
        pen.line([shoulder,elbow,support],fill='#352d39',width=4);pen.line([elbow,support],fill='#72555b',width=2)
        for x,y in (grip,support):
            pen.rectangle((x-1,y-1,x+1,y+1),fill='#AE7065');pen.line((x-1,y-1,x,y-1),fill='#ffe0cb')
    if clip=='death':
        # The falling shoulder shifts inward by two pixels so the long blade stays inside the cell.
        shift=round(2*t)*side
        base,blade,hands=[v.rotate(fall,Image.Resampling.NEAREST,center=A,translate=(shift,0)) for v in (base,blade,hands)]
    if clip=='revive':
        for im in (base,blade,hands):
            for y in range(N):
                if (y%5)>math.ceil(t*5)+1:ImageDraw.Draw(im).line((0,y,N,y),fill=(0,0,0,0))
    return base,blade,hands
def icons():
    folder=ROOT/'icons';folder.mkdir(exist_ok=True)
    gold='#f0b557';ivory='#fff3c8';steel='#9cadba'
    for k in ('slash','rise','beam','charge'):
        img=Image.new('RGBA',(20,20));d=ImageDraw.Draw(img)
        if k=='slash':
            d.polygon([(2,15),(5,10),(13,4),(18,2),(14,7),(6,13)],fill=gold)
            d.line([(4,13),(9,9),(16,4)],fill=ivory,width=2)
            d.line([(4,17),(10,14),(16,8)],fill=steel)
        elif k=='rise':
            d.polygon([(3,18),(6,12),(9,9),(11,2),(16,1),(13,10),(9,15)],fill=gold)
            d.line([(6,16),(11,10),(14,3)],fill=ivory,width=2)
            d.line([(3,11),(3,6),(6,8)],fill=steel)
        elif k=='beam':
            d.polygon([(1,15),(5,11),(18,2),(19,3),(13,10),(4,17)],fill=gold)
            d.line([(3,15),(17,4)],fill=ivory,width=2)
            d.line([(9,17),(17,11)],fill=steel)
        else:
            d.polygon([(10,1),(12,7),(18,10),(13,12),(10,19),(8,13),(2,10),(8,8)],fill=gold)
            d.line([(10,6),(10,14)],fill=ivory);d.line([(6,10),(14,10)],fill=ivory)
        img.save(folder/(k+'.png'))
def build():
    icons()
    chart={'directions':D,'cell':[N,N],'anchor':list(A),'bodySourceCell':[32,48],'bodySourceAnchor':[16,46],'clips':{},'layers':['back_weapon','back_hands','body','weapon','hands']}
    chart['audio']={cue:'art/squad/lia/audio/'+cue+'.wav' for cue in json.loads((SRC/'sfx.json').read_text())}
    cols=sum(map(len,clips.values()));sheets={k:Image.new('RGBA',(cols*N,4*N)) for k in chart['layers']};col=0
    for name,times in clips.items():
        chart['clips'][name]={'column':col,'frames':len(times),'durations_ms':times,'loop':name in ('idle','move','beam')}
        for r in range(4):
            for i in range(len(times)):
                body,w,h=frames(name,r,i);pos=((col+i)*N,r*N)
                sheets['body'].paste(body,pos);sheets['back_weapon' if r==1 else 'weapon'].paste(w,pos);sheets['back_hands' if r==1 else 'hands'].paste(h,pos)
        col+=len(times)
    final=Image.new('RGBA',(cols*N,4*N))
    for k,im in sheets.items():im.save(ROOT/(k+'.png'));final.alpha_composite(im)
    final.save(ROOT/'actions.png');write_ora(SRC/'combat.ora',sheets,final)
    (ROOT/'actions.json').write_text(json.dumps(chart,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':build()
