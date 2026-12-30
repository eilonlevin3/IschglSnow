# Ischgl Snow: instructions for Claude (including the Telegram bot session)

The owner's app for skiing at Ischgl, Austria (started 2026-12-27 by Telegram). Two tabs:

- **Map** (`#/map`): satellite bird's-eye map (Esri World Imagery, Topo as an option) of the Ischgl–Samnaun
  ski area (Silvretta Arena), zoomable, with ski runs coloured by difficulty, lifts and the owner's location.
- **Snow** (`#/snow`): measured snow depth at the stations in and around the ski area, by altitude; tap one
  (mini map or list) for its graph (week / month / season) and the new-snow forecast for the next 7 days.

- Repo: `C:\Repos\Ischgl`. No build step, vanilla JS, classic `<script>` tags, Leaflet 1.9.4 from unpkg.
  Local run: `start.bat` (http://localhost:8784/).
- Published 2026-12-30 (owner said "Publish"): GitHub eilonlevin3/IschglSnow, Pages https://eilonlevin3.github.io/IschglSnow/ from main/root. On every change bump `?v=` in index.html and CACHE in sw.js.

## Data

| What | Source |
|---|---|
| Runs and lifts | OpenStreetMap via Overpass, saved once in `data/arena.json` (bbox 46.90–47.05, 10.18–10.42; `aerialway` ways minus goods/construction/zip lines; `piste:type=downhill` ways). ODbL: keep the OSM credit. To refresh, rerun the Overpass query (needs a User-Agent header, else 406). |
| Measured snow | LWD Tirol stations via `https://static.avalanche.report/weather_stations/stations.geojson` (CORS open; HS = depth cm, HSD24/HSD72 = change). Filtered to Paznaun/Galtür/Kappl/Samnaun side (`NEAR` in js/data.js). Ski-area stations: Nachtweide INAC2 (2030 m), Pischgraben IPIS2 (2292 m). No station in Ischgl village. |
| Station graphs | LWD Tirol PNGs `https://wiski.tirol.gv.at/lawine/grafiken/800/standard/{woche,monat,winter}/{plot}.png`; the app shows only the top (snow depth) panel by cropping (aspect 800/150). No JSON time series found. |
| New snow forecast | Open-Meteo `daily=snowfall_sum` at each station's lat/lon/elevation, one multi-point request. |

**Why not model snow depth:** Open-Meteo `snow_depth` (2026-12-27 check) jumps where `best_match` switches
models (ICON-D2 → EU → global: Ischgl 54 → 118 cm in two days on 9 cm of snow), and the models barely tell
altitudes apart. Measured stations were used instead.

## If you are the Telegram bot

Confirm what you understood in one line, do it, bump `?v=N` on changed assets in `index.html` and `CACHE` in
`sw.js`, commit (push once published), reply with what changed. Check layout at 390 px width.
Units: cm (Austrian resorts report cm; the owner said "inches" in passing, offered to switch).

## Ideas not built yet (ask the owner first)

- Lift and run names on the map at high zoom; open/closed lift status (would need the resort's data).
- Search a run or lift by number; piste numbers drawn on the map.
- Village snow (Ischgl 1377 m) needs a source; the model is unreliable.
