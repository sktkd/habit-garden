# Draws the app icon from the pixel flower already in index.html (no image files to keep).
import json, os, re, struct, sys, zlib
from urllib.parse import unquote

page = open(sys.argv[1], encoding='utf-8').read()
svg = unquote(re.search(r'rel="icon" type="image/svg\+xml" href="data:image/svg\+xml,([^"]+)"', page).group(1))
grid = [[(255, 255, 255)] * 24 for _ in range(24)]
for colour, shape in re.findall(r"<path fill='#(\w{6})' d='([^']+)'", svg):
    for x, y, w in re.findall(r'M(\d+) (\d+)h(\d+)', shape):
        for i in range(int(w)):
            grid[int(y)][int(x) + i] = tuple(bytes.fromhex(colour))
side, cell, edge = 1024, 36, 80
rows = b''
for py in range(side):
    line = bytearray(b'\xff' * side * 3)
    gy = (py - edge) // cell
    if 0 <= gy < 24:
        for gx in range(24):
            start = (edge + gx * cell) * 3
            line[start:start + cell * 3] = bytes(grid[gy][gx]) * cell
    rows += b'\x00' + bytes(line)
chunk = lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', side, side, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')
out = 'App/Assets.xcassets/AppIcon.appiconset'
os.makedirs(out, exist_ok=True)
open(out + '/icon.png', 'wb').write(png)
json.dump({'images': [{'filename': 'icon.png', 'idiom': 'universal', 'platform': 'ios', 'size': '1024x1024'}],
           'info': {'author': 'xcode', 'version': 1}}, open(out + '/Contents.json', 'w'))
