// Sideline Dispatch app (alpha) service worker.
// It does not cache the site: every page and script always comes fresh from the network, so the app never
// runs an old version. Its only job is to show a friendly "you're offline" screen instead of an error.
const OFFLINE = "/offline.html";
const CACHE = "sd-offline-v1";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([OFFLINE, "/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;   // everything else goes straight to the network
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
