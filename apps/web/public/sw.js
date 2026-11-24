/**
 * Service Worker for ORDINO POS / AutoNex Restaurant OS
 *
 * Provides:
 * - App shell caching (stale-while-revalidate for UI assets and read APIs)
 * - Cache-first for offline fonts, icons and branding
 * - Offline navigation fallback
 * - Background Sync hook ('sync-outbox')
 */

const CACHE_VERSION = 'ordino-v2.0-pwa';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const DYNAMIC_CACHE = `${CACHE_VERSION}-dynamic`;

const PRECACHE_ASSETS = [
  '/',
  '/dashboard/pos',
  '/dashboard/floor',
  '/dashboard/tables',
  '/dashboard/waiter',
  '/dashboard/staff-order',
  '/dashboard/kds',
  '/dashboard/billing',
  '/dashboard/reservations',
  '/dashboard/menu',
  '/dashboard/customers',
  '/manifest.json',
  '/manifest.webmanifest',
  '/branding/ordino-favicon.png',
  '/branding/ordino-app-icon-light.png',
  '/branding/ordino-app-icon-dark.png',
  '/offline.html',
];

// Install: Pre-cache static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => {
        return cache.addAll(PRECACHE_ASSETS).catch((err) => {
          console.warn('[SW] Precache asset fetch issue:', err);
        });
      })
      .then(() => self.skipWaiting()),
  );
});

// Activate: Clean up older cache versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (key !== STATIC_CACHE && key !== DYNAMIC_CACHE) {
              return caches.delete(key);
            }
          }),
        );
      })
      .then(() => self.clients.claim()),
  );
});

// Fetch: Strategy dispatch
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle GET requests for caching
  if (request.method !== 'GET') {
    return;
  }

  // 1. Static Next.js chunks, fonts, icons -> Cache First, fallback to network
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/branding/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.woff2')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        return (
          cached ||
          fetch(request).then((networkRes) => {
            if (networkRes.status === 200) {
              const resClone = networkRes.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, resClone));
            }
            return networkRes;
          })
        );
      }),
    );
    return;
  }

  // 2. Read-only API calls (menus, tables, settings, bootstrap snapshot) -> Stale While Revalidate
  if (
    url.pathname.includes('/api/v1/menus') ||
    url.pathname.includes('/api/v1/tables') ||
    url.pathname.includes('/api/v1/sync/bootstrap') ||
    url.pathname.includes('/api/v1/printers')
  ) {
    event.respondWith(
      caches.open(DYNAMIC_CACHE).then((cache) => {
        return cache.match(request).then((cached) => {
          const fetchPromise = fetch(request)
            .then((networkRes) => {
              if (networkRes.status === 200) {
                cache.put(request, networkRes.clone());
              }
              return networkRes;
            })
            .catch(() => cached); // On network fail, return cached

          return cached || fetchPromise;
        });
      }),
    );
    return;
  }

  // 3. Page navigations -> Network First, fallback to Cache, fallback to /offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkRes) => {
          if (networkRes.status === 200) {
            const resClone = networkRes.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, resClone));
          }
          return networkRes;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offlinePage = await caches.match('/offline.html');
          return (
            offlinePage ||
            new Response('Offline - ORDINO Restaurant OS', {
              headers: { 'Content-Type': 'text/plain' },
            })
          );
        }),
    );
    return;
  }
});

// Background Sync Event
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-outbox') {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TRIGGER_OUTBOX_SYNC' });
        });
      }),
    );
  }
});
