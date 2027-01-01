if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/buy/sw.js", { scope: "/buy/", updateViaCache: "none" }).catch(() => {});
}

// Keep a direct drink link across sign-in, inside Buy's own install scope.
function reopenBuy() {
  if (/^#drink\/[a-z0-9-]+$/.test(location.hash)) location.reload();
  else location.replace("/buy/");
}

const form = document.getElementById("buy-access");
if (form) {
  const button = form.querySelector("button");
  const message = form.querySelector("[role=alert]");
  button.disabled = false;
  document.getElementById("buy-retry")?.remove();
  form.addEventListener("input", () => { message.hidden = true; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    const fields = new FormData(form);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    message.hidden = true;
    button.disabled = true;
    button.textContent = "Проверяем…";
    try {
      const response = await fetch("/api/buy-login", {
        method: "POST", cache: "no-store", credentials: "same-origin", signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: fields.get("pin"), password: fields.get("password").trim() }),
      });
      const data = await response.json();
      if (response.ok && data.ok) {
        form.reset();
        reopenBuy();
        return;
      }
      message.textContent = data.error || "Проверьте код и пароль.";
    } catch {
      message.textContent = "Нет ответа от сервера. Проверьте соединение и попробуйте снова.";
    } finally {
      clearTimeout(timer);
    }
    message.hidden = false;
    button.disabled = false;
    button.textContent = "Войти";
  });
}

// A restored tab must respect sign-out on another tab or password rotation.
async function checkSession() {
  if (document.hidden) return;
  try {
    const response = await fetch("/buy/", { method: "HEAD", cache: "no-store" });
    const access = response.headers.get("X-Buy-Access");
    if (access && access !== (form ? "login" : "menu")) reopenBuy();
  } catch { /* Recheck when connectivity returns. */ }
}
window.addEventListener("pageshow", event => { if (event.persisted) void checkSession(); });
window.addEventListener("online", checkSession);
document.addEventListener("visibilitychange", checkSession);
