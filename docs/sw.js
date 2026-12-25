const cache = "fret-rush-v2";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll([
          "./",
          "index.html",
          "style.css",
          "engine.js",
          "app.js",
          "icon.svg",
          "manifest.webmanifest",
        ]),
      ),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("fret-rush-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
self.onfetch = (e) =>
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
