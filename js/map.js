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

  let map = null, me = null, meAcc = null, myPos = null, watching = false;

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

  IS.map = { init };
})();
