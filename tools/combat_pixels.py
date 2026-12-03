"""Bake native-grid action poses from Cendu's accepted, four individually drawn directions."""
from pathlib import Path
from math import sin, cos, radians
import json
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "art/combat"
SRC = OUT / "source"
meta = json.loads((SRC / 'teen-atlas.json').read_text())
rows = meta['rows']
clips = ['idle', 'walk', 'attack', 'dash', 'hit', 'death']
size = 64
anchor = (32, 50)

def pose(action, frame, row, x, y):
    # Deform the clothing/leg clusters relative to the belt; preserve facial features as a unit.
    sx = [-1, 1, -1, 1][row]
    lean = [0,0,-1,1][row]
    dx = dy = 0
    if action == 'walk':
        gait = [0, 1, 2, 0, -1, -2][frame]
        dy = [0,-1,-1,0,-1,-1][frame] if y < 37 else 0
        if y >= 38:
            leg = -1 if x < 16 else 1
            dy += round(gait * leg * (y-37)/8)
            dx += round(lean * gait * leg * (y-37)/9)
    elif action in ('attack','hit','dash'):
        force = {'attack':[0,-1,2,3,1,0],'hit':[0,-3,-2,-1,-1,0],'dash':[0,2,4,5,3,1]}[action][frame]
        dx = round(force * (lean or (sx if action=='hit' else .55*sx)) * min(1,max(0,(45-y)/12)))
        dy = round(abs(force) * (.9 if action=='dash' else .45) * min(1,max(0,(45-y)/11)))
        if 34 < y < 46 and action=='dash': dx -= round(force * (lean or sx) * (y-34)/12)
    if action == 'death':
        # Rigid fall with a settling knee, anchored about the hips; no direction is mirrored.
        angle = radians([0,12,30,54,76,84][frame] * sx)
        rx, ry = (x-16)*.92, (y-29)*.91
        px = 32 + rx*cos(angle)-ry*sin(angle)
        py = 33 + [0,2,4,7,11,13][frame] + rx*sin(angle)+ry*cos(angle)
        return round(px),round(py)
    return 16+x+dx,4+y+dy

layout = {'cell':[64,64],'anchor':anchor,'rows':rows,'clips':clips,'frames':6,
          'idleMs':meta['durations_ms'],'grips':{},'items':{'cell':[32,16],'rows':['pistol','sword','barrier','emp'],'grip':[5,9]}}
for layer in ['body','gear','visor']:
    source = Image.open(SRC/(layer+'.png')).convert('RGBA')
    atlas = Image.new('RGBA',(size*6,size*4*len(clips)))
    for ci,action in enumerate(clips):
        layout['grips'].setdefault(action,{})
        for row,side in enumerate(rows):
            grips = []
            for frame in range(6):
                sample = frame if action in ('idle','walk') else 0
                crop = source.crop((sample*32,row*48,(sample+1)*32,(row+1)*48))
                cell = Image.new('RGBA',(size,size))
                if action=='death':
                    # Inverse-map source pixels to avoid pinholes in rotated clusters.
                    angle = [0,12,30,54,76,84][frame] * [-1,1,-1,1][row]
                    face = Image.new('RGBA',(64,64))
                    face.alpha_composite(crop,(16,4))
                    cell = face.rotate(-angle,Image.Resampling.NEAREST,center=(32,33),
                                       translate=(0,[0,2,4,7,11,13][frame]))
                else:
                    for y in range(48):
                        for x in range(32):
                            color = crop.getpixel((x,y))
                            if color[3]: cell.putpixel(pose(action,frame,row,x,y),color)
                    # Stretching bent legs may leave an empty row; fill only one-pixel vertical seams.
                    for y in range(36,51) if action!='idle' else ():
                        for x in range(12,52):
                            if cell.getpixel((x,y))[3]==0 and cell.getpixel((x,y-1))[3] and cell.getpixel((x,y+1))[3]:
                                cell.putpixel((x,y),cell.getpixel((x,y-1)))
                atlas.alpha_composite(cell,(64*frame,64*(ci*4+row)))
                grips.append(pose(action,frame,row,*meta['directions'][side][sample]['hand_right']))
            layout['grips'][action][side]=grips
    atlas.save(OUT/(layer+'.png'),optimize=True)
ink='#17212c'; metal='#647582'; light='#d6e1d6'; teal='#44d6d2'; ice='#bcfff0'; gold='#eeb166'; purple='#ab90df'
atlas=Image.new('RGBA',(32,64))
for i,item in enumerate(layout['items']['rows']):
    im=Image.new('RGBA',(32,16)); d=ImageDraw.Draw(im)
    if item=='pistol':
        d.polygon([(2,5),(6,3),(15,3),(17,4),(24,4),(24,9),(11,9),(10,12),(6,12),(5,15),(2,14),(4,8),(2,8)],fill=ink)
        d.rectangle((5,5,21,7),fill=metal);d.rectangle((7,4,13,5),fill=light);d.rectangle((14,5,16,7),fill=teal);d.rectangle((22,5,23,7),fill=gold);d.line((5,9,4,13),fill='#9b715c');d.point((9,10),fill=gold)
    elif item=='sword':
        d.polygon([(1,9),(7,7),(7,3),(10,3),(11,6),(26,4),(31,3),(27,8),(11,10),(10,13),(8,13),(7,10),(2,12)],fill=ink)
        d.polygon([(10,7),(26,5),(29,4),(26,7),(11,9)],fill=teal);d.line((12,7,26,5),fill=ice);d.line((8,4,9,11),fill=gold);d.line((2,10,6,9),fill=metal)
    elif item=='barrier':
        d.polygon([(7,3),(15,1),(23,3),(22,10),(16,15),(10,12)],fill=ink)
        d.polygon([(9,4),(15,2),(21,4),(20,9),(16,13),(11,10)],fill=teal)
        d.polygon([(11,5),(15,4),(19,5),(18,9),(16,11),(12,9)],fill='#337c88');d.line([(11,5),(15,4),(18,5)],fill=ice);d.point((16,9),fill=gold)
    else:
        d.polygon([(7,5),(11,2),(20,2),(24,6),(23,11),(19,14),(10,13),(7,10)],fill=ink)
        d.rectangle((10,5,21,10),fill=metal);d.rectangle((12,3,18,12),fill=purple);d.line([(9,8),(13,8),(15,5),(16,10),(18,7),(22,7)],fill=ice);d.point((20,11),fill=gold)
    (OUT/'items').mkdir(exist_ok=True)
    im.save(OUT/'items'/(item+'.png'))
    atlas.alpha_composite(im,(0,16*i))
atlas.save(OUT/'equipment.png')
(OUT/'atlas.json').write_text(json.dumps(layout,ensure_ascii=False,separators=(',',':')))
