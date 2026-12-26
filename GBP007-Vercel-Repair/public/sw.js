// GBP007 v6 public PWA service worker.
// Serves fresh public shell & approved static assets only.
// Strictly never caches /api, /admin, /verify, /darbar/display, auth, tokens, or citizen files.

const CACHE_KEY = 'gbp-public-v8';
const PRECACHE_URLS = [
  './',
  './index.html',
  './gbp/portrait.png',
  './gbp/lotus.svg',
  './gbp/Eczar-Bold.ttf',
  './gbp/NotoSansDevanagari-Bold.ttf',
  './gbp/icon-192.png',
  './gbp/icon-512.png',
  './gbp/maskable-512.png',
  './gbp/apple-touch-icon.png',
  './gbp/manifest.webmanifest',
];

function isCacheablePublicPath(pathname) {
  if (/^\/(api|admin|staff|auth|login|signin|booking|bookings|verify|darbar\/display|qr|token|assets\/aistudio)(\/|$)/i.test(pathname)) {
    return false;
  }
  return (
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/home.html' ||
    /^\/gbp\/[^/]+$/.test(pathname) ||
    /^\/assets\/[^/]+\.(js|css|woff2?|ttf|png|webp|svg|ico)$/i.test(pathname)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_KEY).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('gbp-public-') && k !== CACHE_KEY)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!isCacheablePublicPath(url.pathname)) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(CACHE_KEY).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && !response.redirected) {
          const copy = response.clone();
          caches.open(CACHE_KEY).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
