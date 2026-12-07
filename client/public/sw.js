const CACHE = 'nexus-shell-v5';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/app', '/index.html', '/manifest.webmanifest', '/ve-r-mobility.jpg', '/app-icon-192.png', '/app-icon-512.png'])));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('nexus-shell-') && key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (['/api','/uploads'].some(prefix => url.pathname === prefix || url.pathname.startsWith(prefix + '/'))) return;
  const navigation = event.request.mode === 'navigate';
  const staticAsset = url.pathname.startsWith('/assets/') || ['/manifest.webmanifest','/ve-r-mobility.jpg','/app-icon-192.png','/app-icon-512.png'].includes(url.pathname);
  // Never cache API responses, uploaded evidence, receipts or cross-origin requests.
  if (!navigation && !staticAsset) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok && (!navigation || response.headers.get('content-type')?.includes('text/html'))) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(navigation ? '/index.html' : event.request, copy)).catch(() => {}));
    }
    return response;
  }).catch(() => caches.match(navigation ? '/index.html' : event.request).then(response => response || Response.error())));
});
