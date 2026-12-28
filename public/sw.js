const OFFLINE_CACHE = "jw-ministry-offline-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(OFFLINE_CACHE).then((cache) => cache.add("/mobile-offline.html")));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("jw-ministry-offline-") && key !== OFFLINE_CACHE)
      .map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).origin !== self.location.origin) return;
  // Never cache authenticated pages or personal records.
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match("/mobile-offline.html")) || Response.error()
  ));
});
