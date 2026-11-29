const CACHE_VERSION = 'streakkeeper-offline-v1';
const APP_SHELL_URLS = [
  '/',
  '/home',
  '/habits',
  '/journals',
  '/groups',
  '/analytics',
  '/leaderboard',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache Next.js HMR or auth/health endpoints
  if (
    url.pathname.startsWith('/_next/webpack-hmr') ||
    url.pathname.startsWith('/api/auth/') ||
    url.pathname === '/api/health'
  ) {
    return;
  }

  // Network-first with cache fallback so fresh data/builds always load online,
  // while previously visited pages, static bundles, images, and API reads work offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => {
            cache.put(request, copy).catch(() => {});
          });
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        // If navigating to an app route offline without a route-specific cache entry, fall back to /home
        if (request.mode === 'navigate') {
          const homeCached = await caches.match('/home');
          if (homeCached) return homeCached;
          const rootCached = await caches.match('/');
          if (rootCached) return rootCached;
        }

        return new Response(
          JSON.stringify({
            error: { code: 'OFFLINE', message: 'You are currently offline.' },
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      })
  );
});
