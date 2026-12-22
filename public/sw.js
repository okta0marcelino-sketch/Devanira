const cacheName = "devanira-ui-v5";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(["/", "/favicon.svg"])),
  ),
);
self.addEventListener("activate", (event) =>
  // Old versions of the interface are not kept.
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith("devanira-ui-") && n !== cacheName)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (
    u.origin !== location.origin ||
    event.request.method !== "GET" ||
    (!u.pathname.startsWith("/_next/static/") &&
      !["/", "/favicon.svg"].includes(u.pathname)) ||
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
// Push payloads hold counts and a task ID only. Clicking opens that task.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {}
  const title =
    typeof data.title === "string" ? data.title.slice(0, 80) : "Devanira";
  const task =
    typeof data.task === "string" && /^[a-f0-9-]{36}$/.test(data.task)
      ? data.task
      : "";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body.slice(0, 160) : "",
      icon: "/icon-192.png",
      badge: "/mono.png",
      tag:
        data.kind === "staff"
          ? "devanira-" + task
          : data.kind === "recap"
            ? "devanira-recap"
            : "devanira-brief",
      renotify: true,
      data: { url: task ? "/#tasks/" + task : "/" },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find(
          (w) => new URL(w.url).origin === self.location.origin,
        );
        if (open) return open.navigate(target.href).then((w) => w?.focus());
        return self.clients.openWindow(target.href);
      }),
  );
});
