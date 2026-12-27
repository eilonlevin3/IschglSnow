/* Snow page: measured snow depth at the stations around Ischgl, by altitude, and for the one you tap
 * its season graph (LWD Tirol) and the new snow forecast (Open-Meteo). */
(function () {
  const { esc, dayLabel, ago, tip } = IS.util;
  // Stations in the Ischgl ski area itself come first in the story; the rest are nearby.
  const IN_ARENA = new Set(['INAC2', 'IPIS2']);
  const SPANS = [['woche', 'Week'], ['monat', 'Month'], ['winter', 'Season']];
  let sel = localStorage.getItem('is-station') || 'INAC2';
  let span = localStorage.getItem('is-span') || 'winter';
  let mini = null;

  async function render(box, force) {
    const st = await IS.data.stations(force);
    const list = st.list.slice().sort((a, b) => b.ele - a.ele);
    let fc = {};
    try { fc = await IS.data.forecast(list, force); } catch (e) { /* forecast is extra */ }
    list.forEach((p) => {
      const d = fc[p.id];
      p.next7 = d ? d.snowfall_sum.reduce((s, v) => s + (v || 0), 0) : null;
      p.fc = d;
    });
    if (!list.find((p) => p.id === sel)) sel = (list.find((p) => IN_ARENA.has(p.id)) || list[0]).id;
    const max = Math.max(...list.map((p) => p.hs), 20);
    const arena = list.filter((p) => IN_ARENA.has(p.id));
    const valley = list.slice().sort((a, b) => a.ele - b.ele)[0];

    box.innerHTML =
      '<section class="card"><h2>Snow now, measured</h2>' +
        '<div class="stats">' + arena.concat(valley ? [valley] : []).map((p) => '<div><b>' + cm(p.hs) + '</b><span>' + esc(p.name) + ' · ' + p.ele + ' m</span><small>' + (IN_ARENA.has(p.id) ? 'Ischgl ski area' : 'Lowest station') + '</small></div>').join('') + '</div>' +
        '<p class="muted small">Tap a station on the map or in the list for its graph.</p>' +
        '<div id="mini"></div>' +
      '</section>' +
      '<section class="card"><h2>By altitude</h2><div class="alt">' +
        list.map((p) => '<button class="arow' + (p.id === sel ? ' on' : '') + '" data-id="' + esc(p.id) + '">' +
          '<span class="an"><b>' + esc(p.name) + '</b><small>' + p.ele + ' m' + (IN_ARENA.has(p.id) ? ' · ski area' : '') + '</small></span>' +
          '<span class="abar"><i style="width:' + Math.max(1, p.hs / max * 100).toFixed(1) + '%"></i></span>' +
          '<span class="av"><b>' + cm(p.hs) + '</b><small>' + (p.next7 >= 1 ? '+' + Math.round(p.next7) + ' cm coming' : delta(p.d24)) + '</small></span>' +
        '</button>').join('') +
      '</div><p class="small muted">Snow depth measured by the Tirol avalanche service (LWD Tirol) stations in and around the Ischgl ski area. There is no station in Ischgl village (1377 m). "Coming" = new snow forecast for the next 7 days at that altitude (it settles, so depth grows less).</p></section>' +
      '<section class="card" id="detail"></section>' +
      '<p class="small muted foot">Measured snow: <a href="https://lawinen.report/weather/stations" target="_blank" rel="noopener">LWD Tirol / avalanche.report</a>. Forecast: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0). Updated ' + ago(st.at) + (st.stale ? ' (offline copy)' : '') + '.</p>';

    const markers = {};
    function select(id, scroll) {
      sel = id; try { localStorage.setItem('is-station', id); } catch (e) {}
      box.querySelectorAll('.arow').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
      Object.entries(markers).forEach(([k, m]) => { const el = m._icon && m._icon.firstChild; if (el) el.classList.toggle('on', k === id); m.setZIndexOffset(k === id ? 1000 : 0); });
      detail(list.find((p) => p.id === id));
      if (scroll) box.querySelector('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    box.querySelectorAll('.arow').forEach((b) => { b.onclick = () => select(b.dataset.id, true); });

    if (mini) { mini.remove(); mini = null; }
    mini = L.map(box.querySelector('#mini'), { zoomControl: false, attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18 }).addTo(mini);
    // The ski area outline (lifts) for orientation.
    IS.data.arena().then((a) => { if (mini) a.lifts.forEach((l) => L.polyline(l.c, { color: '#ffd23f', weight: 1.5, opacity: 0.8, interactive: false }).addTo(mini)); });
    list.forEach((p) => {
      const icon = L.divIcon({ className: '', html: '<div class="pin' + (p.id === sel ? ' on' : '') + (IN_ARENA.has(p.id) ? ' arena' : '') + '"><b>' + cm(p.hs) + '</b><small>' + esc(p.name) + '</small></div>', iconSize: null });
      markers[p.id] = L.marker([p.lat, p.lon], { icon }).addTo(mini).on('click', () => select(p.id, true));
    });
    const fit = () => { if (!mini) return; mini.invalidateSize(); mini.fitBounds(L.latLngBounds(list.map((p) => [p.lat, p.lon])), { padding: [22, 30] }); };
    fit(); requestAnimationFrame(fit);
    select(sel, false);
  }

  function detail(p) {
    const box = document.getElementById('detail');
    const when = p.at ? p.at.slice(11, 16) : '';
    box.innerHTML = '<h2>' + esc(p.name) + ' · ' + p.ele + ' m</h2>' +
      '<p><b>' + cm(p.hs) + '</b> measured at ' + when + (p.t != null ? ' · ' + p.t.toFixed(1) + '°C' : '') +
        ' · ' + delta(p.d24) + (p.d72 != null ? ' · ' + (Math.abs(p.d72) < 1 ? 'no change' : (p.d72 > 0 ? '+' : '−') + Math.round(Math.abs(p.d72)) + ' cm') + ' in 3 days' : '') + '</p>' +
      '<div class="chart-head"><h3 class="ch">Snow depth (cm), measured</h3><div class="seg">' +
        SPANS.map(([k, n]) => '<button data-s="' + k + '"' + (k === span ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div></div>' +
      (p.plot ? '<a class="plot" href="' + IS.data.plotUrl(p.plot, span) + '" target="_blank" rel="noopener" title="Open the full station graph"><img alt="Snow depth graph for ' + esc(p.name) + '" src="' + IS.data.plotUrl(p.plot, span) + '"></a>' +
        '<p class="small muted">The station\'s own graph from LWD Tirol (pink line = snow depth). Tap it for the full graph with temperature and wind.</p>' : '<p class="muted small">No graph for this station.</p>') +
      (p.fc ? '<h3 class="ch">New snow forecast per day (cm)</h3><div class="chart" id="new-chart"></div>' +
        '<p class="small muted">' + Math.round(p.next7) + ' cm in the next 7 days at ' + p.ele + ' m (Open-Meteo model).</p>' : '');
    box.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { span = b.dataset.s; try { localStorage.setItem('is-span', span); } catch (e) {} detail(p); }; });
    if (p.fc) newChart(box.querySelector('#new-chart'), p.fc);
  }

  function newChart(box, d) {
    const W = Math.max(300, box.clientWidth || 320), Ht = 150, L = 30, B = 34, T = 16;
    const n = d.time.length, vals = d.snowfall_sum.map((v) => v || 0);
    const top = Math.max(5, Math.ceil(Math.max(...vals) / 5) * 5);
    const y = (v) => T + (Ht - T - B) * (1 - v / top);
    const slot = (W - L) / n, bw = Math.min(34, slot - 6);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="100%" height="' + Ht + '" role="img" aria-label="New snow forecast per day">';
    [0, top / 2, top].forEach((g) => { svg += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>'; });
    d.time.forEach((t, i) => {
      const cx = L + slot * i + slot / 2, v = vals[i];
      if (v > 0.05) svg += '<path class="nbar" d="' + roundTop(cx - bw / 2, y(v), bw, y(0) - y(v)) + '"/><text class="val" x="' + cx + '" y="' + (y(v) - 4) + '" text-anchor="middle">' + (v >= 9.5 ? Math.round(v) : v.toFixed(1)) + '</text>';
      const lab = dayLabel(t).split(' ');
      svg += '<text x="' + cx + '" y="' + (Ht - 18) + '" text-anchor="middle">' + lab[0] + '</text><text x="' + cx + '" y="' + (Ht - 5) + '" text-anchor="middle">' + lab[1] + '</text>';
      svg += '<rect class="hit" data-i="' + i + '" x="' + (L + slot * i) + '" y="0" width="' + slot + '" height="' + (Ht - B) + '"/>';
    });
    box.innerHTML = svg + '</svg>';
    box.querySelectorAll('.hit').forEach((r) => {
      const show = (e) => {
        e.stopPropagation();
        const i = +r.dataset.i, b = r.getBoundingClientRect();
        tip('<b>' + dayLabel(d.time[i]) + '</b><br>' + (vals[i] > 0.05 ? vals[i].toFixed(1) + ' cm new snow' : 'No new snow') + '<br>' + Math.round(d.temperature_2m_min[i]) + '° to ' + Math.round(d.temperature_2m_max[i]) + '°C', b.left + b.width / 2, b.top + 20);
      };
      r.addEventListener('click', show);
      r.addEventListener('mouseenter', show);
    });
  }
  // Bar with 4px rounded top, flat at the baseline.
  function roundTop(x, yTop, w, h) {
    const r = Math.min(4, w / 2, h);
    return 'M' + x + ',' + (yTop + h) + 'V' + (yTop + r) + 'Q' + x + ',' + yTop + ' ' + (x + r) + ',' + yTop + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + yTop + ' ' + (x + w) + ',' + (yTop + r) + 'V' + (yTop + h) + 'Z';
  }

  function cm(v) { return v == null ? '–' : Math.round(v) + ' cm'; }
  function delta(d) { return d == null || Math.abs(d) < 1 ? 'no change in 24 h' : (d > 0 ? '+' : '−') + Math.round(Math.abs(d)) + ' cm in 24 h'; }

  IS.snow = { render };
})();
