/* Data: lifts and runs (data/arena.json, from OpenStreetMap) and snow from Open-Meteo (free, no key).
 * Snow answers are kept in localStorage so the app still shows the last ones offline. Times are Vienna time. */
window.IS = window.IS || {};
(function () {
  const AREA = [[46.915, 10.17], [47.03, 10.41]]; // Silvretta Arena with Galtür
  const MAX_AGE = 30 * 60 * 1000;

  async function getJSON(key, url, force) {
    const k = 'is-cache:' + key;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(k)); } catch (e) {}
    if (cached && !force && Date.now() - cached.at < MAX_AGE) return cached;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const out = { at: Date.now(), data: await r.json() };
      try { localStorage.setItem(k, JSON.stringify(out)); } catch (e) {}
      return out;
    } catch (err) {
      if (cached) return Object.assign({ stale: true }, cached);
      throw err;
    }
  }

  // Measured snow: Tirol avalanche service (LWD Tirol) stations, via the Euregio avalanche report's open
  // station file (updated every 10-20 min, CORS open). HS = snow depth (cm), HSD24/HSD72 = change in 24/72 h.
  const NEAR = [[46.86, 10.1], [47.065, 10.46]]; // Paznaun, Galtür, Kappl, Samnaun side
  async function stations(force) {
    const res = await getJSON('stations1', 'https://static.avalanche.report/weather_stations/stations.geojson', force);
    const list = res.data.features.filter((f) => {
      const [lon, lat] = f.geometry.coordinates, p = f.properties;
      return lat > NEAR[0][0] && lat < NEAR[1][0] && lon > NEAR[0][1] && lon < NEAR[1][1] && p.HS != null && p.HS >= 0;
    }).map((f) => {
      const [lon, lat, ele] = f.geometry.coordinates, p = f.properties;
      return { id: p['LWD-Nummer'] || p.name, name: p.name.replace(/ Schneestation$/, '').replace(/ \(Hauptstation\)$/, ''), lat, lon, ele: Math.round(ele),
        hs: p.HS, d24: p.HSD24, d72: p.HSD72, t: p.LT, at: p.date, plot: p.plot, op: p.operator, region: p['LWD-Region'] };
    });
    // One station per name: the hydro service has a second Jamtalhütte gauge; keep the LWD one.
    const seen = new Set();
    const uniq = list.sort((a, b) => (a.op === 'LWD Tirol' ? 0 : 1) - (b.op === 'LWD Tirol' ? 0 : 1)).filter((p) => !seen.has(p.name) && seen.add(p.name));
    // Swiss SLF station(s) in the ski area (Ravaischer Salaas above Samnaun): no CORS, so their latest reading comes
    // from data/history.json ("extra", refreshed 4x a day by the GitHub Action); 24/72 h change from its hourly values.
    try {
      const h = (await getJSON('hist1', 'data/history.json', force)).data, t0 = Date.parse(h.start);
      Object.entries(h.extra || {}).forEach(([id, x]) => {
        const v = h.stations[id] || [], at = Date.parse(x.at), i = Math.floor((at + 36e5 / 2 - t0) / 36e5);
        const back = (hrs) => { for (let j = i - hrs; j >= i - hrs - 3; j--) if (v[j] != null) return x.hs - v[j]; return null; };
        uniq.push({ id, name: x.name, lat: x.lat, lon: x.lon, ele: x.ele, hs: x.hs, d24: back(24), d72: back(72), t: x.t, at: x.at, op: x.op });
      });
    } catch (e) { /* history missing: LWD stations only */ }
    return { at: res.at, stale: res.stale, list: uniq };
  }

  // New snow forecast (cm per day, next 7 days) at each station's altitude, one request for all.
  async function forecast(list, force) {
    const q = (f) => list.map(f).join(',');
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + q((p) => p.lat.toFixed(4)) + '&longitude=' + q((p) => p.lon.toFixed(4)) +
      '&elevation=' + q((p) => p.ele) + '&daily=snowfall_sum,temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=Europe%2FVienna';
    const res = await getJSON('fc-' + list.map((p) => p.id).join('.').slice(0, 120), url, force);
    const arr = Array.isArray(res.data) ? res.data : [res.data];
    return Object.fromEntries(list.map((p, i) => [p.id, arr[i] && arr[i].daily]));
  }

  // Measured snow depth by hour since 1 Oct, per LWD station id (data/history.json, kept fresh by a GitHub Action
  // from the LWD Tirol CSV archive, which has no CORS). Times: 'start' + i hours.
  async function history(force) {
    const res = await getJSON('hist1', 'data/history.json', force);
    const d = res.data, t0 = Date.parse(d.start);
    const out = {};
    for (const [id, vals] of Object.entries(d.stations)) out[id] = vals.map((v, i) => (v == null ? null : { t: t0 + i * 3600000, v })).filter(Boolean);
    return out;
  }

  // The two previous seasons, one value a day (data/past.json from scripts/past.py; owner 2026-12-31: last 2 years
  // in the graph). Each day is moved onto this season's calendar (same days since 1 Oct) so the lines overlay.
  async function past(force) {
    const d = (await getJSON('past1', 'data/past.json', force)).data;
    const now = new Date(), y = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    const t0 = Date.parse(y + '-10-01T12:00:00+01:00');
    const out = {};
    Object.keys(d.seasons).sort().reverse().forEach((y0) => {
      const label = y0 + '/' + String(+y0 + 1).slice(2);
      for (const [id, vals] of Object.entries(d.seasons[y0].stations)) {
        (out[id] = out[id] || []).push({ label, pts: vals.map((v, i) => (v == null ? null : { t: t0 + i * 864e5, v })).filter(Boolean) });
      }
    });
    return out;
  }

  // Model for the graphs. Daily new snow and temperatures from 1 Oct (past_days) to 7 days ahead: Open-Meteo best
  // match (fine ICON-D2 grid first, so altitudes differ; ECMWF's 25 km cell gives every station the same number).
  // Hourly snow depth ahead: ECMWF IFS (one model the whole week, no jumps where models switch), used only as a
  // CHANGE added to the measured depth (models' own depth is off by tens of cm, see CLAUDE.md). Epoch seconds.
  async function model(list, force) {
    const q = (f) => list.map(f).join(',');
    const where = 'latitude=' + q((p) => p.lat.toFixed(4)) + '&longitude=' + q((p) => p.lon.toFixed(4)) + '&elevation=' + q((p) => p.ele);
    const now = new Date(), oct1 = new Date(now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1, 9, 1);
    const past = Math.min(92, Math.ceil((now - oct1) / 864e5) + 1);
    const base = 'https://api.open-meteo.com/v1/forecast?' + where + '&timeformat=unixtime&timezone=Europe%2FVienna';
    const key = list.map((p) => p.id).join('.').slice(0, 100);
    const [dly, hly] = await Promise.all([
      getJSON('md2-' + key, base + '&daily=snowfall_sum,temperature_2m_max,temperature_2m_min&past_days=' + past + '&forecast_days=7', force),
      getJSON('mh3-' + key, base + '&models=ecmwf_ifs025&hourly=snow_depth,snowfall&forecast_days=7', force),
    ]);
    const arr = (r) => (Array.isArray(r.data) ? r.data : [r.data]);
    const D = arr(dly), H = arr(hly);
    return Object.fromEntries(list.map((p, i) => [p.id, { daily: D[i] && D[i].daily, hourly: H[i] && H[i].hourly }]));
  }

  // LWD Tirol station graphs (PNG), linked as "full station graph". span: woche | monat | winter
  const plotUrl = (plot, span) => 'https://wiski.tirol.gv.at/lawine/grafiken/800/standard/' + span + '/' + plot + '.png';

  let arenaP = null;
  function arena() { return arenaP || (arenaP = fetch('data/arena.json').then((r) => r.json())); }

  // Helpers
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parse(t) {
    const [d, h] = t.split('T');
    const [y, mo, da] = d.split('-').map(Number);
    const [hh, mm] = (h || '00:00').split(':').map(Number);
    return new Date(y, mo - 1, da, hh, mm);
  }
  function dayLabel(s) { const d = parse(s); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  // Vienna time now as 'YYYY-MM-DDTHH:00' (the phone may be in Israel time).
  function viennaHour() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = (t) => p.find((x) => x.type === t).value;
    return g('year') + '-' + g('month') + '-' + g('day') + 'T' + g('hour') + ':00';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
  }
  function tip(html, x, y) {
    const t = document.getElementById('tip');
    if (!html) { t.hidden = true; document.querySelectorAll('.cross').forEach((e) => e.setAttribute('visibility', 'hidden')); return; }
    t.innerHTML = '<button class="tip-x" type="button" aria-label="Close">×</button>' + html; t.hidden = false;
    t.querySelector('.tip-x').onclick = (e) => { e.stopPropagation(); tip(null); };
    const w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2)) + 'px';
    t.style.top = Math.max(6, y - h - 12) + 'px';
  }

  // Vienna-time parts of an epoch ms (the phone may be set to Israel time).
  const VF = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function vparts(ms) { const o = {}; VF.formatToParts(new Date(ms)).forEach((x) => { o[x.type] = x.value; }); return o; }

  IS.data = { AREA, stations, forecast, history, past, model, plotUrl, arena };
  IS.util = { parse, dayLabel, viennaHour, esc, ago, tip, MONTHS, vparts };
})();
