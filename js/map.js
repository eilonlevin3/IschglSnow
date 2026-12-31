/* Map page: satellite (or topo) map of the Silvretta Arena with runs, lifts and you. */
(function () {
  const { esc } = IS.util;
  // Austrian piste colours. Freeride = marked ski routes (not groomed): orange dashed.
  const RUN = {
    novice: { color: '#3d8bff', name: 'Blue (easy)' }, easy: { color: '#3d8bff', name: 'Blue (easy)' },
    intermediate: { color: '#ee3b35', name: 'Red (intermediate)' },
    advanced: { color: '#111418', name: 'Black (difficult)' }, expert: { color: '#111418', name: 'Black (difficult)' },
    freeride: { color: '#ff9f1c', name: 'Ski route (ungroomed)', dash: '6 6' },
  };
  const LIFT = { gondola: 'Gondola', cable_car: 'Cable car', chair_lift: 'Chairlift', 't-bar': 'T-bar', platter: 'Button lift', drag_lift: 'Drag lift', magic_carpet: 'Magic carpet', mixed_lift: 'Gondola + chairs' };

  let map = null, me = null, meAcc = null, myPos = null, watching = false, deco = null;

  // Arrows and labels (owner 2026-12-31): which way each lift goes up and each run goes down, and the run numbers and
  // names when zoomed in. data/arena.json is pre-oriented (scripts/orient.py): runs downhill, lifts uphill.
  // Drawn on one canvas in screen pixels, so arrows keep their spacing at every zoom; redrawn after each move.
  const Deco = L.Layer.extend({
    initialize(a) { this.a = a; this.show = { runs: true, lifts: true }; },
    onAdd(m) {
      this.c = L.DomUtil.create('canvas', 'deco-canvas', m.getPane('deco') || m.createPane('deco'));
      m.getPane('deco').style.zIndex = 450; m.getPane('deco').style.pointerEvents = 'none';
      this.ev = { moveend: this.draw, zoomstart: this.hide, resize: this.draw, viewreset: this.draw };
      m.on(this.ev, this); this.draw();
    },
    onRemove(m) { m.off(this.ev, this); this.c.remove(); },
    hide() { this.c.style.visibility = 'hidden'; },
    draw() {
      const m = this._map; if (!m) return;
      const sz = m.getSize(), dpr = window.devicePixelRatio || 1, c = this.c, z = m.getZoom();
      c.width = sz.x * dpr; c.height = sz.y * dpr; c.style.width = sz.x + 'px'; c.style.height = sz.y + 'px';
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      c.style.visibility = '';
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const view = L.bounds([-40, -40], [sz.x + 40, sz.y + 40]);
      const vb = m.getBounds().pad(0.1);
      const px = (pts) => pts.map((p) => m.latLngToContainerPoint(p));
      const visible = (pts) => pts.some((p) => vb.contains(p));
      const boxes = [];
      const free = (b) => !boxes.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
      // Arrows every `gap` px along a line, in its direction.
      const arrows = (P, gap, fill, edge, s) => {
        let next = gap / 2;
        for (let i = 1; i < P.length; i++) {
          const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
          while (next <= len) {
            const t = next / len, x = a.x + dx * t, y = a.y + dy * t;
            if (view.contains([x, y])) {
              g.save(); g.translate(x, y); g.rotate(Math.atan2(dy, dx));
              g.beginPath(); g.moveTo(s, 0); g.lineTo(-s, -s * 0.85); g.lineTo(-s * 0.45, 0); g.lineTo(-s, s * 0.85); g.closePath();
              g.lineJoin = 'round'; g.lineWidth = 2.5; g.strokeStyle = edge; g.stroke(); g.fillStyle = fill; g.fill(); g.restore();
            }
            next += gap;
          }
          next -= len;
        }
      };
      // Point halfway along a line (pixels), and its pixel length.
      const mid = (P) => {
        let L0 = 0; for (let i = 1; i < P.length; i++) L0 += P[i].distanceTo(P[i - 1]);
        let h = L0 / 2;
        for (let i = 1; i < P.length; i++) { const d = P[i].distanceTo(P[i - 1]); if (h <= d) return { p: P[i - 1].add(P[i].subtract(P[i - 1]).multiplyBy(h / (d || 1))), len: L0 }; h -= d; }
        return { p: P[0], len: L0 };
      };
      const label = (x, y, text, bg, fg, font, padX, minLen, len) => {
        if (len < minLen) return false;
        g.font = font; const w = g.measureText(text).width + padX * 2, h = 17;
        const b = { x: x - w / 2 - 3, y: y - h / 2 - 3, w: w + 6, h: h + 6 };
        if (!view.contains([x, y]) || !free(b)) return false;
        boxes.push(b);
        g.fillStyle = bg; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.5;
        g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 5); g.fill(); g.stroke();
        g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 0.5);
        return true;
      };
      const runs = this.show.runs ? this.a.pistes.filter((p) => !p.a && visible(p.c)).map((p) => ({ p, P: px(p.c) })) : [];
      const lifts = this.show.lifts ? this.a.lifts.filter((l) => visible(l.c)).map((l) => ({ l, P: px(l.c) })) : [];
      // Arrows: lifts from z13, runs from z14; denser when zoomed in.
      if (z >= 14) runs.forEach(({ p, P }) => { const s = RUN[p.d] || { color: '#9aa4b1' }; arrows(P, z >= 16 ? 90 : 120, s.color, '#fff', z >= 16 ? 6 : 5); });
      if (z >= 13) lifts.forEach(({ P }) => arrows(P, z >= 15 ? 110 : 150, '#111', '#ffd23f', z >= 15 ? 6.5 : 5.5));
      // Labels, most important first so they win the space: lift names (z14+), run numbers (z15+), with names (z16+).
      if (z >= 14) lifts.forEach(({ l, P }) => { const { p, len } = mid(P); if (l.n) label(p.x, p.y, l.n, 'rgba(17,17,17,.88)', '#ffd23f', '600 12px system-ui,sans-serif', 6, 70, len); });
      if (z >= 15) {
        const done = []; // one label per run number/name within 260 px
        runs.slice().sort((x, y) => y.P.length - x.P.length).forEach(({ p, P }) => {
          // OSM often has the number only as the name ("62"), or the name starting with it ("1 Idalp - ...").
          const r = (p.r || '').trim(), n = (p.n || '').trim();
          const num = r || (/^\d+[a-z]?$/i.test(n) ? n : (n.match(/^(\d+[a-z]?)\s/i) || [])[1] || '');
          let text = num;
          if (z >= 16 && n && n !== num) text = n.startsWith(num + ' ') || !num ? n : num + ' ' + n;
          if (text.length > 28) text = text.slice(0, 27) + '…';
          if (!text) return;
          const { p: q, len } = mid(P);
          if (done.some((d) => d.t === text && d.q.distanceTo(q) < 260)) return;
          const s = RUN[p.d] || { color: '#9aa4b1' };
          if (label(q.x, q.y, text, s.color, '#fff', '700 12px system-ui,sans-serif', 5, 40, len)) done.push({ t: text, q });
        });
      }
    },
  });

  function init() {
    if (map) { setTimeout(() => map.invalidateSize(), 0); return; }
    map = L.map('map', { zoomControl: false, preferCanvas: true, attributionControl: true });
    map.fitBounds([[46.935, 10.265], [47.02, 10.395]]); // the Ischgl–Samnaun ski area
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, maxNativeZoom: 18, attribution: 'Imagery © Esri',
    });
    const names = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 18 });
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, maxNativeZoom: 17, attribution: '© OpenTopoMap (CC-BY-SA)',
    });
    const satNames = L.layerGroup([sat, names]);
    // Winter (owner, 2026-12-30: snow cover, terrain that stands out): Copernicus Sentinel-2 on 6 Mar 2025 (full
    // snow, clear sky, 10 m), toned to keep detail in the snow and shaded with the terrain (AWS Terrain Tiles).
    // Built offline into tiles/winter z10-14 (see CLAUDE.md). Outside its box the summer imagery shows; past z14
    // it is upscaled.
    const esri = (url) => L.tileLayer(url, { maxZoom: 19, maxNativeZoom: 18 });
    const winter = L.layerGroup([
      esri(sat._url),
      L.tileLayer('tiles/winter/{z}/{x}/{y}.webp?v=2', {
        maxZoom: 19, minNativeZoom: 10, maxNativeZoom: 14, bounds: [[46.86, 10.08], [47.10, 10.44]],
        attribution: 'Winter: Copernicus Sentinel-2, Mar 2025',
      }),
      esri(names._url),
    ]).addTo(map);
    // Sharp relief on top (owner 2026-12-31: higher resolution; no free sharp winter photo exists, every Esri version is
    // summer): the Austrian 1 m laser-scan terrain shading (basemap.at, to z17) and the Swiss one (swisstopo
    // swissALTI3D) for Samnaun, multiplied over the imagery so ridges, gullies and pistes stay crisp at high zoom.
    map.createPane('relief'); const rp = map.getPane('relief'); rp.style.zIndex = 250; rp.style.mixBlendMode = 'multiply'; rp.style.pointerEvents = 'none';
    const relief = L.layerGroup([
      L.tileLayer('https://mapsneu.wien.gv.at/basemap/bmapgelaende/grau/google3857/{z}/{y}/{x}.jpeg', {
        pane: 'relief', maxZoom: 19, maxNativeZoom: 17, opacity: 0.55, attribution: 'Relief: <a href="https://basemap.at" target="_blank" rel="noopener">basemap.at</a>',
      }),
      L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissalti3d-reliefschattierung/default/current/3857/{z}/{x}/{y}.png', {
        pane: 'relief', maxZoom: 19, maxNativeZoom: 18, opacity: 0.55, bounds: [[46.85, 10.2], [47.0, 10.5]], attribution: '© swisstopo',
      }),
    ]);
    winter.addLayer(relief);
    const runs = L.layerGroup().addTo(map), lifts = L.layerGroup().addTo(map);
    L.control.layers({ 'Winter (snow)': winter, 'Summer satellite': satNames, Topo: topo }, { 'Ski runs': runs, Lifts: lifts }, { position: 'topright' }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OSM</a>');

    const renderer = L.canvas({ tolerance: 8 });
    map.createPane('me').style.zIndex = 650; // you, above runs and lifts
    IS.data.arena().then((a) => {
      // Black runs get a thin white edge so they show on dark rock and forest.
      const order = (p) => (p.d === 'freeride' ? 0 : p.d === 'easy' || p.d === 'novice' ? 1 : p.d === 'intermediate' ? 2 : 3);
      a.pistes.slice().sort((x, y) => order(x) - order(y)).forEach((p) => {
        const s = RUN[p.d] || { color: '#9aa4b1', name: 'Run' };
        const pop = '<b>' + (p.r ? 'Run ' + esc(p.r) : 'Run') + (p.n ? ' · ' + esc(p.n) : '') + '</b><br>' + s.name;
        if (p.a) { L.polygon(p.c, { renderer, stroke: false, fillColor: s.color, fillOpacity: 0.18 }).bindPopup(pop).addTo(runs); return; }
        if (s.color === '#111418') L.polyline(p.c, { renderer, color: '#fff', weight: 5.5, opacity: 0.7, interactive: false }).addTo(runs);
        L.polyline(p.c, { renderer, color: s.color, weight: 3.5, opacity: 0.95, dashArray: s.dash || null }).bindPopup(pop).addTo(runs);
      });
      a.lifts.forEach((l) => {
        const pop = '<b>' + esc(l.n || 'Lift') + '</b><br>' + (LIFT[l.k] || l.k);
        L.polyline(l.c, { renderer, color: '#111', weight: 5, opacity: 0.9, interactive: false }).addTo(lifts);
        L.polyline(l.c, { renderer, color: '#ffd23f', weight: 2.5, opacity: 1 }).bindPopup(pop).addTo(lifts);
        [l.c[0], l.c[l.c.length - 1]].forEach((c) => L.circleMarker(c, { renderer, radius: 3.5, color: '#111', weight: 1.5, fillColor: '#ffd23f', fillOpacity: 1 }).bindPopup(pop).addTo(lifts));
      });
      deco = new Deco(a); map.addLayer(deco);
      const sync = () => { deco.show.runs = map.hasLayer(runs); deco.show.lifts = map.hasLayer(lifts); deco.draw(); };
      map.on('overlayadd overlayremove', sync);
    });

    // Legend, bottom left; tap to fold.
    const legend = L.control({ position: 'bottomleft' });
    legend.onAdd = () => {
      const d = L.DomUtil.create('div', 'legend-box folded');
      const row = (sw, t) => '<div><span class="lg ' + sw + '"></span>' + t + '</div>';
      d.innerHTML = '<b class="lg-title">Key ▸</b><div class="lg-body">' + row('blue', 'Easy') + row('red', 'Intermediate') + row('black', 'Difficult') +
        row('route', 'Ski route') + row('lift', 'Lift') + row('me', 'You') + '</div>';
      L.DomEvent.disableClickPropagation(d);
      d.querySelector('.lg-title').onclick = () => { d.classList.toggle('folded'); d.querySelector('.lg-title').textContent = d.classList.contains('folded') ? 'Key ▸' : 'Key ▾'; };
      return d;
    };
    legend.addTo(map);

    // Locate button: centres on you when you are in the area, otherwise says how far you are.
    const loc = L.control({ position: 'bottomright' });
    loc.onAdd = () => {
      const b = L.DomUtil.create('button', 'locate'); b.type = 'button'; b.title = 'Where am I'; b.textContent = '◎';
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => { watch(); if (myPos) centreOnMe(); else note('Finding you…'); };
      return b;
    };
    loc.addTo(map);
    watch();
  }

  function watch() {
    if (watching || !navigator.geolocation) return;
    watching = true;
    navigator.geolocation.watchPosition((p) => {
      const first = !myPos;
      myPos = [p.coords.latitude, p.coords.longitude];
      if (!me) {
        meAcc = L.circle(myPos, { pane: 'me', renderer: L.svg({ pane: 'me' }), radius: p.coords.accuracy, color: '#4da3ff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
        me = L.circleMarker(myPos, { pane: 'me', renderer: L.svg({ pane: 'me' }), radius: 7, color: '#fff', weight: 2.5, fillColor: '#1a73e8', fillOpacity: 1 }).bindPopup('You are here').addTo(map);
      } else { me.setLatLng(myPos); meAcc.setLatLng(myPos).setRadius(p.coords.accuracy); }
      if (first && inArea()) centreOnMe();
    }, (err) => { watching = false; if (err.code === 1) note('Location is off for this app. Allow it in Settings → Privacy → Location.'); }, { enableHighAccuracy: true, maximumAge: 15000 });
  }
  function inArea() { return myPos && L.latLngBounds(IS.data.AREA).pad(0.3).contains(myPos); }
  function centreOnMe() {
    if (inArea()) map.flyTo(myPos, Math.max(map.getZoom(), 15), { duration: 0.8 });
    else note('You are ' + Math.round(map.distance(myPos, L.latLngBounds(IS.data.AREA).getCenter()) / 1000).toLocaleString() + ' km from Ischgl.');
  }
  let noteT = 0;
  function note(text) {
    let n = document.getElementById('map-note');
    if (!n) { n = document.createElement('div'); n.id = 'map-note'; document.getElementById('map-page').appendChild(n); }
    n.textContent = text; n.hidden = false;
    clearTimeout(noteT); noteT = setTimeout(() => { n.hidden = true; }, 3500);
  }

  IS.map = { init, get leaflet() { return map; } };
})();
