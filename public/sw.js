// Adapted GBP007 public PWA service worker for Vite build output.
// Serves fresh public shell & versioned approved static assets with offline fallback.
// Never caches APIs, auth, tokens, QR codes, bookings, or staff/admin requests.

const CACHE_KEY = 'gbp-public-v5';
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
  // Explicitly reject private, API, auth, booking, QR, token, or admin paths
  if (/^\/(api|admin|staff|auth|login|signin|booking|bookings|qr|token|assets\/aistudio)(\/|$)/i.test(pathname)) {
    return false;
  }
  // Allow public root shell, /gbp/* static assets, and Vite built static JS/CSS/font assets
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

  // Network-first for HTML navigations so fresh shells always load when online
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

  // Network-first with cache fallback for approved static public assets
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
