"""Pre-bake quantum tints from the existing, licensed VFX library."""
from pathlib import Path
from PIL import Image
import json
root=Path(__file__).resolve().parents[2]/'art/vfx'
catalog=json.loads((root/'catalog.json').read_text());effects=catalog['effects']
palettes={
    'quantumAssembly':('effHalo','量子组装扫描',['#15263a','#29506a','#318c9d','#67cec9','#c4fff0']),
    'quantumBreak':('electricHit','量子解体电弧',['#1f344d','#276274','#5cb5bb','#e6bb63','#ffead2']),
    'quantumWard':('shield','量子屏障折射',['#24384f','#2e5b78','#44899c','#68bfbf','#d4ffeb']),
}
for key,(src,label,pal) in palettes.items():
    item=effects[src];im=Image.open(root/item['sheet']).convert('RGBA')
    colors=[tuple(bytes.fromhex(s[1:])) for s in pal]
    def color(p):
        r,g,b,a=p
        if not a:return (0,0,0,0)
        n=(r*.30+g*.56+b*.14)/255*(len(colors)-1);i=int(n);t=n-i
        return tuple(round(x+(y-x)*t) for x,y in zip(colors[i],colors[min(i+1,len(colors)-1)]))+(a,)
    im.putdata([color(p) for p in im.getdata()]);sheet='sheets/'+key+'.png';im.save(root/sheet)
    effects[key]={**item,'sheet':sheet,'name':label,'derived_from':src,'palette':pal}
(root/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n')
