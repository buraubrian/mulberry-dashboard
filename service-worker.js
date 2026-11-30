const cacheName = "money-dashboard-github-shell-v3";
const shell = ["index.html", "app.js", "github-config.js", "access.js?v=3", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png"];
const scope = new URL(self.registration.scope);
const shellUrls = shell.map(file => new URL(file, scope).href);
const startPage = shellUrls[0];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shellUrls)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys
      .filter(key => key.startsWith("money-dashboard-github-shell-") && key !== cacheName)
      .map(key => caches.delete(key)))),
    self.clients.claim()
  ]));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.mode === "navigate" && [startPage, scope.href].includes(request.url)) {
    event.respondWith(fetch(request).catch(() => caches.open(cacheName).then(cache => cache.match(startPage))));
  } else if (shellUrls.includes(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
