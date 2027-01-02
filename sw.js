/* 모카 갤러리 PWA — Service Worker (app shell only; media and Drive API are never cached here)
 * v2.0.0: network-first shell + one-tap update flow — a newly installed worker WAITS until the page's update
 * banner button posts SKIP_WAITING (no abrupt auto swap), then clients.claim() and one guarded reload. */
const VERSION = 'mg-pwa-v2.0.0';
const SHELL = ['./', './index.html', './app.css?v=2.0.0&b=1', './app.js?v=2.0.0&b=1', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    try { self.skipWaiting(); } catch (_) {}
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(SHELL.map(async (rel) => {
      try {
        const url = new URL(rel, self.registration.scope).toString();
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res);
      } catch (_) {}
    }));
    // v2.0: do NOT skipWaiting here — the waiting worker is applied only when the user taps the update banner
    // (or the page decides it is a safe moment). First installs activate immediately on their own.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION && k.indexOf('mg-pwa-') === 0).map((k) => caches.delete(k)));
    } catch (_) {}
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  // Never touch Google APIs / thumbnails / GIS
  if (url.origin !== self.location.origin) return;
  // Local fallback index (data/): app caches chunks in IndexedDB; don't double-cache here
  if (url.pathname.indexOf('/data/') >= 0) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const indexUrl = new URL('./index.html', self.registration.scope).toString();
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          try { const c = await caches.open(VERSION); await c.put(indexUrl, fresh.clone()); } catch (_) {}
        }
        return fresh;
      } catch (_) {
        const cached = await caches.match(indexUrl) || await caches.match(req);
        return cached || new Response('<!doctype html><meta charset="utf-8"><title>오프라인</title><p style="color:#fff;background:#000;font-family:sans-serif;padding:24px">오프라인 상태예요. 인터넷에 연결되면 다시 열려요.</p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const fresh = await fetch(req, { cache: 'no-store' });
      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    } catch (_) {
      const cached = await cache.match(req);
      return cached || new Response('', { status: 504 });
    }
  })());
});
