// Lightweight network-first service worker for PWA / TWA installability & Web Push
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>CHAOS — Reconnecting</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#101014;color:#f5f5f7;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
    .card{max-width:360px;background:#19191f;border:1px solid #292733;border-radius:16px;padding:28px}
    h1{margin:0 0 8px;font-size:20px;color:#FF6548}
    p{margin:0 0 18px;font-size:14px;color:#a0a0b0;line-height:1.5}
    button{background:#FF6548;color:#101014;border:none;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>Reconnecting to CHAOS...</h1>
    <p>Looks like your connection dropped. We'll automatically reload as soon as you're back online.</p>
    <button onclick="location.reload()">Retry Now</button>
  </div>
  <script>
    window.addEventListener('online', () => location.reload());
    setInterval(() => { if (navigator.onLine) location.reload(); }, 4000);
  </script>
</body>
</html>`;

self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      )
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {
    title: 'CHAOS',
    body: 'You have a new invite!',
    url: '/profile',
    tag: 'chaos-notification',
  };
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'chaos-notification',
      data: { url: data.url || '/profile' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || '/';
  let parsed;
  try {
    parsed = new URL(rawUrl, self.location.origin);
  } catch {
    parsed = new URL('/', self.location.origin);
  }
  const fullUrl =
    parsed.origin === self.location.origin ? parsed.href : `${self.location.origin}/`;

  event.waitUntil(
    (async () => {
      const clientsArr = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      // Prefer a visible/standalone app window matching our origin
      const sameOrigin = clientsArr.filter((c) => c.url.startsWith(self.location.origin));
      const preferred =
        sameOrigin.find((c) => c.focused || c.visibilityState === 'visible') || sameOrigin[0];

      if (preferred && 'focus' in preferred) {
        await preferred.focus();
        if ('navigate' in preferred && preferred.url !== fullUrl) {
          try {
            await preferred.navigate(fullUrl);
          } catch {
            // ignore navigation rejection
          }
        }
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(fullUrl);
      }
    })()
  );
});
