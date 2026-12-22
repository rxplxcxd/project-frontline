/* PROJECT: FRONTLINE service worker – offline play after the first visit.
 * Navigation: network first (so updates arrive), cache fallback.
 * Everything else same-origin (hashed JS/CSS, GLB, WASM): cache first.
 * The cache name carries the build id (?v=...) so every deploy starts clean.
 * Library models (assets/lib, more than 200 MB in all) go to their own cache: their addresses carry
 * the file's hash, so they survive deploys, and only the most recently fetched ones are kept. */
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = 'frontline-' + VERSION;
const LIB_CACHE = 'frontline-lib';
const LIB_MAX = 420; // about 60 MB

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './favicon.ico', './icons/icon-192.png', './brand/frontline-banner-transparent-1280.webp']).catch(() => undefined)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('frontline-') && k !== CACHE && k !== LIB_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }
  if (url.pathname.includes('/assets/lib/')) {
    e.respondWith(
      caches.open(LIB_CACHE).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok && res.type === 'basic') {
                const copy = res.clone();
                e.waitUntil(
                  c
                    .put(req, copy)
                    .then(() => c.keys())
                    .then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - LIB_MAX)).map((k) => c.delete(k))))
                    .catch(() => undefined),
                );
              }
              return res;
            }),
        ),
      ),
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
