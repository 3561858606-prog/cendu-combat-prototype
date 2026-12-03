"""Check the deliverable pixels, compositing order, archives and runtime metadata."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
import argparse, hashlib, json
ROOT=Path(__file__).resolve().parents[2]
actor=ROOT/'art/squad/lia';fx=ROOT/'art/vfx';report=ROOT/'验收/小队'
def load(p):return json.loads(p.read_text())
def pixels(p):return Image.open(p).convert('RGBA')
def digest(file):return hashlib.sha256(file.read_bytes()).hexdigest()
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--krita-output',type=Path);args=parser.parse_args()
    chart=load(actor/'actions.json');atlas=pixels(actor/'actions.png');src=pixels(actor/'source/default.png');wc,hc=chart['cell']
    assert chart['anchor']==[40,60] and chart['bodySourceAnchor']==[16,46] and chart['directions']==['front','back','left','right']
    layers=[pixels(actor/(k+'.png')) for k in chart['layers']]
    combined=Image.new('RGBA',atlas.size)
    for layer in layers:combined.alpha_composite(layer)
    assert combined.tobytes()==atlas.tobytes()
    with ZipFile(actor/'source/combat.ora') as z:assert pixels(BytesIO(z.read('mergedimage.png'))).tobytes()==atlas.tobytes()
    if args.krita_output:assert pixels(args.krita_output).tobytes()==atlas.tobytes()
    count=0;details={}
    for action,d in chart['clips'].items():
        assert len(d['durations_ms'])==d['frames'] and min(d['durations_ms'])>0
        unique=[]
        for r in range(4):
            unique_frames=set()
            for i in range(d['frames']):
                x=(d['column']+i)*wc;y=r*hc;tile=atlas.crop((x,y,x+wc,y+hc));bounds=tile.getbbox()
                assert bounds and min(bounds[:2])>0 and bounds[2]<wc and bounds[3]<hc,(action,r,i,bounds)
                unique_frames.add(tile.tobytes());count+=1
                if action=='idle':
                    expected=Image.new('RGBA',(wc,hc))
                    expected.alpha_composite(src.crop((i*32,r*48,(i+1)*32,(r+1)*48)),(24,14))
                    assert expected.tobytes()==tile.tobytes(),(r,i)
            assert len(unique_frames)>1,(action,r);unique.append(len(unique_frames))
        details[action]=unique
    licensed={s['id']:s for s in load(fx/'licenses.json')['sources']}
    for src in licensed.values():
        for f in src.get('files',[]):
            path=fx/f['path'];assert digest(path)==f['sha256'],path
            if path.suffix=='.zip':
                with ZipFile(path) as z:assert z.testzip() is None
    catalog=load(fx/'catalog.json')['effects'];categories=set();vframes=0
    for name,s in catalog.items():
        assert s['source'] in licensed
        categories.add(s['category']);im=pixels(fx/s['sheet']);w,h=s['cell'];c=s['columns'];n=len(s['durations_ms']);vframes+=n
        assert im.size==(w*c,h*((n+c-1)//c)) and min(s['durations_ms'])>0
        assert 0<=s['anchor'][0]<=w and 0<=s['anchor'][1]<=h
        assert im.getchannel('A').getextrema()[0]==0 and im.getbbox()
        assert n>1 and len({im.crop((i%c*w,i//c*h,(i%c+1)*w,(i//c+1)*h)).tobytes() for i in range(n)})>1,name
        recipe=s['recipe']
        if s['source']=='original':assert (ROOT/recipe).exists()
        elif s['source']=='effekseer-official':assert (fx/recipe).exists()
        else:
            archives=[fx/e['path'] for e in licensed[s['source']]['files'] if e['path'].endswith('.zip')]
            found=False
            for p in archives:
                with ZipFile(p) as z:found|=recipe in z.namelist()
            assert found,(name,recipe)
    assert len(categories)==12
    origin=fx/'source/effekseer';rec=load(origin/'recording.json');raw=pixels(origin/rec['output'])
    assert raw.size==(rec['cell'][0]*rec['columns'],rec['cell'][1]*rec['rows']) and digest(origin/rec['output'])==rec['sheet_sha256']
    recording=set()
    for i in range(12):
        w,h=rec['cell'];x=i%4*w;y=i//4*h;f=raw.crop((x,y,x+w,y+h));b=f.getbbox()
        assert b and min(b[:2])>0 and b[2]<w and b[3]<h;recording.add(f.tobytes())
    assert len(recording)==12
    result={'directions':4,'clips':len(chart['clips']),'cels':count,'idlePixelIdentical':24,'layers':len(layers),'oraMergedExact':True,'distinctPerView':details,
            'fx':len(catalog),'categories':len(categories),'fxFrames':vframes,'rawEffekseerDistinctFrames':len(recording),'originalArchivesVerified':True}
    if args.krita_output:result['kritaExportPixelIdentical']=True
    report.mkdir(parents=True,exist_ok=True);(report/'像素与授权校验.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(result,ensure_ascii=False))
if __name__=='__main__':main()
