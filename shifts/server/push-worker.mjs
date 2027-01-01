self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

// Let older Android browsers install the app. Always fetch pages from the server.
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.mode === "navigate" && request.method === "GET" && new URL(request.url).origin === self.location.origin)
    event.respondWith(fetch(request, { cache: "no-store" }));
});

const titles = {
  swap: "Вам предлагают обмен сменами",
  transfer: "Вам предлагают смену",
  swapped: "Обмен сменами состоялся",
  transferred: "Смена передана",
  accepted: "Смена принята",
  withdrawn: "Предложение отозвано",
  "swap-declined": "Обмен отклонён",
  "transfer-declined": "Передача смены отклонена",
  "swap-cancelled": "Обмен отменён",
  "transfer-cancelled": "Передача смены отменена",
  hours: "Учёт смены изменился",
  report: "Новая заявка",
  correction: "Заявка исправлена",
};

self.addEventListener("push", event => {
  let payload;
  try { payload = event.data?.json(); } catch {}
  const test = payload?.test === true;
  const day = /^\d{4}-\d\d-\d\d$/.test(payload?.day) ? payload.day : "";
  const kind = payload?.kind;
  const shop = Number.isInteger(payload?.shop) ? " · ST-" + (payload.shop + 1) : "";
  const title = test ? "Уведомления включены" : day ? "График изменился"
    : Object.hasOwn(titles, kind) ? titles[kind] + shop : "Новое уведомление";
  const body = test ? "Сюда будут приходить все ваши уведомления."
    : day ? (payload.mine ? "Изменения затронули ваши смены." : "Откройте график, чтобы увидеть изменения.")
    : kind === "swap" || kind === "transfer" ? "Откройте предложение, чтобы ответить."
    : "Подробности в уведомлениях Small Talk.";
  const notification = self.registration.showNotification(title, {
    body, icon: "/icon.png", lang: "ru",
    ...(day || test ? { tag: test ? "test" : "schedule", renotify: true } : {}),
    data: { day, inbox: !day },
  });
  const refresh = day && !test ? self.clients.matchAll({ type: "window" }).then(windows => {
    for (const client of windows) client.postMessage({ type: "schedule-changed" });
  }) : undefined;
  event.waitUntil(Promise.all([notification, refresh]));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const { day = "", inbox = false } = event.notification.data ?? {};
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === self.location.origin && url.pathname === "/";
    });
    if (existing) {
      try {
        if (!existing.focused) await existing.focus();
        existing.postMessage({ type: inbox ? "open-notices" : "open-schedule", day });
        return;
      } catch {}
    }
    const url = new URL(inbox ? "/#notifications" : "/#schedule", self.location.origin);
    if (day) url.searchParams.set("shiftDay", day);
    await self.clients.openWindow(url.href);
  })());
});
