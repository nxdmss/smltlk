import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Reload the original URL (including a drink or schedule fragment).
export const reload = 'document.querySelector("a[data-retry]").onclick = e => { e.preventDefault(); location.reload(); };';
export const reloadHash = createHash("sha256").update(reload).digest("base64");

// Ship each worker in a single response. The fallback runs without an app
// bundle, fonts, cached account data or a second trip to the server.
export function workerSource(file) {
  return Buffer.from([
    `const reload = ${JSON.stringify(reload)}, reloadHash = "${reloadHash}";`,
    installNavigation.toString(),
    readFileSync(new URL(file, import.meta.url), "utf8"),
  ].join("\n"));
}

function installNavigation(path, name) {
  self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
  self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
  self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET" || request.mode !== "navigate") return;
    const url = new URL(request.url);
    if (url.origin === self.location.origin && url.pathname === path)
      event.respondWith(open(request));
  });

  async function open(request) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 750));
      if (request.signal?.aborted) break;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const response = await fetch(request, { cache: "no-store", signal: controller.signal });
        if (![502, 503, 504].includes(response.status)) return response;
        void response.body?.cancel().catch(() => {});
      } catch {
        // A dropped connection or a timeout is safe to retry for this GET.
      } finally {
        // Limit the wait for headers only. A large menu can stream slowly.
        clearTimeout(timer);
      }
    }

    return new Response(`<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
body{display:grid;place-items:center;min-height:100vh;min-height:100dvh;margin:0;background:#fff;color:#0b0c0d;font:16px/1.45 system-ui,sans-serif}
main{width:min(360px,88%)}
strong{color:#cb3508}
h1{font-size:28px;line-height:1.1;letter-spacing:-.04em;margin:20px 0 12px}
a{display:block;margin-top:24px;padding:14px;background:#fa4713;color:#0b0c0d;text-decoration:none;text-align:center;font-weight:700}
@media(prefers-color-scheme:dark){body{background:#101113;color:#e9eaec}strong{color:#ff8456}a{background:#ff7845}}
</style></head>
<body><main>
<strong>${name}</strong>
<h1>Не удалось открыть приложение</h1>
<p>Проверьте интернет или попробуйте ещё раз через минуту.</p>
<a data-retry href="${path}">Повторить</a>
</main><script>${reload}</script></body></html>`, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": `default-src 'none'; script-src 'sha256-${reloadHash}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
        "Referrer-Policy": "no-referrer",
      },
    });
  }
}
