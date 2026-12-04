"""Normalize licensed originals and draw the spatially matched holy sword effects."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from PIL import Image,ImageDraw
import math,json
if __package__:
    from .novi_effects import bake as bake_quantum
else:
    from novi_effects import bake as bake_quantum
ROOT=Path(__file__).resolve().parents[2]/'art/vfx';OUT=ROOT/'sheets'
CURATED=[
 ('sweep','斩击','大剑横扫','melee/greatsword-sweep'),('upper','斩击','升龙光轨','melee/uppercut'),
 ('spark','命中','金属火花','impacts/hit-spark'),('wave','命中','环形冲击','impacts/shockwave-ring'),
 ('ray','光束','天降圣光','holy/divine-beam'),('rune','魔法阵','刻印法阵','arcane/magic-circle'),
 ('lance','弹道','金色光矛','projectiles/holy-lance-flight'),('shield','护盾','圣盾','holy/shield-bubble'),
 ('aura','光环','圣光积蓄','holy/holy-cast'),('regen','光环','圣光复苏','holy/resurrect'),
 ('blink','瞬移','闪现入场','arcane/teleport-in'),('trail','残影','位移残光','arcane/blink-dash'),
 ('frost','元素','冰晶碎裂','ice/ice-shatter'),('bolt','元素','电弧放电','lightning/arc-discharge'),
 ('blast','爆炸','圣光新星','explosions/holy-explosion'),('rift','空间效果','重力涡流','arcane/gravity-well'),
 ('portal','空间效果','传送门','arcane/portal-summon'),('mark','魔法阵','目标锁定','telegraphs/lock-on-reticle')]
def save(catalog,k,cat,name,frames,anchor,times,source,recipe,loop=False):
    w,h=frames[0].size;c=min(8,len(frames));sheet=Image.new('RGBA',(c*w,math.ceil(len(frames)/c)*h))
    for i,fr in enumerate(frames):sheet.paste(fr,((i%c)*w,(i//c)*h))
    sheet.save(OUT/(k+'.png'));catalog[k]={'name':name,'category':cat,'sheet':'sheets/'+k+'.png','cell':[w,h],'columns':c,'anchor':list(anchor),'durations_ms':times,'loop':loop,'source':source,'recipe':recipe}
def normalize(z,cat):
    for k,fam,name,path in CURATED:
        prefix='effects/'+path+'/strict/grid/'
        meta=json.loads(z.read(prefix+'manifest.json'));atlas=Image.open(BytesIO(z.read(prefix+'sprite-sheet.png'))).convert('RGBA')
        tw,th=meta['source_size'];scale=min(1,96/max(tw,th));size=(max(1,round(tw*scale)),max(1,round(th*scale)))
        frames=[];times=[]
        for data in meta['frames']:
            s=data['sheet'];x,y=s['x'],s['y'];frames.append(atlas.crop((x,y,x+s['width'],y+s['height'])).resize(size,Image.Resampling.NEAREST))
            dt=data['duration'];times.append(round(dt['numerator_ms']/dt['denominator']))
        save(cat,k,fam,name,frames,[round(a*scale) for a in meta['pivot']],times,'pvfx-foundry',prefix+'manifest.json',meta['loop_mode'] not in ('none','once'))
def authored(cat):
    colors=['#ca7b43','#ffbc64','#fff0a1','#fffcdf']
    for k,name,group in [('arc','圣剑弧线','斩击'),('arcPlus','积蓄挥斩','斩击'),('beam','圣光解放','光束'),('pillar','上挑光柱','光束'),('echo','瞬身残像','残影')]:
        frames=[];beam=k=='beam';vertical=k=='pillar';sz=(160,28) if beam else (38,65) if vertical else (80,80)
        origin=(0,14) if beam else (19,60) if vertical else (40,40)
        for i in range(8):
            t=i/7;im=Image.new('RGBA',sz);d=ImageDraw.Draw(im)
            if beam:
                for x in range(160):
                    edge=(1-math.exp(-x/5))*min(1,(160-x)/11)
                    width=max(0,round(edge*(8+2*math.sin(x*.12+i*1.6))))
                    d.line((x,14-width,x,14+width),fill=(253,151,65,90));d.line((x,14-round(width*.7),x,14+round(width*.7)),fill=colors[1])
                    y=14+round(2*math.sin(x*.11-i));d.line((x,y-2,x,y+2),fill=colors[3])
                    if (x-i*12)%41<14:d.point((x,14-width),fill=colors[2])
            elif vertical:
                y=56-round(t*51);d.polygon([(17,59),(11,40),(17,y),(22,max(1,y-9)),(21,35),(26,49)],fill=colors[1]);d.line([(19,56),(17,33),(21,max(1,y-5))],fill=colors[3],width=3)
                for n in range(6):
                    x=round(18+math.sin(n*4+i*.3)*(5+n));yy=round(57-((n*11+i*6)%53));d.line((x,yy,x,yy+2),fill=colors[n%4])
            elif k=='echo':
                for n in range(10):
                    x=round(40+(n-5)*2-14*t);y=round(39+math.sin(n*2)*8)
                    d.line((x,y,x+max(1,round(14*(1-t))),y),fill=(255,214,131,round(190*(1-t))))
            else:
                radius=33 if k=='arcPlus' else 29;tip=-1.05+2.1*min(1,(i+1)/5);tail=max(-1.12,tip-(1.1 if i<5 else 1.1*(8-i)/3))
                for n in range(30):
                    u=n/29;ang=tail+(tip-tail)*u;r=radius-4+4*u
                    x=round(40+r*math.cos(ang));y=round(40+r*math.sin(ang))
                    d.line((x-1,y,x+1+int(k=='arcPlus')*2,y),fill=colors[min(3,int(u*3)+1)],width=2)
                    if k=='arcPlus' and n%4==0:d.point((x+4,y),fill=colors[1])
            frames.append(im)
        save(cat,k,group,name,frames,origin,[35]*8 if not beam else [50]*8,'original','tools/squad/effects.py',beam)

def additional(cat):
    with ZipFile(ROOT/'originals/warped.zip') as z:
        folder='Warped shooting fx files/Pixelart/spark/'
        frames=[Image.open(BytesIO(z.read(folder+'frames/spark-preview'+str(i)+'.png'))).convert('RGBA') for i in range(1,6)]
        w,h=frames[0].size
        save(cat,'electricHit','命中','电火花',frames,(w//2,h//2),[65]*5,'warped',folder+'spark.aseprite')
    with ZipFile(ROOT/'originals/teleporter-blender.zip') as z:
        frames=[]
        for n in range(31,71,4):
            image=Image.open(BytesIO(z.read('teleporter_effect/'+str(n).zfill(4)+'.png'))).convert('RGBA')
            frames.append(image.resize((48,64),Image.Resampling.BOX))
        save(cat,'volPortal','空间效果','立体传送环',frames,(24,60),[100]*len(frames),'rubberduck','teleporter-effect.blend',True)
    with ZipFile(ROOT/'originals/kenney.zip') as z:
        src='PNG (Transparent)/star_01.png'
        shape=Image.open(BytesIO(z.read(src))).convert('RGBA')
        frames=[]
        for size in (6,12,20,24,20,14,8,4):
            fr=Image.new('RGBA',(32,32));alpha=shape.getchannel('A').resize((size,size),Image.Resampling.LANCZOS)
            glow=Image.new('RGBA',(size,size),'#ffe6a3');glow.putalpha(alpha);fr.paste(glow,((32-size)//2,(32-size)//2));frames.append(fr)
        save(cat,'glint','光环','剑刃星芒',frames,(16,16),[45]*8,'kenney',src)
    sheet=Image.open(ROOT/'source/effekseer/recording.png').convert('RGBA')
    frames=[]
    for i in range(12):
        x=i%4*840;y=i//4*840
        fr=sheet.crop((x+268,y+348,x+572,y+532)).resize((76,46),Image.Resampling.BOX)
        alpha=fr.getchannel('A');gold=Image.new('RGBA',fr.size,'#ffe09a');gold.putalpha(alpha);frames.append(gold)
    save(cat,'effHalo','魔法阵','圣光刻环',frames,(38,18),[67,66,67]*4,'effekseer-official','source/effekseer/LiaHalo.efkefc')

def main():
    OUT.mkdir(exist_ok=True);catalog={}
    with ZipFile(ROOT/'originals/pvfx-foundry-cc0.zip') as z:normalize(z,catalog)
    with ZipFile(ROOT/'originals/codemanu.zip') as z:
        im=Image.open(BytesIO(z.read('5_magickahit_spritesheet.png'))).convert('RGBA')
        frames=[im.crop((x,y,x+100,y+100)).resize((50,50),Image.Resampling.NEAREST) for y in range(0,im.height,100) for x in range(0,im.width,100)]
        frames=[f for f in frames if f.getbbox()]
        save(catalog,'magicHit','命中','碎光命中',frames,(25,25),[50]*len(frames),'codemanu','5_magickahit_spritesheet.png')
    authored(catalog);additional(catalog);bake_quantum(catalog,ROOT)
    (ROOT/'catalog.json').write_text(json.dumps({'version':1,'origin':'top-left','sampling':'nearest','effects':catalog},ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
