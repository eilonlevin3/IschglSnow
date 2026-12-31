/* Network-first app shell so updates show at once; the cached copy when offline.
 * Snow answers are kept by the app in localStorage. Same-origin files (incl. the winter tiles, about 2 MB) are
 * cached as they load, so the winter map works offline where it was seen; Esri/Topo tiles are not cached. */
const CACHE = 'ischgl-v7';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/data.js', 'js/map.js', 'js/snow.js', 'js/app.js', 'data/arena.json', 'data/contours.json', 'data/poi.json', 'data/past.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
