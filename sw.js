// Cycla — offline support.
// Navigations are network-first (revalidating, short timeout, cache
// fallback) so a new version reaches the home-screen app on the next
// launch instead of one launch later; offline launches use the cache.
// Other assets are cache-first with a background refresh. Bump CACHE
// whenever sw.js or the precache list changes; old caches are deleted
// on activation, and skipWaiting + clients.claim make the new worker
// take over immediately (the page reloads once on controllerchange).
const CACHE = 'cycla-v13';
const ASSETS = [
  './',
  './index.html',
  './online.js',
  './manifest.webmanifest',
  './cycla-icon.png',
  './cycla-icon-192.png',
  './cycla-icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(ASSETS.map(url =>
        // Bypass the HTTP cache so precaching never stores a stale page.
        fetch(url, { cache: 'reload' })
          .then(response => { if (response && response.ok) return cache.put(url, response); })
          .catch(() => {})
      )))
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

  if (request.mode === 'navigate') {
    // Network-first for the page itself: fresh HTML when online
    // (revalidated past the CDN/browser HTTP cache), cached game
    // when offline or when the network is too slow to wait for.
    const network = fetch(request.url, { cache: 'no-cache' })
      .then(async response => {
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await Promise.all([
            cache.put('./index.html', response.clone()),
            cache.put('./', response.clone())
          ]);
        }
        return response;
      });
    event.waitUntil(network.catch(() => {}));
    event.respondWith(
      Promise.race([
        network.catch(() => null),
        new Promise(resolve => setTimeout(() => resolve(null), 3000))
      ]).then(async response => {
        if (response) return response;
        const cached = await caches.match('./index.html');
        if (cached) return cached;
        return network;
      })
    );
    return;
  }

  const refresh = fetch(request, { cache: 'no-cache' })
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
      return refresh.then(response => response || Response.error());
    })
  );
});
