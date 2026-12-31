/* Snow page: measured snow depth at the stations around Ischgl, by altitude, and for the one you tap one graph
 * with the measured depth so far and the forecast ahead, plus new snow per day (owner, 2026-12-30: history and
 * forecast in the same graph, a y axis that fits the numbers, built for the phone, like Dawn Patrol's mud chart). */
(function () {
  const { esc, ago, tip, vparts } = IS.util;
  // Stations in the Ischgl ski area itself come first in the story; the rest are nearby.
  const IN_ARENA = new Set(['INAC2', 'IPIS2', 'SMN2']); // SMN2 = Ravaischer Salaas (SLF, Swiss side)
  const SPANS = [[7, '7 days'], [30, '30 days'], [0, 'Season']];
  const DAY = 864e5, HOUR = 36e5;
  let sel = localStorage.getItem('is-station') || 'INAC2';
  let span = +(localStorage.getItem('is-span2') || 7);
  let mini = null;
  // Place names on the snow map, for orientation ([name, lat, lon, peak]).
  const PLACES = [['Ischgl', 47.0125, 10.2905], ['Samnaun', 46.944, 10.361], ['Idalp', 46.9835, 10.3195, 1], ['Alp Trida', 46.9585, 10.3385, 1],
    ['Palinkopf', 46.9535, 10.2925, 1], ['Greitspitz', 46.9665, 10.3555, 1]];
  const SKI_AREA = [[46.935, 10.265], [47.02, 10.395]];

  async function render(box, force) {
    const st = await IS.data.stations(force);
    const list = st.list.slice().sort((a, b) => b.ele - a.ele);
    let md = {}, hist = {}, past = {};
    await Promise.all([
      IS.data.model(list, force).then((r) => { md = r; }).catch(() => {}),   // forecast is extra
      IS.data.history(force).then((r) => { hist = r; }).catch(() => {}),
      IS.data.past(force).then((r) => { past = r; }).catch(() => {}),     // last 2 seasons, for comparison
    ]);
    const now = Date.now();
    list.forEach((p) => {
      p.m = md[p.id];
      p.hist = hist[p.id] || [];
      p.past = past[p.id] || [];
      const d = p.m && p.m.daily;
      p.next7 = d ? d.time.reduce((s, t, i) => s + (t * 1000 >= now - DAY + HOUR ? d.snowfall_sum[i] || 0 : 0), 0) : null;
    });
    if (!list.find((p) => p.id === sel)) sel = (list.find((p) => IN_ARENA.has(p.id)) || list[0]).id;
    const max = Math.max(...list.map((p) => p.hs), 20);
    const arena = list.filter((p) => IN_ARENA.has(p.id));

    box.innerHTML =
      '<section class="card"><h2>Snow now, measured</h2>' +
        '<div class="stats">' + arena.map((p) => '<div><b>' + cm(p.hs) + '</b><span>' + esc(p.name) + ' · ' + p.ele + ' m</span><small>' + (p.op === 'SLF' ? 'Samnaun side' : 'Ischgl side') + '</small></div>').join('') + '</div>' +
        '<p class="muted small">The ' + arena.length + ' measuring stations in the ski area. Tap a dot for its snow now. Valley stations are in the list below.</p>' +
        '<div id="mini"></div>' +
      '</section>' +
      '<section class="card" id="detail"></section>' +
      '<section class="card"><h2>By altitude</h2><div class="alt">' +
        list.map((p) => '<button class="arow' + (p.id === sel ? ' on' : '') + '" data-id="' + esc(p.id) + '">' +
          '<span class="an"><b>' + esc(p.name) + '</b><small>' + p.ele + ' m' + (IN_ARENA.has(p.id) ? ' · ski area' : '') + '</small></span>' +
          '<span class="abar"><i style="width:' + Math.max(1, p.hs / max * 100).toFixed(1) + '%"></i></span>' +
          '<span class="av"><b>' + cm(p.hs) + '</b><small>' + (p.next7 >= 1 ? '+' + Math.round(p.next7) + ' cm coming' : delta(p.d24)) + '</small></span>' +
        '</button>').join('') +
      '</div><p class="small muted">Snow depth measured by the Tirol avalanche service (LWD Tirol) and Swiss SLF stations in and around the Ischgl ski area. There is no station in Ischgl village (1377 m). "Coming" = new snow forecast for the next 7 days at that altitude (it settles, so depth grows less).</p></section>' +
      '<p class="small muted foot">Measured snow: <a href="https://lawinen.report/weather/stations" target="_blank" rel="noopener">LWD Tirol / avalanche.report</a>; Ravaischer Salaas: <a href="https://www.slf.ch" target="_blank" rel="noopener">SLF</a> (CC BY 4.0, refreshed every few hours). Forecast: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, ECMWF model (CC BY 4.0). Updated ' + ago(st.at) + (st.stale ? ' (offline copy)' : '') + '.</p>';

    const markers = {};
    function select(id, scroll) {
      sel = id; try { localStorage.setItem('is-station', id); } catch (e) {}
      box.querySelectorAll('.arow').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
      Object.entries(markers).forEach(([k, m]) => { m.setStyle({ color: k === id ? '#ffd23f' : '#fff', radius: k === id ? 10 : 8 }); if (k === id) m.bringToFront(); });
      detail(list.find((p) => p.id === id));
      if (scroll) box.querySelector('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    box.querySelectorAll('.arow').forEach((b) => { b.onclick = () => select(b.dataset.id, true); });

    if (mini) { mini.remove(); mini = null; }
    // A piste-map look (owner 2026-12-31: less satellite, more like a ski-area map; dots, no labels over the map):
    // pale snow ground, grey terrain relief, the runs and lifts, a few place names, and a dot per station. Tap a dot:
    // its graph below switches to it and a small card shows the depth now, with × to close and a jump to the graph.
    mini = L.map(box.querySelector('#mini'), { zoomControl: false, attributionControl: false, scrollWheelZoom: false, zoomSnap: 1 }); // whole zooms: fractional ones leave seams in the relief
    const rp = mini.createPane('relief'); rp.style.mixBlendMode = 'multiply'; rp.style.zIndex = 250; // under lines and dots
    L.tileLayer('https://mapsneu.wien.gv.at/basemap/bmapgelaende/grau/google3857/{z}/{y}/{x}.jpeg', { pane: 'relief', maxZoom: 18, maxNativeZoom: 17, opacity: 0.45 }).addTo(mini);
    const RUNC = { novice: '#3d8bff', easy: '#3d8bff', intermediate: '#ee3b35', advanced: '#222', expert: '#222', freeride: '#ff9f1c' };
    IS.data.arena().then((a) => {
      if (!mini) return;
      a.pistes.forEach((r) => { if (!r.a) L.polyline(r.c, { color: RUNC[r.d] || '#888', weight: 1.6, opacity: 0.85, interactive: false }).addTo(mini); });
      a.lifts.forEach((l) => L.polyline(l.c, { color: '#333', weight: 1.4, opacity: 0.9, interactive: false }).addTo(mini));
      Object.values(markers).forEach((mk) => mk.bringToFront && mk.bringToFront());
    });
    PLACES.forEach(([n, la, lo, peak]) => L.marker([la, lo], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: '<span class="place' + (peak ? ' peak' : '') + '">' + n + '</span>', iconSize: null }) }).addTo(mini));
    arena.forEach((p) => { // only the ski-area stations on this map (owner 2026-12-31)
      const card = () => '<div class="scard"><b>' + esc(p.name) + '</b><span>' + p.ele + ' m' + (IN_ARENA.has(p.id) ? ' · in the ski area' : '') + '</span>' +
        '<div class="scard-v">' + cm(p.hs) + '<small>' + delta(p.d24) + '</small></div>' +
        '<button type="button" class="scard-go">Graph ↓</button></div>';
      markers[p.id] = L.circleMarker([p.lat, p.lon], { radius: 8, weight: 2.5, color: '#fff', fillColor: IN_ARENA.has(p.id) ? '#1a73e8' : '#5b6b80', fillOpacity: 1 })
        .addTo(mini)
        .bindPopup(card, { closeButton: true, autoPanPadding: [10, 10], className: 'spop' })
        .on('click', () => select(p.id, false));
    });
    mini.on('popupopen', (e) => { const b = e.popup.getElement().querySelector('.scard-go'); if (b) b.onclick = () => box.querySelector('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    const fit = () => { if (!mini) return; mini.invalidateSize(); mini.fitBounds(SKI_AREA, { padding: [6, 6] }); };
    fit(); requestAnimationFrame(fit);
    select(sel, false);
  }

  // Series for one station: measured (hourly + the live reading), forecast (measured now + ECMWF's change in
  // depth), and days (new snow, temperatures; past ones too).
  function series(p) {
    const now = p.at ? Date.parse(p.at) : Date.now();
    const meas = p.hist.filter((q) => q.t < now - 30 * 60000);
    if (p.hs != null) meas.push({ t: now, v: p.hs });
    let fut = [];
    const h = p.m && p.m.hourly;
    if (h && h.snow_depth && p.hs != null) {
      const ts = h.time.map((t) => t * 1000), sd = h.snow_depth;
      let k = ts.findIndex((t) => t >= now - 30 * 60000);
      if (k >= 0 && sd[k] != null) {
        // ECMWF's 25 km cell can get more (or less) snow than this altitude: scale its rises by local new snow
        // (best match, finer grid) over ECMWF's own, so the line agrees with the bars below.
        const ecNew = h.snowfall ? h.snowfall.slice(k + 1).reduce((s2, v) => s2 + (v || 0), 0) : 0;
        const kRise = ecNew > 1 && p.next7 != null ? Math.min(1.5, p.next7 / ecNew) : 1;
        let v = p.hs;
        fut = [{ t: now, v }];
        for (let i = k + 1; i < ts.length; i++) {
          if (sd[i] == null || sd[i - 1] == null) continue;
          const dd = (sd[i] - sd[i - 1]) * 100;
          v = Math.max(0, v + (dd > 0 ? dd * kRise : dd));
          fut.push({ t: ts[i], v });
        }
      }
    }
    const d = p.m && p.m.daily;
    const days = d ? d.time.map((t, i) => ({ t: t * 1000, snow: d.snowfall_sum[i] || 0, tmin: d.temperature_2m_min[i], tmax: d.temperature_2m_max[i] })) : [];
    return { now, meas, fut, days, past: p.past || [] };
  }

  function detail(p) {
    const box = document.getElementById('detail');
    const s = series(p);
    const when = p.at ? vparts(Date.parse(p.at)) : null;
    const end = s.fut.length ? s.fut[s.fut.length - 1] : null;
    const chg = end ? Math.round(end.v - p.hs) : null;
    box.innerHTML = '<div class="dhead"><div><h2>' + esc(p.name) + '</h2><small class="muted">' + p.ele + ' m' + (IN_ARENA.has(p.id) ? ' · Ischgl ski area' : '') + '</small></div>' +
        '<div class="dnow"><b>' + cm(p.hs) + '</b><small>' + (when ? 'at ' + when.hour + ':' + when.minute : '') + (p.t != null ? ' · ' + p.t.toFixed(1) + '°C' : '') + '</small></div></div>' +
      '<div class="kpis">' +
        kpi('24 h', delta(p.d24, true)) + kpi('3 days', delta(p.d72, true)) +
        kpi('Next 7 days', p.next7 != null ? (p.next7 >= 1 ? '+' + Math.round(p.next7) + ' cm new' : 'no new snow') : '–') +
        (chg != null ? kpi('Depth in 7 days', '≈ ' + cm(end.v)) : '') +
      '</div>' +
      '<div class="chart-head"><h3 class="ch">Snow depth (cm)</h3><div class="seg">' +
        SPANS.map(([k, n]) => '<button data-s="' + k + '"' + (k === span ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div></div>' +
      (s.meas.length > 1 || s.fut.length > 1 ? '<div class="chart" id="depth-chart"></div>' +
        '<div class="legend-row"><span><i class="lg meas"></i>Measured</span><span><i class="lg fut"></i>Forecast</span><span><i class="lg bar"></i>New snow / day</span>' +
          s.past.map((ps, i) => '<span><i class="lg p' + i + '"></i>' + ps.label + '</span>').join('') + '</div>' +
        '<p class="small muted">Touch and slide along the graph for each day. Measured by the station (LWD Tirol); the forecast adds the ECMWF model\'s change in depth (new snow, settling, melt) to the depth measured now.' +
        (s.past.length ? ' Orange lines: the same station on the same dates in the last two seasons (daily, at noon).' : '') +
        (p.plot ? ' <a href="' + IS.data.plotUrl(p.plot, 'winter') + '" target="_blank" rel="noopener">Full station graph</a>.' : '') + '</p>'
        : '<p class="muted small">No history for this station (it is not in the LWD Tirol archive).</p>');
    box.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { span = +b.dataset.s; try { localStorage.setItem('is-span2', span); } catch (e) {} tip(null); detail(p); }; });
    const c = box.querySelector('#depth-chart');
    if (c) chart(c, s, p);
  }
  function kpi(k, v) { return '<div><small>' + k + '</small><b>' + v + '</b></div>'; }

  // One chart, two panels sharing the time axis: depth (line, measured solid, forecast dashed) on top, new snow per
  // day (bars, forecast lighter) below. Y axis of the depth fits the numbers shown (not from zero).
  function chart(box, s, p) {
    const W = Math.max(300, box.clientWidth || 340), H = 250, L = 36, R = 10, T = 12, D0 = 150, B0 = 172, B1 = 212;
    const tEnd = s.fut.length ? s.fut[s.fut.length - 1].t : s.now + 7 * DAY;
    const first = s.meas.length ? s.meas[0].t : s.now - 7 * DAY;
    const tStart = span ? Math.max(first, s.now - span * DAY) : first;
    const x = (t) => L + (W - L - R) * (t - tStart) / (tEnd - tStart);
    const inWin = (q) => q.t >= tStart && q.t <= tEnd;
    const meas = thin(s.meas.filter(inWin), W), fut = s.fut.filter(inWin);
    const days = s.days.filter((d) => d.t + DAY > tStart && d.t < tEnd);
    // Last 2 seasons on this season's calendar (owner 2026-12-31), over the whole window incl. the forecast week.
    const past = s.past.map((ps) => ({ label: ps.label, pts: ps.pts.filter((q) => q.t >= tStart - DAY && q.t <= tEnd + DAY) })).filter((ps) => ps.pts.length > 1);
    const vals = meas.concat(fut, ...past.map((ps) => ps.pts)).map((q) => q.v);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const range = Math.max(hi - lo, 10);
    const step = [2, 5, 10, 20, 25, 50, 100].find((st) => (range * 1.2) / st <= 5) || 100;
    lo = Math.max(0, Math.floor((lo - range * 0.1) / step) * step); hi = Math.ceil((hi + range * 0.1) / step) * step;
    const y = (v) => T + (D0 - T) * (1 - (v - lo) / (hi - lo));
    const smax = Math.max(4, ...days.map((d) => d.snow));
    const sstep = [2, 5, 10, 20, 50].find((st) => smax / st <= 2) || 50, stop = Math.ceil(smax / sstep) * sstep;
    const yb = (v) => B1 - (B1 - B0) * (v / stop);

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Snow depth measured and forecast, and new snow per day">';
    // Forecast zone shading, grid and axes.
    svg += '<rect class="fzone" x="' + x(s.now) + '" y="' + T + '" width="' + Math.max(0, W - R - x(s.now)) + '" height="' + (B1 - T) + '"/>';
    for (let g = lo; g <= hi + 0.01; g += step) svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (L - 5) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yb(stop) + '" y2="' + yb(stop) + '"/><text class="ax unit" x="' + (L + 3) + '" y="' + (yb(stop) - 3) + '">new snow, ' + stop + ' cm/day line</text>';
    svg += '<line class="base" x1="' + L + '" x2="' + (W - R) + '" y1="' + B1 + '" y2="' + B1 + '"/>';
    // Day ticks: every day (7 days), Mondays (30 days), 1st and 15th (season).
    const dayW = (W - L - R) * DAY / (tEnd - tStart);
    days.forEach((d) => {
      const v = vparts(d.t + 12 * HOUR), cx = x(d.t + 12 * HOUR);
      if (cx < L || cx > W - R) return;
      const di = Math.round((d.t - days[0].t) / DAY);
      const lab = span === 7 ? (dayW >= 40 || di % 2 === 0 ? v.weekday + ' ' + v.day : '') : span === 30 ? (v.weekday === 'Mon' ? v.day + ' ' + v.month : '') : (v.day === '1' || v.day === '15' ? v.day + ' ' + v.month : '');
      if (lab) svg += '<line class="tick" x1="' + x(d.t) + '" x2="' + x(d.t) + '" y1="' + B1 + '" y2="' + (B1 + 4) + '"/><text class="ax" x="' + (span === 7 ? cx : x(d.t)) + '" y="' + (B1 + 16) + '" text-anchor="' + (span === 7 ? 'middle' : 'start') + '">' + lab + '</text>';
      // New snow bars.
      if (d.snow >= 0.2) {
        const bw = Math.max(2, Math.min(18, dayW - 2)), hgt = Math.max(1.5, B1 - yb(d.snow));
        svg += '<path class="nbar' + (d.t + DAY > s.now ? ' fut' : '') + '" d="' + roundTop(cx - bw / 2, B1 - hgt, bw, hgt) + '"/>';
        if (span === 7 && d.snow >= 1) svg += '<text class="val" x="' + cx + '" y="' + (B1 - hgt - 3) + '" text-anchor="middle">' + Math.round(d.snow) + '</text>';
      }
    });
    // Lines.
    const path = (arr) => arr.map((q, k) => (k ? 'L' : 'M') + x(q.t).toFixed(1) + ',' + y(q.v).toFixed(1)).join('');
    const clip = (q) => ({ t: Math.min(tEnd, Math.max(tStart, q.t)), v: q.v });
    past.forEach((ps, i) => { svg += '<path class="pline p' + i + '" d="' + path(ps.pts.map(clip)) + '"/>'; });
    if (meas.length > 1) svg += '<path class="dline" d="' + path(meas) + '"/>';
    if (fut.length > 1) svg += '<path class="dline fut" d="' + path(fut) + '"/>';
    // Now.
    svg += '<line class="today" x1="' + x(s.now) + '" x2="' + x(s.now) + '" y1="' + T + '" y2="' + B1 + '"/>' +
      '<text class="ax now" x="' + (x(s.now) + 4) + '" y="' + (T + 10) + '">now</text>';
    if (p.hs != null) svg += '<circle class="nowdot" cx="' + x(s.now) + '" cy="' + y(p.hs) + '" r="4"/>';
    // Crosshair + hit area.
    svg += '<line class="cross" id="cx" x1="0" x2="0" y1="' + T + '" y2="' + B1 + '" visibility="hidden"/><circle class="cross cdot" id="cd" r="4.5" visibility="hidden"/>';
    svg += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + B1 + '"/></svg>';
    box.innerHTML = svg;

    const svgEl = box.querySelector('svg'), cxl = box.querySelector('#cx'), cd = box.querySelector('#cd');
    const all = meas.concat(fut.slice(1));
    const move = (e) => {
      const pt = e.touches ? e.touches[0] : e;
      const r = svgEl.getBoundingClientRect();
      const vx = (pt.clientX - r.left) * (W / r.width);
      const t = tStart + (vx - L) / (W - L - R) * (tEnd - tStart);
      let q = null, best = Infinity;
      for (const a of all) { const dd = Math.abs(a.t - t); if (dd < best) { best = dd; q = a; } }
      if (!q) return;
      const isF = q.t > s.now;
      const day = days.find((d) => q.t >= d.t && q.t < d.t + DAY);
      const v = vparts(q.t);
      const pv = past.map((ps) => { let b = null, bd = DAY; for (const a of ps.pts) { const dd = Math.abs(a.t - q.t); if (dd <= bd) { bd = dd; b = a; } } return b ? ps.label + ': ' + Math.round(b.v) + ' cm' : null; }).filter(Boolean);
      cxl.setAttribute('x1', x(q.t)); cxl.setAttribute('x2', x(q.t)); cxl.setAttribute('visibility', 'visible');
      cd.setAttribute('cx', x(q.t)); cd.setAttribute('cy', y(q.v)); cd.setAttribute('visibility', 'visible');
      cd.classList.toggle('fut', isF);
      tip('<b>' + v.weekday + ' ' + v.day + ' ' + v.month + '</b> ' + v.hour + ':00' + (isF ? ' · forecast' : '') +
        '<br>' + (isF ? '≈ ' : '') + Math.round(q.v) + ' cm snow depth' +
        (pv.length ? '<br><span class="muted">Same day ' + pv.join(', ') + '</span>' : '') +
        (day ? '<br>' + (day.snow >= 0.2 ? day.snow.toFixed(1) + ' cm new snow that day' : 'No new snow that day') + (day.tmin != null ? '<br>' + Math.round(day.tmin) + '° to ' + Math.round(day.tmax) + '°C' : '') : ''),
        r.left + x(q.t) * (r.width / W), r.top + y(q.v) * (r.height / H));
      if (e.type === 'click') e.stopPropagation();
    };
    const hit = box.querySelector('.hit');
    hit.addEventListener('mousemove', move); hit.addEventListener('click', move);
    hit.addEventListener('touchstart', move, { passive: true }); hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('mouseleave', () => tip(null));
  }
  // At most about one point per 2 px (the season has ~2,000 hours).
  function thin(arr, W) {
    const every = Math.max(1, Math.floor(arr.length / (W / 2)));
    return every === 1 ? arr : arr.filter((q, i) => i % every === 0 || i === arr.length - 1);
  }
  // Bar with 4px rounded top, flat at the baseline.
  function roundTop(x, yTop, w, h) {
    const r = Math.min(4, w / 2, h);
    return 'M' + x + ',' + (yTop + h) + 'V' + (yTop + r) + 'Q' + x + ',' + yTop + ' ' + (x + r) + ',' + yTop + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + yTop + ' ' + (x + w) + ',' + (yTop + r) + 'V' + (yTop + h) + 'Z';
  }

  function cm(v) { return v == null ? '–' : Math.round(v) + ' cm'; }
  function delta(d, short) {
    if (d == null) return '–';
    if (Math.abs(d) < 1) return short ? 'no change' : 'no change in 24 h';
    return (d > 0 ? '+' : '−') + Math.round(Math.abs(d)) + ' cm' + (short ? '' : ' in 24 h');
  }

  IS.snow = { render };
})();
