const CACHE_NAME = "mbe-drill-v1";

const PRECACHE_URLS = [
  "./",
  "index.html",
  "manifest.json",
  "css/app.css",
  "js/app.js",
  "js/db.js",
  "js/selector.js",
  "js/stats.js",
  "js/taxonomy.js",
  "icons/icon-180.png",
  "icons/icon-512.png",
  "data/questions/civpro.json",
  "data/questions/conlaw.json",
  "data/questions/contracts.json",
  "data/questions/criminal.json",
  "data/questions/crimpro.json",
  "data/questions/evidence.json",
  "data/questions/realproperty.json",
  "data/questions/torts.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache-first for everything precached, falling back to network (and caching
// the result) for anything else same-origin. This app has no server API —
// all state lives in IndexedDB on-device — so cache-first is safe and keeps
// the app fully usable offline once installed.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
