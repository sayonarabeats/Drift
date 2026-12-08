// Drift Radio serviceworker: app-shell offline beschikbaar, API-verkeer altijd live.
const VERSION = 'drift-v1.1.1';
const SHELL = [
  './', './index.html', './manifest.json', './css/app.css',
  './js/main.js', './js/util.js', './js/storage.js', './js/net.js', './js/filters.js',
  './js/catalog.js', './js/engine.js', './js/player.js',
  './js/sources/lastfm.js', './js/sources/deezer.js', './js/sources/itunes.js', './js/sources/musicbrainz.js',
  './js/output/playlist.js', './js/output/links.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API's, previews en hoezen: niet onderscheppen

  // Stale-while-revalidate voor de eigen bestanden.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (hit) return hit;
      const res = await net;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return new Response('', { status: 504 });
    })
  );
});
