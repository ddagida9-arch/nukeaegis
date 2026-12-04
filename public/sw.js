// NUKE AEGIS — site-wide service worker for the installed web app (scope "/").
// /monitor and /evacuation keep their own, more specific worker (evac-sw.js); the browser uses the most specific scope,
// so this worker never handles those pages.
// - Pages: network first; when offline, the last copy of that page, otherwise /offline.html.
// - Built assets (/_next/static, /icons): cache first (file names are content-hashed / versioned).
// - Never cached: /api/* (live data must not be served stale), /cesium/* (large; served with long HTTP cache already),
//   map tiles and anything from other origins.
const VERSION = 'v6';
const CACHE = `nuke-aegis-app-${VERSION}`;
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/icons/icon-192.png', '/icons/icon.svg'];
// safety pages that must open without a connection (added one by one: a missing page must not break install;
// the static edition serves them with a trailing slash)
const SAFETY_PAGES = ['/now', '/prepare', '/card', '/training', '/safe72', '/safe72/library', '/safe72/my', '/safe72/nuclear'];
const PAGE_LIMIT = 20;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async (c) => {
        await c.addAll(PRECACHE);
        await Promise.all(SAFETY_PAGES.map(async (p) => {
          for (const u of [p, p + '/']) {
            try {
              const r = await fetch(u, { redirect: 'follow' });
              if (r.ok && r.type === 'basic') { await c.put(self.location.origin + p, r.clone()); await c.put(self.location.origin + p + '/', r); return; }
            } catch { /* offline during install: cached on first visit instead */ }
          }
        }));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('nuke-aegis-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = (await cache.keys()).filter((r) => r.headers.get('x-sw-page') === '1' || new URL(r.url).pathname.indexOf('.') < 0);
  for (const k of keys.slice(0, Math.max(0, keys.length - PAGE_LIMIT))) await cache.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/cesium/')) return;

  if (u.pathname.startsWith('/_next/static/') || u.pathname.startsWith('/icons/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((r) => {
        if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); }
        return r;
      })),
    );
    return;
  }

  if (req.mode === 'navigate') {
    const key = u.origin + u.pathname;   // one copy per page, query ignored
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok && !r.redirected && r.type === 'basic') {
            const cp = r.clone();
            caches.open(CACHE).then((c) => c.put(key, cp).then(() => trim(c)));
          }
          return r;
        })
        .catch(async () => (await caches.match(key)) || (await caches.match(OFFLINE)) || Response.error()),
    );
  }
});

// ---- official disaster messages (Web Push). The payload comes from our server and always carries source + issue time.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'NUKE AEGIS', body: e.data ? e.data.text() : '' }; }
  const when = d.issued_at ? new Date(d.issued_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  const meta = [d.area, when ? `발송 ${when}` : null, d.source ? `출처 ${d.source}` : null].filter(Boolean).join(' · ');
  e.waitUntil(self.registration.showNotification(d.title || 'NUKE AEGIS', {
    body: [d.body, meta].filter(Boolean).join('\n'),
    tag: d.tag || 'aegis-alert',
    icon: '/icons/icon-192.png',
    badge: '/icons/favicon-32.png',
    lang: 'ko',
    requireInteraction: !!d.official,
    data: { url: d.url || '/alerts' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/alerts', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (w.url.startsWith(self.location.origin) && 'focus' in w) { w.navigate(url); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
