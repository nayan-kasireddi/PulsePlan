/* Pulse Plan service worker: only used for optional Web Push (closed-app reminders). */
self.addEventListener("push", (event) => {
  let data = { title: "Pulse Plan", body: "", tag: "pulseplan" };
  try { data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(`Pulse Plan · ${data.title}`, { body: data.body, tag: data.tag, silent: true }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/today"));
});
