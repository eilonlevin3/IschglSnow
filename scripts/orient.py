"""Orients data/arena.json so every run's points go downhill and every lift's go uphill (for the map's arrows).
Elevation from AWS Terrain Tiles (terrarium, z13, ~15 m). Stdlib + Pillow. Run from the repo root."""
import json, math, io, urllib.request
from PIL import Image
Z = 13
tiles = {}
def elev(lat, lon):
    n = 2 ** Z; fx = (lon + 180) / 360 * n
    r = math.radians(lat); fy = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n
    x, y = int(fx), int(fy)
    if (x, y) not in tiles:
        u = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'
        tiles[(x, y)] = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'ski-map-pwa/1.0'})).read())).convert('RGB')
    R, G, B = tiles[(x, y)].getpixel((min(255, int((fx - x) * 256)), min(255, int((fy - y) * 256))))
    return R * 256 + G + B / 256 - 32768
a = json.load(open('data/arena.json', encoding='utf-8'))
flips = {'pistes': 0, 'lifts': 0}; flat = 0
for kind, want_down in (('pistes', True), ('lifts', False)):
    for p in a[kind]:
        if p.get('a') or len(p['c']) < 2: continue
        h0, h1 = elev(*p['c'][0]), elev(*p['c'][-1])
        p['h'] = [round(h0), round(h1)]
        if abs(h0 - h1) < 8: flat += 1; continue  # too flat to tell: keep OSM's order
        if (h1 > h0) == want_down: p['c'].reverse(); p['h'].reverse(); flips[kind] += 1
json.dump(a, open('data/arena.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('reversed', flips, 'flat', flat)
