"""Snow-depth history for the Snow tab graphs (run by .github/workflows/history.yml, or by hand).

LWD Tirol publishes each station's 10-minute snow depth (HS) per hydrological year as CSV
(https://wiski.tirol.gv.at/lawine/produkte/ogd/{ID}/{ID}_HS_{y0}_{y1}.csv, updated about once a night), but
without CORS, so the browser cannot read it. This script keeps the hourly values in data/history.json.
Stations: the same box as NEAR in js/data.js, from the avalanche.report station list. Stdlib only.

Also the Swiss SLF IMIS station(s) in the ski area (SLF below; owner 2026-12-31: snow dots in the ski area). SLF has
no CORS either. History: the tail of the open per-station CSV (all years, ~44 MB, updated every few days; a Range
request reads only the end) plus the measurement API (last 24 h, 30-minute values). Hours neither covers keep the
value from the previous history.json. Their latest reading goes in "extra" for the app's station list.
SLF data: CC BY 4.0, WSL Institute for Snow and Avalanche Research SLF.
"""
import json, urllib.request, datetime, os, sys

NEAR = ((46.86, 10.1), (47.065, 10.46))
UA = {'User-Agent': 'ski-map-pwa/1.0'}
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'history.json')
SLF = {'SMN2': 'Ravaischer Salaas'}  # IMIS snow station above Samnaun, 2512 m, in the ski area


def get(url, headers=None):
    return urllib.request.urlopen(urllib.request.Request(url, headers=dict(UA, **(headers or {}))), timeout=60).read()


def slf(code, start, hours, prev):
    """Hourly HS for an SLF IMIS station since start (MEZ), and its latest reading."""
    vals = list(prev[:hours]) + [None] * max(0, hours - len(prev))
    def put(utc, v):
        i = int((utc + datetime.timedelta(hours=1) - start).total_seconds() // 3600)   # UTC -> MEZ index
        if 0 <= i < hours and v is not None and -5 < v < 1000 and utc.minute == 0:
            vals[i] = round(max(v, 0))
    try:
        tail = get(f'https://measurement-data.slf.ch/imis/data/by_station/{code}.csv', {'Range': 'bytes=-1500000'}).decode('utf-8', 'replace')
        for line in tail.splitlines()[1:]:
            parts = line.split(',')
            if len(parts) < 10 or not parts[1][:4].isdigit():
                continue
            try:
                put(datetime.datetime.strptime(parts[1][:19], '%Y-%m-%d %H:%M:%S'), float(parts[9]) if parts[9] else None)
            except ValueError:
                continue
    except Exception as e:
        print(code, 'csv', e, file=sys.stderr)
    latest = None
    try:
        for m in json.loads(get(f'https://measurement-api.slf.ch/public/api/imis/station/{code}/measurements')):
            t = datetime.datetime.strptime(m['measure_date'][:19], '%Y-%m-%dT%H:%M:%S')
            put(t, m.get('HS'))
            if m.get('HS') is not None and (latest is None or t > latest[0]):
                latest = (t, m)
    except Exception as e:
        print(code, 'api', e, file=sys.stderr)
    while vals and vals[-1] is None:
        vals.pop()
    return vals, latest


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
    try:
        old = json.load(open(OUT))
        oldstart = datetime.datetime.strptime(old['start'][:16], '%Y-%m-%dT%H:%M')
    except Exception:
        old, oldstart = {'stations': {}}, start
    meta = {s['code']: s for s in json.loads(get('https://measurement-api.slf.ch/public/api/imis/stations'))}
    out['extra'] = {}
    for code, name in SLF.items():
        prev = old['stations'].get(code, []) if oldstart == start else []
        vals, latest = slf(code, start, hours, prev)
        if vals:
            out['stations'][code] = vals
        if latest and code in meta:
            t, m = latest
            out['extra'][code] = {'name': name, 'lat': meta[code]['lat'], 'lon': meta[code]['lon'], 'ele': round(meta[code]['elevation']),
                                  'hs': round(m['HS']), 't': m.get('TA_30MIN_MEAN'), 'at': t.strftime('%Y-%m-%dT%H:%MZ'), 'op': 'SLF'}
        print(code, len(vals), 'hours', file=sys.stderr)
    out['source'] += '; SLF IMIS (CC BY 4.0) for ' + ', '.join(SLF)
    with open(OUT, 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))


if __name__ == '__main__':
    main()
