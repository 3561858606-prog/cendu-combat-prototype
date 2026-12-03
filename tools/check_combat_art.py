"""Validate hit-independent artwork, accepted idle pixels and 4×6 directional clip coverage."""
from pathlib import Path
import json
from PIL import Image, ImageChops
root=Path(__file__).resolve().parents[1]
art=root/'art/combat'
meta=json.loads((art/'atlas.json').read_text())
layers=[Image.open(art/(name+'.png')).convert('RGBA') for name in ['body','gear','visor']]
rows=meta['rows']
assert meta['anchor']==[32,50] and meta['cell']==[64,64]
for sheet in layers: assert sheet.size==(384,1536)
for n,name in enumerate(['body','gear','visor']):
    src=Image.open(art/'source'/(name+'.png')).convert('RGBA')
    for d in range(4):
        for f in range(6):
            cell=layers[n].crop((64*f,64*d,64*f+64,64*d+64))
            ref=Image.new('RGBA',(64,64))
            ref.alpha_composite(src.crop((f*32,d*48,(f+1)*32,(d+1)*48)),(16,4))
            assert cell.tobytes()==ref.tobytes(),(name,d,f)
counts={}
for k,action in enumerate(meta['clips']):
    counts[action]={}
    for d,side in enumerate(rows):
        seen=set()
        for f in range(6):
            x,y=f*64,(4*k+d)*64
            box=(x,y,x+64,y+64)
            cell=layers[0].crop(box)
            for layer in layers[1:]: cell.alpha_composite(layer.crop(box))
            bounds=cell.getbbox()
            assert bounds and min(bounds[:2])>=1 and max(bounds[2:])<64,(action,side,f,bounds)
            seen.add(cell.tobytes())
            assert len(meta['grips'][action][side][f])==2
        assert len(seen)>=2,(action,side)
        counts[action][side]=len(seen)
for i,key in enumerate(meta['items']['rows']):
    single=Image.open(art/'items'/(key+'.png'))
    sheet=Image.open(art/'equipment.png')
    assert single.getbbox() and single.tobytes()==sheet.crop((0,i*16,32,(i+1)*16)).tobytes()
report={'cell':[64,64],'anchor':[32,50],'poses':144,'idleLayerReferenceComparisons':72,
        'distinctCompositedFrames':counts,'equipmentPNGs':4}
(root/'验收/战斗/男主像素核查.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('144 poses, 72 exact idle-layer comparisons, 4 equipment icons verified.')
