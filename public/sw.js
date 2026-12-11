// App shell cache only. API responses are never cached here; the app keeps its own labelled copy.
const CACHE = 'shell-v2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/render')) return;
  const page = e.request.mode === 'navigate';
  const store = (res) => {
    if (res.ok) caches.open(CACHE).then((c) => c.put(page ? '/' : e.request, res.clone()));
    return res.clone();
  };
  // Pages: network first so updates arrive. Hashed assets: cache first.
  e.respondWith(page
    ? fetch(e.request).then(store).catch(() => caches.match('/'))
    : caches.match(e.request).then((hit) => hit ?? fetch(e.request).then(store)));
});
