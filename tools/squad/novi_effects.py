"""Pre-bake quantum tints from the existing, licensed VFX library."""
from pathlib import Path
from PIL import Image
import json

PALETTES={
    'quantumAssembly':('effHalo','量子组装扫描',['#15263a','#29506a','#318c9d','#67cec9','#c4fff0']),
    'quantumBreak':('electricHit','量子解体电弧',['#1f344d','#276274','#5cb5bb','#e6bb63','#ffead2']),
    'quantumWard':('shield','量子屏障折射',['#24384f','#2e5b78','#44899c','#68bfbf','#d4ffeb']),
}

def bake(effects,root):
    for key,(source,label,palette) in PALETTES.items():
        item=effects[source]
        image=Image.open(root/item['sheet']).convert('RGBA')
        colors=[tuple(bytes.fromhex(s[1:])) for s in palette]
        def recolor(rgba):
            r,g,b,alpha=rgba
            if not alpha:return (0,0,0,0)
            value=(r*.30+g*.56+b*.14)/255*(len(colors)-1)
            low=int(value);weight=value-low
            high=min(low+1,len(colors)-1)
            return tuple(round(x+(y-x)*weight) for x,y in zip(colors[low],colors[high]))+(alpha,)
        image.putdata([recolor(p) for p in image.getdata()])
        sheet='sheets/'+key+'.png';image.save(root/sheet)
        effects[key]={**item,'sheet':sheet,'name':label,'derived_from':source,'palette':palette}

if __name__=='__main__':
    root=Path(__file__).resolve().parents[2]/'art/vfx'
    catalog=json.loads((root/'catalog.json').read_text())
    bake(catalog['effects'],root)
    (root/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n')
