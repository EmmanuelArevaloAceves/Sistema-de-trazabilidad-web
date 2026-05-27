const CACHE_VERSION = 'aycompro-mobile-v410-pwa-silent-poll';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const OFFLINE_URL = '/phone-dashboard.html?offline=1&v=410';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/phone-dashboard.html',
  '/phone-pos.html',
  '/phone-scanner.html',
  '/phone-factory.html',
  '/phone-gallery.html',
  '/phone-finanzas.html',
  '/phone-inventory-match.html',
  '/phone-settings.html',
  '/css/styles.css?v=380',
  '/js/api.js',
  '/js/auth-guard.js',
  '/js/theme.js',
  '/js/phone-common.js',
  '/js/phone-dashboard.js',
  '/js/phone-pos.js',
  '/js/phone-scanner.js',
  '/js/phone-factory.js',
  '/js/phone-factory-resend-modal.js',
  '/js/phone-gallery.js',
  '/js/phone-finanzas.js',
  '/js/phone-inventory-match.js',
  '/js/phone-settings.js',
  '/js/pwa-register.js?v=380',
  '/js/pwa-notifications.js?v=410',
  '/assets/logo.png',
  '/assets/favicon.png',
  '/assets/app-icon-192.png?v=380',
  '/assets/app-icon-512.png?v=380',
  '/assets/app-icon-180.png?v=380',
  '/assets/app-icon-maskable-192.png?v=380',
  '/assets/app-icon-maskable-512.png?v=380',
  '/manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => Promise.allSettled(CORE_ASSETS.map(url => cache.add(new Request(url, { cache: 'reload' })))))
      .catch(() => null)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('aycompro-mobile-') && !key.startsWith(CACHE_VERSION)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.pathname.startsWith('/api/') || url.pathname.includes('/uploads/')) {
    event.respondWith(fetch(req));
    return;
  }

  if (req.mode === 'navigate') {
    // Login y reset nunca deben servirse desde fallback/cache para evitar bucles de sesión.
    if (url.pathname === '/' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/reset-password.html')) {
      event.respondWith(fetch(req));
      return;
    }
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => caches.match(OFFLINE_URL).then(res => res || caches.match('/phone-dashboard.html')))
    );
    return;
  }

  event.respondWith(
    fetch(req, { cache: 'no-store' }).then(res => {
      const copy = res.clone();
      if (res.ok && url.origin === location.origin && /\.(css|js|png|jpg|jpeg|webp|svg|ico|webmanifest)$/.test(url.pathname)) {
        caches.open(STATIC_CACHE).then(cache => cache.put(req, copy)).catch(() => null);
      }
      return res;
    }).catch(() => caches.match(req))
  );
});


self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { title: 'Ay Compro', body: event.data ? event.data.text() : 'Nueva notificación' }; }
  const title = payload.title || 'Ay Compro';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/assets/app-icon-192.png?v=380',
    badge: '/assets/app-icon-maskable-192.png?v=380',
    image: payload.image || undefined,
    tag: payload.tag || payload.key || 'aycompro-notification',
    renotify: true,
    data: { url: payload.url || '/phone-dashboard.html', ...(payload.data || {}) }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/phone-dashboard.html';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        try {
          const url = new URL(client.url);
          if (url.pathname === targetUrl || url.pathname.endsWith(targetUrl.replace(/^\//,''))) {
            client.focus();
            return client.navigate ? client.navigate(targetUrl) : undefined;
          }
        } catch {}
      }
      return clients.openWindow(targetUrl);
    })
  );
});


self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
