// Helm Service Worker — handles Desktop & Mobile PWA Web Push notifications.

// Nothing is cached here, so a new version can take over at once.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || "helm.";
  const options = {
    body: data.body || "Small course corrections. A life on purpose.",
    icon: "/brand/helm-logo.png",
    badge: "/brand/helm-mark.png",
    data: { url: data.url || "/actions" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/actions";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      // Coming back after a while opens Today; tell the app this tap chose its own page (components/return-to-today.tsx).
      for (const client of windowClients) client.postMessage({ type: "helm:notification", url: targetUrl });
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
