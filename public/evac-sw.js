// NUKE AEGIS — offline support for the integrated screen (/monitor, evacuation module) and /evacuation. Network-first for the page, cache-first for built assets,
// so the page shell, the saved last result (localStorage) and the indoor guidance open without a connection.
// API responses are never cached here (they contain no stored location, but stale routes must not be served silently).
const CACHE = 'nuke-aegis-evac-v2';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/monitor']).catch(() => {}))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nuke-aegis-evac-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })));
    return;
  }
  if (e.request.mode === 'navigate' && (u.pathname === '/monitor' || u.pathname.startsWith('/evacuation'))) {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('/monitor', cp)); } return r; })
      .catch(() => caches.match('/monitor')));
  }
});
