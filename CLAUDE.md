# Ischgl Snow: instructions for Claude (including the Telegram bot session)

The owner's app for skiing at Ischgl, Austria (started 2026-12-27 by Telegram). Two tabs:

- **Map** (`#/map`): winter satellite map (Sentinel-2 with terrain shading; Esri summer imagery and Topo as options) of the Ischgl–Samnaun
  ski area (Silvretta Arena), zoomable, with ski runs coloured by difficulty, lifts and the owner's location.
  Arrows show travel direction (lifts up from z13, runs down from z14); lift names z14+, run numbers z15+, numbers + names z16+
  (owner 2026-12-31). The winter layer also carries a sharp laser-scan relief (multiply) so high zooms are not just blur.
  Altitude lines (overlay "Altitude lines", on by default): 100 m bold + labelled from z13, 20 m from z15.
  Overlays (owner 2026-12-31): "Runs & lifts" (one switch), "Lunch" (on), "Après-ski" (off) from `data/poi.json` (`scripts/pois.py`).
  Owner's hotel: NOT in the repo (public site). A personal link `#/map?stay=lat,lon&name=..&addr=..&dates=..` saves it in
  localStorage (`is-stay`), purple 🏨 pin; `?stay=clear` removes it. iPhone home-screen apps have their own storage, separate from Safari.
- **Snow** (`#/snow`): measured snow depth at the stations in and around the ski area, by altitude; tap one
  (mini map or list) for its graph (week / month / season) and the new-snow forecast for the next 7 days.
  The mini map is a piste-map look (owner 2026-12-31): pale ground + relief, runs, lifts, place names, a dot per station
  of the 3 ski-area stations only (owner 2026-12-31), framed on the ski area; tap a dot: graph switches, popup with depth now,
  × and "Graph ↓". Valley stations stay in the By-altitude list. Whole zooms only (fractional = seams).

- Repo: `C:\Repos\Ischgl`. No build step, vanilla JS, classic `<script>` tags, Leaflet 1.9.4 from unpkg.
  Local run: `start.bat` (http://localhost:8784/).
- Published 2026-12-30 (owner said "Publish"): GitHub eilonlevin3/IschglSnow, Pages https://eilonlevin3.github.io/IschglSnow/ from main/root. On every change bump `?v=` in index.html and CACHE in sw.js.

## Data

| What | Source |
|---|---|
| Runs and lifts | OpenStreetMap via Overpass, saved once in `data/arena.json` (bbox 46.90–47.05, 10.18–10.42; `aerialway` ways minus goods/construction/zip lines; `piste:type=downhill` ways). ODbL: keep the OSM credit. To refresh, rerun the Overpass query (needs a User-Agent header, else 406). |
| Measured snow | LWD Tirol stations via `https://static.avalanche.report/weather_stations/stations.geojson` (CORS open; HS = depth cm, HSD24/HSD72 = change). Filtered to Paznaun/Galtür/Kappl/Samnaun side (`NEAR` in js/data.js). Ski-area stations: Nachtweide INAC2 (2030 m), Pischgraben IPIS2 (2292 m). No station in Ischgl village. |
| Winter map | Default base layer "Winter (snow)": Copernicus Sentinel-2, 6 Mar 2025, toned for snow and shaded with the terrain, tiles z10-14 in `tiles/winter` (WebP, 3.8 MB), box 46.86-47.10 N, 10.08-10.44 E; Esri summer imagery under it outside the box. Built offline: `scripts/winter/README.md`. Owner 2026-12-30: winter snow cover, terrain that stands out. |
| Snow history | `data/history.json`: hourly snow depth since 1 Oct per LWD station, from the LWD Tirol CSV archive `https://wiski.tirol.gv.at/lawine/produkte/ogd/{ID}/{ID}_HS_{y0}_{y1}.csv` (10-min values, updated about nightly, NO CORS). `scripts/fetch_history.py` (stdlib) run by `.github/workflows/history.yml` 4x a day, commits when changed. Spiss (hydro service) has no archive. |
| Graph (one per station) | Measured line (history + live reading), forecast dashed = measured now + ECMWF IFS hourly snow-depth change (one model, no switch jumps), its rises scaled by local new snow / ECMWF new snow so it agrees with the bars. Bars: new snow per day, Open-Meteo best match (fine grid, altitudes differ), past days too. Spans 7 days / 30 days / season, forecast always 7 days. Y axis fits the data. Owner 2026-12-30: history + forecast in one graph like Dawn Patrol, phone-first. |
| Swiss station | SLF IMIS SMN2 Ravaischer Salaas (2512 m, Samnaun side of the ski area). No CORS: `scripts/fetch_history.py` adds it to history.json from the open CSV tail (Range request; lags a few days) + the API's last 24 h, keeps older hours, and writes its latest reading to `extra`, which js/data.js adds to the station list. CC BY 4.0 SLF. |
| Lunch / Après-ski | `data/poi.json` from `scripts/pois.py` (Overpass): lunch = restaurant/cafe/snack/hut ≥1600 m within 250 m of a run or lift, not in a village; après = bars/pubs/clubs in Ischgl or Samnaun village or on the slopes, plus Trofana Alm, Kitzloch, fire & ice. |
| Past seasons | `data/past.json` (18 KB) from `scripts/past.py`, run by hand once a season (October): the 2 previous seasons, noon value per day, same LWD yearly CSVs + full SLF CSV. Drawn as orange lines (owner 2026-12-31, were grey) on this season's calendar (same days since 1 Oct), legend + "Same day" in the tooltip. Owner 2026-12-31. |
| LWD PNG graph | Only linked ("Full station graph"). |
| Relief (winter layer, snow mini map) | basemap.at `bmapgelaende` (Austrian 1 m laser-scan terrain shading, to z17, CC BY 4.0; it covers Samnaun too; a swisstopo layer was tried and dropped: double shading and a seam), in a `mix-blend-mode: multiply` pane at 55%. Owner 2026-12-31 asked for sharp winter imagery: none is free (all Esri Wayback versions 2014-2026 checked: summer only; no winter Tirol orthophoto service found), so Sentinel-2 10 m snow colours + 1 m relief. |
| Altitude lines | `data/contours.json` (1.3 MB, ~0.5 MB gzipped) from `scripts/contours.py`: terrarium z14 DEM, gaussian 1.6 px, matplotlib contours every 20 m, Douglas-Peucker ~8 m, box 46.88-47.08 N, 10.15-10.45 E; delta-encoded 1e-5 degrees. Drawn by the `Contours` canvas layer in js/map.js. |
| Direction | `scripts/orient.py` reorders `data/arena.json` points by AWS terrarium heights (z13) at the ends: runs downhill, lifts uphill; ends <8 m apart keep OSM order (OSM draws pistes downhill). Rerun after refreshing arena.json. Stores `h: [start, end]` m. |

**Why not model snow depth:** Open-Meteo `snow_depth` (2026-12-27 check) jumps where `best_match` switches
models (ICON-D2 → EU → global: Ischgl 54 → 118 cm in two days on 9 cm of snow), and the models barely tell
altitudes apart. Measured stations were used instead.

## If you are the Telegram bot

Confirm what you understood in one line, do it, bump `?v=N` on changed assets in `index.html` and `CACHE` in
`sw.js`, commit (push once published), reply with what changed. Check layout at 390 px width.
Units: cm (Austrian resorts report cm; the owner said "inches" in passing, offered to switch).

## Ideas not built yet (ask the owner first)

- Open/closed lift status (would need the resort's data).
- Search a run or lift by number.
- Village snow (Ischgl 1377 m) needs a source; the model is unreliable.
