const cacheName = "devanira-ui-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(["/", "/fox.svg", "/mark.svg"])),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (
    u.origin !== location.origin ||
    event.request.method !== "GET" ||
    (!u.pathname.startsWith("/_next/static/") &&
      !["/", "/fox.svg", "/mark.svg"].includes(u.pathname)) ||
    u.search
  )
    return;
  event.respondWith(
    fetch(event.request)
      .then((r) => {
        if (r.ok) {
          const copy = r.clone();
          caches
            .open(cacheName)
            .then((cache) => cache.put(event.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(event.request)),
  );
});
self.addEventListener("message", (event) => {
  const paths = event.data?.assets;
  if (!Array.isArray(paths)) return;
  const urls = paths.slice(0, 100).filter((value) => {
    const url = new URL(value, self.location.origin);
    return (
      url.origin === location.origin &&
      url.pathname.startsWith("/_next/static/") &&
      !url.search
    );
  });
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll([...new Set(urls)])),
  );
});
