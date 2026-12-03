"""Render a portable four-view motion proof from the same cells and durations as the game."""
import json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[2];src=root/'art/squad/lia';target=root/'验收/小队'
chart=json.loads((src/'actions.json').read_text());atlas=Image.open(src/'actions.png').convert('RGBA')
font_dir=Path('/System/Library/Fonts')
font_file=next((p for p in [font_dir/'PingFang.ttc',font_dir/'STHeiti Light.ttc',Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')] if p.exists()),None)
if font_file is None:raise SystemExit('需要可显示中文的字体')
def font(size):return ImageFont.truetype(str(font_file),size)
large,small=font(24),font(16)
names={'idle':'待机','move':'移动','slash_a':'圣剑挥斩 · 左','slash_b':'圣剑挥斩 · 右','empowered_a':'强化挥斩 · 左','empowered_b':'强化挥斩 · 右','charge':'圣光积蓄','blink':'瞬身','rise':'圣光升龙斩','beam_charge':'圣光解放 · 蓄力','beam':'圣光解放 · 释放','beam_end':'圣光解放 · 收束','hit':'受击','death':'倒地','revive':'复活'}
base=Image.new('RGB',(748,224),'#1b2631');d=ImageDraw.Draw(base)
d.text((20,10),'圣光勇者 · 莉娅',font=large,fill='#f0dfa9')
for i,label in enumerate(['正面','背面','朝左','朝右']):
    x=19+i*182;d.rectangle((x,51,x+164,202),fill='#263743');d.line((x+16,170,x+148,170),fill='#455760')
    d.text((x+82,181),label,font=small,fill='#cbd9d9',anchor='mm')
frames=[];durations=[]
for key,name in names.items():
    clip=chart['clips'][key];c=clip['column']
    for i,ms in enumerate(clip['durations_ms']):
        im=base.copy();draw=ImageDraw.Draw(im)
        draw.text((725,24),name,font=small,fill='#d9e3e3',anchor='rm')
        for r in range(4):
            x=(c+i)*80;y=r*80
            cel=atlas.crop((x,y,x+80,y+80)).resize((160,160),Image.Resampling.NEAREST)
            im.paste(cel,(21+r*182,50),cel)
        frames.append(im);durations.append(ms if key not in ['blink','hit'] else ms*2)
palette=Image.new('RGB',(187*8,56*((len(frames)+7)//8)))
for i,f in enumerate(frames):palette.paste(f.resize((187,56)),(i%8*187,i//8*56))
palette=palette.quantize(256);images=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in frames]
target.mkdir(parents=True,exist_ok=True)
images[0].save(target/'四向动作速览.gif',save_all=True,append_images=images[1:],duration=durations,loop=0,disposal=1,optimize=True)
