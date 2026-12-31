"""Snow depth of the two previous seasons, one value per day, for the Snow graph's comparison lines
(owner 2026-12-31: "add the last 2 years' data"). Past seasons do not change, so this runs by hand once a season
(in October, after the new season starts), not in the Action. Writes data/past.json:
  {"seasons": {"2025": {"start": "2025-10-01", "stations": {ID: [cm per day from 1 Oct, null = no data]}}, ...}}
Daily value = the reading at 12:00 MEZ (the nearest full hour within 3 h if missing).
Sources as in fetch_history.py: LWD Tirol yearly HS CSV per station; SLF IMIS open CSV for the Swiss station(s).
Stdlib only.
"""
import json, os, sys, datetime
sys.path.insert(0, os.path.dirname(__file__))
from fetch_history import get, season, NEAR, SLF

OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'past.json')


def daily(hourly, start, days):
    """hourly: {datetime MEZ: cm} -> list of noon values per day."""
    out = []
    for d in range(days):
        noon = start + datetime.timedelta(days=d, hours=12)
        v = None
        for off in (0, 1, -1, 2, -2, 3, -3):
            v = hourly.get(noon + datetime.timedelta(hours=off))
            if v is not None:
                break
        out.append(v)
    while out and out[-1] is None:
        out.pop()
    return out


def main():
    y_now, _ = season(datetime.date.today())
    feats = json.loads(get('https://static.avalanche.report/weather_stations/stations.geojson'))['features']
    ids = sorted({f['properties']['LWD-Nummer'] for f in feats
                  if NEAR[0][0] < f['geometry']['coordinates'][1] < NEAR[1][0] and NEAR[0][1] < f['geometry']['coordinates'][0] < NEAR[1][1]
                  and f['properties'].get('HS') is not None and f['properties'].get('LWD-Nummer')})
    seasons = {}
    for y0 in (y_now - 1, y_now - 2):
        start = datetime.datetime(y0, 10, 1)
        days = (datetime.datetime(y0 + 1, 10, 1) - start).days
        seasons[str(y0)] = {'start': start.strftime('%Y-%m-%d'), 'stations': {}}
        for sid in ids:
            try:
                raw = get(f'https://wiski.tirol.gv.at/lawine/produkte/ogd/{sid}/{sid}_HS_{y0}_{y0 + 1}.csv').decode('latin-1')
            except Exception as e:
                print(sid, y0, 'skip', e, file=sys.stderr)
                continue
            hourly = {}
            for line in raw.splitlines():
                p = line.split(';')
                if len(p) < 2 or len(p[0]) != 19 or p[0][14:16] != '00':
                    continue
                try:
                    v = float(p[1].replace(',', '.'))
                    if -5 < v < 1000:
                        hourly[datetime.datetime.strptime(p[0], '%d.%m.%Y %H:%M:%S')] = round(max(v, 0))
                except ValueError:
                    continue
            vals = daily(hourly, start, days)
            if any(v is not None for v in vals):
                seasons[str(y0)]['stations'][sid] = vals
                print(sid, y0, len(vals), 'days', file=sys.stderr)
    for code in SLF:   # full open CSV (~44 MB, all years), read once for both seasons
        hourly = {}
        raw = get(f'https://measurement-data.slf.ch/imis/data/by_station/{code}.csv').decode('utf-8', 'replace')
        for line in raw.splitlines()[1:]:
            p = line.split(',')
            if len(p) < 10 or not p[1][:4].isdigit() or p[1][14:16] != '00' or not p[9]:
                continue
            try:
                v = float(p[9])
                if -5 < v < 1000:
                    hourly[datetime.datetime.strptime(p[1][:19], '%Y-%m-%d %H:%M:%S') + datetime.timedelta(hours=1)] = round(max(v, 0))
            except ValueError:
                continue
        for y0s, s in seasons.items():
            start = datetime.datetime(int(y0s), 10, 1)
            vals = daily(hourly, start, (datetime.datetime(int(y0s) + 1, 10, 1) - start).days)
            if any(v is not None for v in vals):
                s['stations'][code] = vals
                print(code, y0s, len(vals), 'days', file=sys.stderr)
    with open(OUT, 'w') as fh:
        json.dump({'note': 'Snow depth at 12:00 MEZ per day, previous seasons. LWD Tirol; SLF IMIS (CC BY 4.0).', 'seasons': seasons}, fh, separators=(',', ':'))


if __name__ == '__main__':
    main()
