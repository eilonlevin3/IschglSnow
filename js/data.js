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

  // LWD Tirol station graphs (PNG): the top panel is the snow depth. span: woche | monat | winter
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

  IS.data = { AREA, stations, forecast, plotUrl, arena };
  IS.util = { parse, dayLabel, viennaHour, esc, ago, tip, MONTHS };
})();
