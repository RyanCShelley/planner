// Helm Service Worker — handles Desktop & Mobile PWA Web Push notifications.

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
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
