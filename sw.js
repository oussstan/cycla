// Cycla — offline support.
// Cache-first with a background refresh (stale-while-revalidate): the game
// opens instantly from cache, even with no connection, and whenever the
// device is online the freshest files are fetched in the background so the
// next launch runs the latest version. Bump CACHE when the precache list
// itself changes; old caches are deleted on activation.
const CACHE = 'cycla-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './cycla-icon.png',
  './cycla-icon-192.png',
  './cycla-icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const refresh = fetch(request)
    .then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => null);
  // Keep the worker alive until the background refresh settles.
  event.waitUntil(refresh);

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return refresh.then(response => {
        if (response) return response;
        // Offline and nothing cached for this URL: fall back to the game.
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
