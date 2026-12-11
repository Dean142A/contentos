// App shell cache only. API responses are never cached here; the app keeps its own labelled copy.
const CACHE = 'shell-v3';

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

// Pushes arrive empty; the text is fetched here, so it never passes through the push service.
self.addEventListener('push', (e) => {
  e.waitUntil(fetch('/api/notice')
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => ({ title: 'ContentOS', body: 'Open the app for an update.' }))
    .then((n) => self.registration.showNotification(n.title, { body: n.body, icon: '/icon-192.png', badge: '/icon-192.png' })));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('/'))));
});
