// Lightweight network-first service worker for PWA / TWA installability
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Always let browser fetch fresh assets so Vercel updates apply immediately
});
