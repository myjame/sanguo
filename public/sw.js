/* The build fills the cache list and revision in dist/sw.js. */
const SHELL_ASSETS = /* @shell-assets */ [];
const REVISION = /* @shell-revision */ 'development';
const scope = new URL(self.registration.scope);
const cachePrefix = `qunxiong-zhi-shell-${scope.pathname}-`;
const cacheName = cachePrefix + REVISION;
const shellUrls = new Set(SHELL_ASSETS.map((path) => new URL(path, scope).href));
const indexUrl = new URL('index.html', scope);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...shellUrls].map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const replacedCaches = keys.filter((name) =>
      (name.startsWith(cachePrefix) && name !== cacheName)
      || (scope.pathname === '/' && name === 'qunxiong-zhi-shell-v1'));
    await Promise.all(replacedCaches.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;

  const isGameNavigation = request.mode === 'navigate'
    && (url.pathname === scope.pathname || url.pathname === indexUrl.pathname);
  const assetUrl = isGameNavigation ? indexUrl.href : url.href;
  if (!shellUrls.has(assetUrl)) return;

  if (!isGameNavigation) {
    event.respondWith((async () => {
      try {
        const cache = await caches.open(cacheName);
        return (await cache.match(assetUrl)) ?? fetch(request);
      } catch {
        return fetch(request);
      }
    })());
    return;
  }

  const cachePromise = caches.open(cacheName).catch(() => undefined);
  const offlineResponsePromise = cachePromise
    .then((cache) => cache?.match(assetUrl))
    .catch(() => undefined);
  const networkResponsePromise = fetch(request, { cache: 'no-cache' });
  event.waitUntil(networkResponsePromise.then((response) => {
    if (!response.ok) return;
    const responseCopy = response.clone();
    return cachePromise.then((cache) => cache?.put(assetUrl, responseCopy));
  }).catch(() => undefined));
  event.respondWith((async () => {
    try {
      const response = await networkResponsePromise;
      if (response.status >= 500) return await offlineResponsePromise ?? response;
      return response;
    } catch (error) {
      const offlineResponse = await offlineResponsePromise;
      if (offlineResponse) return offlineResponse;
      throw error;
    }
  })());
});
