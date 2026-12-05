// Offline cache: app shell + corpus data, stale-while-revalidate.
const CACHE = 'td-v3';
const scopeBase = () => new URL('./', self.registration.scope).href;
self.addEventListener('install', (e) => {
  const base = scopeBase();
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll([base, `${base}data/meta.json`, `${base}data/core.json`]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const dataPrefix = new URL('data/', scopeBase()).pathname;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: url.pathname.startsWith(dataPrefix) });
      const net = fetch(e.request).then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }),
  );
});
