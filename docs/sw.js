const cache = "fret-rush-v6";
const assets = [
  "./",
  "index.html",
  "style.css?v=6",
  "engine.js",
  "layout.js",
  "app.js?v=6",
  "icon.svg",
  "manifest.webmanifest",
];

self.oninstall = (event) =>
  event.waitUntil(
    (async () => {
      const store = await caches.open(cache);
      await store.addAll(
        assets.map(
          (path) =>
            new Request(new URL(path, self.location.href), { cache: "reload" }),
        ),
      );
      await self.skipWaiting();
    })(),
  );

self.onactivate = (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("fret-rush-") && key !== cache)
          .map((key) => caches.delete(key)),
      );
    })(),
  );

self.onfetch = (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    !request.url.startsWith(self.registration.scope)
  )
    return;
  event.respondWith(
    (async () => {
      const store = await caches.open(cache);
      const navigation = request.mode === "navigate";
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok) return response;
        if (response.status < 500) return response;
      } catch {
        // The installed version remains available offline.
      }
      return (
        (await store.match(navigation ? "./" : request)) || Response.error()
      );
    })(),
  );
};
