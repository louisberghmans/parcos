const CACHE = "parcos-shell-v18";
const SHELL = ["/", "/styles.css", "/app.js", "/app/navigation.js", "/app/tasks/task-group.js", "/icon.svg", "/manifest.webmanifest",
  "/app/agriculture/catalogue.js", "/app/agriculture/forms.js", "/app/agriculture/workspaces.js", "/app/agriculture/agriculture.css",
  "/app/agriculture/garden.js", "/app/agriculture/cultivation.js", "/app/agriculture/labels.js",
  "/app/agriculture/operations.js", "/app/agriculture/suppliers.js",
  "/app/recipes/index.js", "/app/recipes/mount.js", "/app/recipes/recipe-model.js", "/app/recipes/recipe-browse.js",
  "/app/recipes/recipe-detail.js", "/app/recipes/recipe-contribute.js", "/app/recipes/recipe-review.js", "/app/recipes/recipes.css"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/media/")) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok && ["document", "script", "style", "manifest"].includes(event.request.destination)) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request).then((cached) => cached || caches.match("/"))));
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = {};
  }
  event.waitUntil(self.registration.showNotification(payload.title || "ParcOS", {
    body: payload.body || "ParcOS",
    icon: "/icon.svg",
    data: { url: payload.url || "/" },
    tag: "parcos-daily-summary",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(target);
      return existing.focus();
    }
    return clients.openWindow(target);
  }));
});
