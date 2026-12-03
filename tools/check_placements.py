"""Check actual RGBA pixels at each physical spot and prepare the art contact sheet."""
import hashlib
from collections import Counter
from PIL import Image, ImageDraw, ImageFont
from placement_art import ROOT, ART, read, values, save_json

def main():
    report={}
    selected={}
    for name in ("city","sample"):
        m=read(ROOT/"maps"/(name+".tmj"));tiles={}
        for ref in m["tilesets"][1:]:
            path=ROOT/"maps"/ref["source"]
            for t in read(path)["tiles"]:
                tiles[ref["firstgid"]+t["id"]]=(path.parent/t["image"],values(t))
        seen=set(); counts=Counter()
        for layer in m["layers"]:
            role=values(layer)["role"]
            if role not in ("buildings","entities","front","decals"):continue
            for o in layer["objects"]:
                path,meta=tiles[o["gid"]&0x0fffffff];key=meta.get("prototype",meta["key"])
                if key=="cast_shadow":continue
                with Image.open(path) as im:
                    im=im.convert("RGBA")
                    sig=(im.size,hashlib.sha256(im.tobytes()).hexdigest())
                    assert sig not in seen,(name,path)
                    assert im.getbbox()
                    seen.add(sig)
                counts[role]+=1
                if name=="city":selected.setdefault(key,[]).append(path)
        report[name]=dict(layers=dict(counts),distinctRGBA=len(seen))
    save_json(ROOT/"验收"/"逐件素材核查.json",report)
    rows=[("沿街工坊","workshop"),("信号站房","signal"),("庭院植栽","pocket_pine"),("街边种植槽","planter"),("工业残墙","ruin_wall"),("报刊亭","newsstand"),("街灯","lamp"),("巡逻车辆","patrol")]
    page=Image.new("RGB",(1040,108+len(rows)*101),"#1a2835")
    d=ImageDraw.Draw(page);font="/System/Library/Fonts/STHeiti Medium.ttc"
    d.text((25,15),"测试地图   /   街景逐件对照",font=ImageFont.truetype(font,27),fill="#e9eee3")
    d.text((25,55),"每行从同类物件中选取七处，图像来自地图实际使用的 PNG。",font=ImageFont.truetype(font,15),fill="#a5c7bc")
    for i,(title,key) in enumerate(rows):
        y=90+i*101
        d.line((24,y,1016,y),fill="#405461");d.text((25,y+38),title,font=ImageFont.truetype(font,16),fill="#d7dbcf")
        group=selected[key];paths=[group[round(j*(len(group)-1)/6)] for j in range(7)]
        for j,p in enumerate(paths):
            im=Image.open(p).convert("RGBA");w,h=im.size;scale=min(122/w,83/h,2)
            im=im.resize((round(w*scale),round(h*scale)),Image.Resampling.NEAREST)
            page.paste(im,(117+j*129+(123-im.width)//2,y+88-im.height),im)
    page.save(ROOT/"验收"/"街景逐件对照.png")
    print(report)
if __name__=="__main__":main()
