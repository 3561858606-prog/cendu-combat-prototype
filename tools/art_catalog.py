"""Pack the native-size pixel modules as an editable Krita/OpenRaster catalogue."""
import io
import json
import zipfile
from xml.etree import ElementTree as ET
from PIL import Image, ImageDraw, ImageFont
from pixels import ART, INK, DARK, STEEL, EDGE, TEAL, MINT, GOLD, PINK, rgb


def png(im):
    stream=io.BytesIO()
    im.save(stream,format="PNG")
    return stream.getvalue()


def main():
    tiles=json.loads((ART/"objects"/"city.tsj").read_text())["tiles"]
    objects={t["image"][:-4]:Image.open(ART/"objects"/t["image"]).convert("RGBA") for t in tiles}
    keys=list(objects)
    rows=[
        ("城区地标",["station","theatre","market_gate","foundry","laboratory","tower"]),
        ("沿街建筑",["noodles","workshop","tenement","records","depot","metro"]),
        ("模块商铺",keys[:16]),
        ("庭院、交通与掩体",["pocket_pine","container_stack","greenhouse","pressure_plant","ruin_wall","newsstand","cab","van","patrol"]),
        ("构件、交互、光影与动画",[])]
    used={k for _,group in rows for k in group}
    rows[-1][1].extend(k for k in keys if k not in used)
    w,margin=1376,22
    groups=[];positions=[];y=20
    for title,group in rows:
        groups.append((title,y));y+=28
        x=margin;line=0
        for k in group:
            im=objects[k];cell=max(im.width+16,92)
            if x+cell>w-margin:
                y+=line+24;x=margin;line=0
            positions.append((title,k,x,y));x+=cell;line=max(line,im.height)
        y+=line+45
    groups.append(("16px 地形与道路笔刷",y));y+=26
    ground=Image.open(ART/"tiles"/"terrain.png").convert("RGBA")
    objects["terrain"]=ground;positions.append((groups[-1][0],"terrain",margin,y))
    h=y+ground.height+28
    bg=Image.new("RGBA",(w,h),"#22303e")
    captions=Image.new("RGBA",(w,h));d=ImageDraw.Draw(captions)
    try:
        titlefont=ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc",17)
    except OSError:
        titlefont=ImageFont.load_default(size=16)
    for name,yy in groups:
        d.text((margin,yy),name,font=titlefont,fill="#dce9da")
        d.line((margin,yy+23,w-margin,yy+23),fill="#485b62")
    for title,k,x,yy in positions:
        d.text((x,yy+objects[k].height+2),k,font=ImageFont.load_default(size=10),fill="#bdd1c9")
    merged=bg.copy()
    for title,k,x,yy in positions:
        merged.alpha_composite(objects[k],(x,yy))
    merged.alpha_composite(captions)
    merged.convert("RGB").save(ART/"素材索引.png")
    xml=ET.Element("image",version="0.0.3",w=str(w),h=str(h),name="城区像素素材")
    stack=ET.SubElement(xml,"stack")
    common={"opacity":"1.0","visibility":"visible","composite-op":"svg:src-over"}
    ET.SubElement(stack,"layer",name="索引文字",src="data/index.png",x="0",y="0",**common)
    for title,yy in reversed(groups):
        group=ET.SubElement(stack,"stack",name=title,**common)
        for group_name,k,xx,yy in reversed(positions):
            if group_name==title:
                ET.SubElement(group,"layer",name=k,src="data/"+k+".png",x=str(xx),y=str(yy),**common)
    ET.SubElement(stack,"layer",name="底色",src="data/background.png",x="0",y="0",**common)
    with zipfile.ZipFile(ART/"source"/"城区像素素材.ora","w") as z:
        z.writestr("mimetype","image/openraster")
        z.writestr("stack.xml",ET.tostring(xml,encoding="utf-8",xml_declaration=True))
        z.writestr("data/background.png",png(bg));z.writestr("data/index.png",png(captions))
        for k,im in objects.items():
            z.writestr("data/"+k+".png",png(im))
        z.writestr("mergedimage.png",png(merged))
        merged.thumbnail((256,256),Image.Resampling.NEAREST)
        z.writestr("Thumbnails/thumbnail.png",png(merged))
    palette=[("ink",INK),("shadow",DARK),("steel",STEEL),("edge",EDGE),("teal",TEAL),("mint",MINT),
             ("amber",GOLD),("neon",PINK),("asphalt","#273446"),("pavement","#465668"),("base","#465c64"),
             ("market","#483e52"),("plaza","#52616c"),("lab","#536875"),("water","#1b3347")]
    lines=["GIMP Palette","Name: Cendu City","Columns: 8","#"]
    lines += ["%3d %3d %3d  %s"%(*rgb(color),name) for name,color in palette]
    (ART/"source"/"city.gpl").write_text("\n".join(lines)+"\n")
    print(len(tiles),"object tiles;",w,"×",h,"catalogue")


if __name__=="__main__":
    main()
