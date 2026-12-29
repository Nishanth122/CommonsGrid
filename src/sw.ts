/// <reference lib="webworker" />

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision?: string | null }>;
};

// Bumped cache version automatically purges stale v1 mobile shells on update
const APP_CACHE = 'commonsgrid-app-shell-v11';
const OSM_TILE_CACHE = 'commonsgrid-osm-tiles-v1';
const GOVT_ALERTS_CACHE = 'commonsgrid-govt-alerts-v1';

const PRECACHE_URLS = (self.__WB_MANIFEST || []).map((entry) =>
  typeof entry === 'string' ? entry : entry.url
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then(async (cache) => {
      const urls = Array.from(new Set(['/', '/index.html', '/ping.json', ...PRECACHE_URLS]));
      await Promise.allSettled(urls.map((u) => cache.add(u)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== OSM_TILE_CACHE && k !== GOVT_ALERTS_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache network latency probe
  if (url.pathname === '/ping.json') {
    return;
  }

  // 1. OpenStreetMap Tiles -> CacheFirst (serves downloaded offline maps with zero internet)
  if (/^[abc]\.tile\.openstreetmap\.org$/i.test(url.hostname)) {
    event.respondWith(
      caches.open(OSM_TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const networkRes = await fetch(request);
          if (networkRes.ok) {
            cache.put(request, networkRes.clone());
          }
          return networkRes;
        } catch {
          return new Response('', { status: 503, statusText: 'Offline tile not cached' });
        }
      })
    );
    return;
  }

  // 2. Govt Disaster Alerts Proxy -> NetworkFirst with cache fallback
  if (url.pathname.startsWith('/api/govt-alerts')) {
    event.respondWith(
      caches.open(GOVT_ALERTS_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(request);
          if (networkRes.ok) cache.put(request, networkRes.clone());
          return networkRes;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(JSON.stringify({ ok: false, offline: true, alerts: [] }), {
            headers: { 'Content-Type': 'application/json' },
          });
        }
      })
    );
    return;
  }

  // 3. Same-origin HTML navigation -> NetworkFirst (always gets latest deployed UI online, falls back to cache offline)
  if (url.origin === self.location.origin && request.mode === 'navigate') {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(request, { cache: 'no-cache' });
          if (networkRes.ok) {
            cache.put('/index.html', networkRes.clone());
          }
          return networkRes;
        } catch {
          const cached = (await cache.match('/index.html')) || (await caches.match('/index.html'));
          return cached || new Response('Offline', { status: 503 });
        }
      })
    );
    return;
  }

  // 4. Same-origin hashed static assets -> CacheFirst with network fill
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        try {
          const networkRes = await fetch(request);
          if (networkRes.ok) {
            const cache = await caches.open(APP_CACHE);
            cache.put(request, networkRes.clone());
          }
          return networkRes;
        } catch {
          return new Response('Offline', { status: 503 });
        }
      })
    );
  }
});
