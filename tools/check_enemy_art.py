"""Reconcile every sheet, layer pair, independent frame and GIF with the runtime atlas."""
import hashlib
import warnings
warnings.filterwarnings("ignore", category=DeprecationWarning, message="Image.Image.getdata.*")
import json
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
art = root / 'art/enemies'
atlas = json.loads((art / 'atlas.json').read_text())
report = {}
for kind, meta in atlas['actors'].items():
    folder = art / kind
    w, h = meta['cell']
    body, weapon, sheet = [Image.open(folder / (n+'.png')).convert('RGBA') for n in ('body','weapon','sheet')]
    assert Image.alpha_composite(body, weapon).tobytes() == sheet.tobytes(), kind
    tested, variations, boxes, seam = 0, {}, {}, {}
    for clip, c in atlas['clips'].items():
        gif = Image.open(folder/'gif'/(clip+'.gif'))
        assert gif.size == (w*8,h*2) and gif.n_frames >= 2
        unique=[]
        for row, facing in enumerate(atlas['directions']):
            states=[]
            for i in range(c['count']):
                frame=Image.open(folder/'frames'/facing/clip/f'{i:02}.png').convert('RGBA')
                x=(c['column']+i)*w; y=row*h
                assert sheet.crop((x,y,x+w,y+h)).tobytes()==frame.tobytes(), (kind,clip,facing,i)
                box=frame.getbbox()
                assert box and box[0]>0 and box[1]>0 and box[2]<w and box[3]<h,(kind,clip,facing,i,box)
                assert set(frame.getchannel('A').getdata())<={0,255}
                states.append(frame)
                if clip=='idle' and i==0:boxes[facing]=box
                tested+=1
            unique.append(len({hashlib.sha256(im.tobytes()).digest() for im in states}))
            if clip in ('idle','move'):
                def diff(a,b):
                    return sum(x!=y for x,y in zip(a.getdata(),b.getdata()))
                neighbors=[diff(a,b) for a,b in zip(states,states[1:])]
                wrap=diff(states[-1],states[0])
                assert wrap<=max(neighbors)*1.65+8,(kind,clip,facing,wrap,neighbors)
                seam[f'{clip}/{facing}']={'wrapPixels':wrap,'largestAdjacent':max(neighbors)}
        assert min(unique)>=2,(kind,clip,unique)
        variations[clip]=unique
    report[kind]={'testedFrames':tested,'idleBoundingBoxes':boxes,'distinctPosesByDirection':variations,'loopSeams':seam}
fx=Image.open(art/'effects.png')
for name,c in atlas['effects'].items():
    for i in range(c['count']):
        p=Image.open(art/'effects'/name/f'{i:02}.png')
        assert p.getbbox() and fx.crop((64*i,64*c['row'],64*(i+1),64*(c['row']+1))).tobytes()==p.tobytes()
report['effectsFrames']=sum(c['count'] for c in atlas['effects'].values())
report['gifs']=len(list(art.glob('*/gif/*.gif')))
turret=atlas['actors']['drone']['turret']
gun=Image.open(art/'drone/turret.png').convert('RGBA')
assert gun.size==(4*48,32*48)
for row,sockets in enumerate(turret['sockets']):
    for col,(sx,sy) in enumerate(sockets):
        part=gun.crop((col*48,row*48,(col+1)*48,(row+1)*48))
        # A muzzle mount must touch the opaque barrel within one native pixel.
        assert part.crop((sx-1,sy-1,sx+2,sy+2)).getbbox(),(row,col,sx,sy)
assert all(len(mounts)==sum(c['count'] for c in atlas['clips'].values()) for mounts in turret['mounts'].values())
report['independentTurretPoses']=len(turret['sockets'])*4
dest=root/'验收/战斗/敌人像素核查.json'
dest.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('Verified',sum(r['testedFrames'] for r in report.values() if isinstance(r,dict)),'character frames,',report['effectsFrames'],'FX frames and',report['gifs'],'GIFs.')
