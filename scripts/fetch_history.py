"""Snow-depth history for the Snow tab graphs (run by .github/workflows/history.yml, or by hand).

LWD Tirol publishes each station's 10-minute snow depth (HS) per hydrological year as CSV
(https://wiski.tirol.gv.at/lawine/produkte/ogd/{ID}/{ID}_HS_{y0}_{y1}.csv, updated about once a night), but
without CORS, so the browser cannot read it. This script keeps the hourly values in data/history.json.
Stations: the same box as NEAR in js/data.js, from the avalanche.report station list. Stdlib only.
"""
import json, urllib.request, datetime, os, sys

NEAR = ((46.86, 10.1), (47.065, 10.46))
UA = {'User-Agent': 'ski-map-pwa/1.0'}
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'history.json')


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()


def season(today):
    y = today.year if today.month >= 10 else today.year - 1   # LWD files run 1 Oct - 30 Sep
    return y, y + 1


def main():
    today = datetime.date.today()
    y0, y1 = season(today)
    feats = json.loads(get('https://static.avalanche.report/weather_stations/stations.geojson'))['features']
    ids = []
    for f in feats:
        lon, lat = f['geometry']['coordinates'][:2]
        p = f['properties']
        if NEAR[0][0] < lat < NEAR[1][0] and NEAR[0][1] < lon < NEAR[1][1] and p.get('HS') is not None and p.get('LWD-Nummer'):
            ids.append(p['LWD-Nummer'])
    start = datetime.datetime(y0, 10, 1)
    hours = int((datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) + datetime.timedelta(hours=1) - start).total_seconds() // 3600) + 1
    out = {'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'start': start.strftime('%Y-%m-%dT%H:%M') + '+01:00',
           'step': 'hour', 'source': 'LWD Tirol (lawine.tirol.gv.at), 10-minute HS at the full hour, times MEZ (UTC+1)', 'stations': {}}
    for sid in sorted(set(ids)):
        try:
            raw = get(f'https://wiski.tirol.gv.at/lawine/produkte/ogd/{sid}/{sid}_HS_{y0}_{y1}.csv').decode('latin-1')
        except Exception as e:  # station without an archive file: skip it
            print(sid, 'skip', e, file=sys.stderr)
            continue
        vals = [None] * hours
        last = None
        for line in raw.splitlines():
            parts = line.split(';')
            if len(parts) < 2 or len(parts[0]) != 19 or parts[0][14:16] != '00':
                continue
            try:
                t = datetime.datetime.strptime(parts[0], '%d.%m.%Y %H:%M:%S')
                v = float(parts[1].replace(',', '.'))
            except ValueError:
                continue
            i = int((t - start).total_seconds() // 3600)
            if 0 <= i < hours and -5 < v < 1000:
                vals[i] = round(max(v, 0))
                last = i
        if last is None:
            continue
        out['stations'][sid] = vals[:last + 1]
        print(sid, last + 1, 'hours', file=sys.stderr)
    with open(OUT, 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))


if __name__ == '__main__':
    main()
