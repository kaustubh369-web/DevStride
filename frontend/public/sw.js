// Network-only navigation. API responses and account data are never cached.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode !== 'navigate' ||
    url.origin !== self.location.origin ||
    url.pathname !== '/' ||
    event.request.method !== 'GET'
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DevStride offline</title><body style="background:#090f1c;color:white;font:1rem system-ui;padding:8vw"><main><h1>DevStride is offline</h1><p>Reconnect to load your workspace. Check your last save before continuing.</p><a style="color:#90c5ff" href="/">Try again</a></main></body></html>`,
          { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
        ),
    ),
  );
});
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('DevStride', {
      body: 'A reminder is ready. Open your inbox.',
      icon: '/icon-192.png',
      tag: 'devstride',
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#page=Inbox'));
});
