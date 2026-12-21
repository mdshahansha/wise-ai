/* Device alerts. Loaded by the generated service worker (see workbox.importScripts in vite.config.ts). */
self.addEventListener('push', (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch { /* show the generic alert */ }
  event.waitUntil(self.registration.showNotification(m.title || 'FlatMate', {
    body: m.body || 'You have an update.', tag: m.tag, icon: '/icon.svg', data: { path: safePath(m.path) },
  }));
});

/** Only ever opens a page of this app. */
function safePath(p) { return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? p : '/'; }

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.path);
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = open.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) { client.postMessage({ type: 'flatmate:open', path }); return client.focus(); }
    return self.clients.openWindow(path);
  })());
});
