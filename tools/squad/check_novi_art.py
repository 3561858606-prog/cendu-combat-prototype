"""Compare every directional cel, the OpenRaster document and detached equipment layers."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from PIL import Image, ImageDraw
import json, sys, xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[2]
folder=root/'art/squad/novi';output=root/'验收/远征/诺薇'
def png(p):return Image.open(p).convert('RGBA')
atlas=png(folder/'actions.png');meta=json.loads((folder/'actions.json').read_text())
sheet=Image.new('RGBA',atlas.size)
report={'directions':meta['directions'],'clips':{},'frames':0,'layers':[]}
with ZipFile(folder/'source/novi.ora') as z:
    assert z.testzip() is None and png(BytesIO(z.read('mergedimage.png'))).tobytes()==atlas.tobytes()
    for layer in reversed(ET.fromstring(z.read('stack.xml')).findall('stack/layer')):
        name=layer.get('name');im=png(BytesIO(z.read(layer.get('src'))));report['layers'].append(name)
        if name in ('drive','glasses','weapon'):assert im.tobytes()==png(folder/(name+'.png')).tobytes()
        sheet.alpha_composite(im)
assert sheet.tobytes()==atlas.tobytes()
if len(sys.argv)>1:
    assert png(sys.argv[1]).tobytes()==atlas.tobytes();report['kritaExportMatches']=True
cell=meta['cell'][0];board=Image.new('RGB',(cell*len(meta['clips']),cell*4),'#263947')
for i,(name,clip) in enumerate(meta['clips'].items()):
    counts=[]
    for y in range(4):
        unique=set()
        for n in range(clip['frames']):
            col=clip['column']+n;frame=atlas.crop((col*cell,y*cell,(col+1)*cell,(y+1)*cell))
            bounds=frame.getbbox();assert bounds and min(bounds[:2])>0 and max(bounds[2:])<cell,(name,y,n,bounds)
            unique.add(frame.tobytes());report['frames']+=1
            if n==clip['frames']//2:board.paste(frame,(i*cell,y*cell),frame)
        assert len(unique)>1;counts.append(len(unique))
    report['clips'][name]=counts
for k in ('bolt','turret','field','boost','recall'):
    p=folder/'icons'/(k+'.png');assert png(p).getbbox()
devices=png(folder/'devices.png');assert devices.size==(192,64)
assert len({devices.crop((i*32,0,(i+1)*32,32)).tobytes() for i in range(6)})>=2
output.mkdir(parents=True,exist_ok=True)
board.resize((board.width*2,board.height*2),Image.Resampling.NEAREST).save(output/'04_动作检视.png')
(output/'像素核验.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False))
