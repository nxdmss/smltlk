import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Runs before the large stylesheet and the app. It must also work on the
// worker's error page, with no external resources or storage available.
function openingRecovery() {
  const link = document.querySelector("a[data-retry]");
  link.onclick = event => {
    event.preventDefault();
    location.reload();
  };
  if (link.id === "buy-retry") return; // Never reload a form being filled in.

  const root = document.getElementById("root");
  const waiting = () => !root || !root.hasChildNodes();
  const opening = document.getElementById("opening");
  function slow() {
    if (!opening || !waiting()) return;
    opening.dataset.slow = "";
    opening.querySelector("span").textContent = "Загрузка задерживается";
  }
  if (opening) {
    setTimeout(slow, 7000);
    // Retry a failed *download* once, with a different module URL. Never
    // start a second copy if a module is still executing or the UI mounted.
    document.addEventListener("error", event => {
      if (!event.target.matches?.("script[data-entry]") || !waiting()) return;
      slow();
      setTimeout(() => {
        if (!waiting()) return;
        const script = document.createElement("script");
        script.type = "module";
        script.src = event.target.src + "&retry=1";
        document.head.append(script);
      }, 1000);
    }, true);
  }
  window.addEventListener("online", () => {
    if (waiting()) location.reload();
  });
}

export const reload = "(" + openingRecovery.toString() + ")();";
export const reloadHash = createHash("sha256").update(reload).digest("base64");

export function workerSource(file, assets) {
  const integrity = bytes => "sha256-" + createHash("sha256").update(bytes).digest("base64");
  const shell = assets ? {
    revision: createHash("sha256").update(assets.home).digest("hex"),
    entry: assets.entry,
    integrity: [integrity(assets.home), integrity(assets.script)],
  } : null;
  return Buffer.from([
    "const shell = " + JSON.stringify(shell) + ";",
    "const reload = " + JSON.stringify(reload) + ", reloadHash = " + JSON.stringify(reloadHash) + ";",
    installNavigation.toString(),
    readFileSync(new URL(file, import.meta.url), "utf8"),
  ].join("\n"));
}

function installNavigation(path, name) {
  // Buy is access-controlled even for navigations. Only the two public
  // schedule assets are eligible, never an actual user's request or URL.
  const prefix = "st-shifts-shell-";
  const version = shell && prefix + shell.revision;
  let saving;
  function save() {
    if (!saving) saving = download().finally(() => { saving = undefined; });
    return saving;
  }
  async function download() {
    const cache = await self.caches.open(version);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      // addAll commits atomically. A truncated file, deployment in progress
      // or a redirect must not replace a working pair of files.
      await cache.addAll([path, shell.entry].map((url, i) =>
        new Request(new URL(url, self.location.origin), {
          credentials: "omit", cache: "no-store", redirect: "error",
          integrity: shell.integrity[i], signal: controller.signal,
        })
      ));
    } finally {
      clearTimeout(timer);
    }
  }
  async function install() {
    if (shell) {
      try {
        await save();
      } catch (error) {
        // Keep the previous working build on failed update. A first install
        // without storage can still handle push and bounded network reads.
        let names = [];
        try { names = await self.caches.keys(); } catch { /* No storage. */ }
        if (self.registration.active && names.some(key => key.startsWith(prefix) && key !== version))
          throw error;
      }
    }
    await self.skipWaiting();
  }
  async function activate() {
    await self.clients.claim();
    if (!shell) return;
    try {
      const names = await self.caches.keys();
      await Promise.all(names.filter(key => key.startsWith(prefix) && key !== version)
        .map(key => self.caches.delete(key)));
    } catch { /* Storage may be disabled or evicted. */ }
  }
  self.addEventListener("install", event => event.waitUntil(install()));
  self.addEventListener("activate", event => event.waitUntil(activate()));

  async function cached(url) {
    let timer;
    try {
      return await Promise.race([
        self.caches.match(url, { cacheName: version }),
        new Promise(resolve => { timer = setTimeout(resolve, 1200); }),
      ]);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }
  self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (request.mode === "navigate" && url.pathname === path) {
      if (!shell) return event.respondWith(open(request));
      const page = cached(path);
      event.respondWith(page.then(response => response || open(request)));
      // Repopulate after iOS storage eviction without delaying navigation.
      event.waitUntil(page.then(response => response || save()).catch(() => {}));
    } else if (shell && request.destination === "script" && url.pathname + url.search === shell.entry) {
      event.respondWith(cached(shell.entry).then(response => response || fetch(request)));
    }
  });

  // Even a 200 response may end partway through the head or stall after
  // headers. Read up to a usable opening screen before handing off to the
  // browser. Buy's large private menu can keep streaming after that point.
  async function readable(response) {
    if ([204, 206, 408, 500, 502, 503, 504].includes(response.status)) throw Error("Unavailable");
    if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html"))
      return response;
    const reader = response.clone().body.getReader();
    const decoder = new TextDecoder();
    let prefix = "";
    try {
      while (prefix.length < 32768) {
        const { done, value } = await reader.read();
        if (done) break;
        prefix += decoder.decode(value, { stream: true });
        if (prefix.includes("data-retry") && prefix.includes("</script>", prefix.indexOf("data-retry")))
          return response;
      }
      throw Error("Incomplete start page");
    } finally {
      void reader.cancel().catch(() => {});
    }
  }

  async function open(request) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 450));
      if (request.signal?.aborted) break;
      const controller = new AbortController();
      let timer;
      try {
        return await Promise.race([
          fetch(request, { cache: "no-store", signal: controller.signal }).then(readable),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error("Start timeout")), 4000);
          }),
        ]);
      } catch {
        controller.abort();
      } finally {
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
