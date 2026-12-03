"""Render a readable guide from the Tiled panorama and the recorded inspection route."""
import json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from pixels import ROOT


def fonts(size):
    for path in ("/System/Library/Fonts/STHeiti Medium.ttc","/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"):
        if Path(path).exists():
            return ImageFont.truetype(path,size)
    return ImageFont.load_default(size=size)


def main():
    out=ROOT/"验收"
    src=json.loads((ROOT/"maps"/"city.tmj").read_text())
    run=json.loads((out/"city-run.json").read_text())
    get=lambda o:{p["name"]:p["value"] for p in o.get("properties",[])}
    layers={get(l)["role"]:l for l in src["layers"]}
    regions=sorted(layers["zones"]["objects"],key=lambda a:get(a)["number"])
    anchors={get(a)["key"]:a for a in layers["nav"]["objects"]}
    tile_scale=4;side=src["width"]*tile_scale
    im=Image.new("RGB",(side+348,side+128),"#15232d")
    floor=Image.open(out/"测试地图全景.png").convert("RGB").resize((side,side),Image.Resampling.LANCZOS)
    ox,oy=28,82;im.paste(floor,(ox,oy));d=ImageDraw.Draw(im)
    d.text((ox,23),"测试地图",font=fonts(36),fill="#ecf3e3")
    d.text((ox+180,39),"七区探索导览",font=fonts(17),fill="#b7cfc3")
    xx=ox+side+30
    d.text((xx,32),"区 域 索 引",font=fonts(17),fill="#a2c3b6")
    for r in regions:
        p=get(r);x,y,w,h=[int(r[k]*tile_scale/16) for k in ("x","y","width","height")]
        d.rectangle((ox+x,oy+y,ox+x+w-1,oy+y+h-1),outline=p["color"],width=2)
    route=[(ox+round(x*tile_scale),oy+round(y*tile_scale)) for x,y in run["perf"]["waypoints"]]
    d.line(route,fill="#203541",width=5,joint="curve");d.line(route,fill="#f0d98d",width=2,joint="curve")
    roles={"base":"出生、休息与复活","neon":"沿街探索与普通遭遇","market":"装备箱与有顶回廊",
           "industry":"水道、货场与障碍绕行","alley":"折线窄口与编队测试","plaza":"开阔的多人演练场","lab":"精英与首领试验场"}
    for i,r in enumerate(regions):
        p=get(r);a=anchors[p["key"]];x=ox+round(a["x"]/16*tile_scale);y=oy+round(a["y"]/16*tile_scale)
        col=p["color"]
        d.ellipse((x-13,y-13,x+13,y+13),fill="#14272f",outline=col,width=2)
        d.text((x,y),str(p["number"]),font=fonts(16),fill="#f4f3dc",anchor="mm")
        yy=oy+i*103
        d.rectangle((xx,yy+2,xx+4,yy+64),fill=col)
        d.text((xx+13,yy),str(p["number"]).zfill(2)+"  "+r["name"],font=fonts(22),fill="#e2eadd")
        d.text((xx+13,yy+31),p["landmark"],font=fonts(16),fill=col)
        d.text((xx+13,yy+56),roles[p["key"]],font=fonts(14),fill="#a5b8b5")
    yy=oy+755;d.line((xx,yy,xx+36,yy),fill="#f0d98d",width=3)
    d.text((xx+47,yy-9),"实机巡检路线",font=fonts(16),fill="#ebdfaa")
    d.text((xx,yy+39),"↑ 北",font=fonts(19),fill="#c2d7cd")
    d.text((xx,yy+80),"256 × 256 地块",font=fonts(17),fill="#c2d7cd")
    d.text((xx,yy+110),"每格 16 × 16 像素",font=fonts(15),fill="#a7bdb3")
    d.line((ox,oy+side+17,ox+32*tile_scale,oy+side+17),fill="#c1d3bc",width=2)
    for x in [ox,ox+32*tile_scale]:d.line((x,oy+side+13,x,oy+side+19),fill="#c1d3bc")
    d.text((ox+32*tile_scale+12,oy+side+9),"32 格",font=fonts(13),fill="#bdcebe")
    im.save(out/"区域导览.png")


if __name__=="__main__":
    main()
