// Deliberately no fetch handler. Never cache pages, staff data or sessions.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let payload;
  try { payload = event.data?.json(); } catch {}
  const test = payload?.test === true;
  const day = /^\d{4}-\d\d-\d\d$/.test(payload?.day) ? payload.day : "";
  event.waitUntil(self.registration.showNotification(test ? "Уведомления включены" : "График изменился", {
    body: test ? "Сюда будут приходить изменения графика." : "Проверьте смены в общем графике.",
    icon: "/icon.png", lang: "ru", tag: test ? "test" : "schedule", renotify: true,
    data: { day },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const day = event.notification.data?.day ?? "";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) {
      try {
        if (!existing.focused) await existing.focus();
        existing.postMessage({ type: "open-schedule", day });
        return;
      } catch {}
    }
    const url = new URL("/#schedule", self.location.origin);
    if (day) url.searchParams.set("shiftDay", day);
    await self.clients.openWindow(url.href);
  })());
});
