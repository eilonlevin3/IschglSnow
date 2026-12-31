"""Builds data/poi.json: lunch places on the slopes and après-ski bars (owner 2026-12-31: map layers Lunch, Après-ski).
OpenStreetMap via Overpass (ODbL). Heights from AWS Terrain Tiles (terrarium z14, cached in %TEMP%/terrarium14).
Lunch  = restaurant / cafe / fast food / hut, at 1600 m or higher, within 250 m of a run or lift, not in a village.
Après  = bar / pub / nightclub / beer garden in Ischgl or Samnaun village or on the slopes, plus the classic après
         huts tagged as restaurants (APRES_NAMES). Strip clubs left out. Run from the repo root; stdlib + Pillow."""
import json, math, os, io, urllib.request, urllib.parse
from PIL import Image
UA = {'User-Agent': 'ski-map-pwa/1.0'}
BOX = (46.90, 10.18, 47.05, 10.42)
APRES_NAMES = {'Trofana Alm', 'Kitzloch Ischgl', 'fire & ice'}
SKIP = {'Livingroom - Table Dance Bar'}
VILLAGES = {'Ischgl': (47.004, 10.280, 47.020, 10.300), 'Samnaun': (46.935, 10.350, 46.965, 10.410)}
q = f"""[out:json][timeout:90];
(nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|nightclub|biergarten)$"]{BOX};
 nwr["tourism"="alpine_hut"]{BOX};);
out center tags;"""
req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=urllib.parse.urlencode({'data': q}).encode(), headers=UA)
els = json.loads(urllib.request.urlopen(req, timeout=120).read())['elements']
Z = 14; cache = os.path.join(os.environ.get('TEMP', '.'), 'terrarium14'); os.makedirs(cache, exist_ok=True); tiles = {}
def elev(lat, lon):
    n = 2 ** Z; fx = (lon + 180) / 360 * n; r = math.radians(lat); fy = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n
    x, y = int(fx), int(fy); f = os.path.join(cache, f'{x}_{y}.png')
    if (x, y) not in tiles:
        if not os.path.exists(f):
            open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', headers=UA)).read())
        tiles[(x, y)] = Image.open(f).convert('RGB')
    R, G, B = tiles[(x, y)].getpixel((min(255, int((fx - x) * 256)), min(255, int((fy - y) * 256))))
    return R * 256 + G + B / 256 - 32768
arena = json.load(open('data/arena.json', encoding='utf-8'))
pts = [c for k in ('pistes', 'lifts') for w in arena[k] for c in w['c']]
def near_slope(lat, lon, m=250):
    k = math.cos(math.radians(lat)) * 111320
    return any(((la - lat) * 111320) ** 2 + ((lo - lon) * k) ** 2 < m * m for la, lo in pts)
def in_village(lat, lon):
    return next((v for v, (s, w, n, e) in VILLAGES.items() if s < lat < n and w < lon < e), None)
out = {'source': 'OpenStreetMap contributors (ODbL), via Overpass', 'lunch': [], 'apres': []}
for e in els:
    t = e.get('tags', {}); name = t.get('name')
    if not name or name in SKIP: continue
    lat, lon = (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon'])
    kind = t.get('amenity') or t.get('tourism')
    h = round(elev(lat, lon)); vil = in_village(lat, lon); slope = near_slope(lat, lon)
    item = {'n': name, 'lat': round(lat, 5), 'lon': round(lon, 5), 'h': h, 'k': kind}
    for tag, key in (('cuisine', 'cu'), ('opening_hours', 'oh'), ('website', 'web'), ('contact:website', 'web')):
        if t.get(tag) and key not in item: item[key] = t[tag]
    if vil: item['v'] = vil
    if kind in ('restaurant', 'cafe', 'fast_food', 'alpine_hut') and h >= 1600 and slope and not vil:  # Samnaun village is at 1840 m
        out['lunch'].append(item)
    if (kind in ('bar', 'pub', 'nightclub', 'biergarten') and (vil or slope)) or name in APRES_NAMES:
        out['apres'].append(item)
for k in ('lunch', 'apres'): out[k].sort(key=lambda i: i['n'])
json.dump(out, open('data/poi.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('lunch', len(out['lunch']), [i['n'] for i in out['lunch']]); print('apres', len(out['apres']), [i['n'] for i in out['apres']])
