const CACHE_NAME = 'mailroom-shell-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('mailroom-') &&
              key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Never cache API requests
  if (url.pathname.startsWith('/api/')) return;

  // Never cache Next.js server component requests
  if (
    request.headers.has('RSC') ||
    url.searchParams.has('_rsc')
  ) {
    return;
  }

  // Always load pages directly from the network
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            'You are offline. Reconnect to open this page. Keep an already-open mailroom tab available for offline submissions.',
            {
              status: 503,
              headers: {
                'Content-Type': 'text/plain; charset=utf-8',
              },
            }
          )
      )
    );

    return;
  }

  // Cache only versioned Next.js static assets
  if (!url.pathname.startsWith('/_next/static/')) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        const response = await fetch(request);

        if (response.ok) {
          await cache.put(request, response.clone());
        }

        return response;
      } catch {
        const cached = await cache.match(request);

        return cached || Response.error();
      }
    })()
  );
});