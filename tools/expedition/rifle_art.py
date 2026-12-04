"""Original 32x16 rifle, side view. Symbols are the editable pixel layers."""
from pathlib import Path
import struct
import zlib
pattern = [
    '                                ',
    '                                ',
    '              ##                ',
    '             #at#               ',
    '       ######ttt############    ',
    '      #sddsssttsssssssrrsss##   ',
    ' ######sTTddssssdtssadtttTTt##  ',
    ' #dddsssSSSSSSSdssssddrrrrss##  ',
    ' #dssdsssdsssssssss#########    ',
    ' #ss###d#da#ddd####             ',
    ' #d#  #d#ss#dd#                 ',
    ' ##   #d###ss#                  ',
    '      ##   ##                   ',
    '                                ',
    '                                ',
    '                                ',
]
colors={'#':'#182836','s':'#455968','S':'#81959c','d':'#31404b','a':'#ffb665',
        'T':'#c3f5e5','t':'#68d6cd','r':'#8d624a'}
def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))


rgba = b''.join(
    b'\0' + b''.join(bytes.fromhex(colors[p][1:]) + b'\xff' if p in colors else bytes(4) for p in row)
    for row in pattern
)
assert all(len(row) == 32 for row in pattern)
header = struct.pack('>IIBBBBB', 32, 16, 8, 6, 0, 0, 0)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(rgba)) + chunk(b'IEND', b'')
(Path(__file__).resolve().parents[2] / 'art/combat/items/reflector.png').write_bytes(png)
