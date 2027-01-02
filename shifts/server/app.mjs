import http from "node:http";
import { isIP } from "node:net";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  store,
  Refused,
  LOCAL,
  PUBLIC,
  DOMAIN,
  digest,
  sessionSeconds,
} from "./store.mjs";
import { Invalid } from "./domain.mjs";
import { relayReady } from "./web-push.mjs";
import { serveBuy } from "./buy.mjs";
import { reloadHash, workerSource } from "./navigation.mjs";
import { encoded, pageHtml, sendEncoded, sendView } from "./pages.mjs";

const cookieName = (secure, buy) => {
  const app = buy ? "buy" : "shifts";
  return secure ? "__Host-st-" + app : "st-" + app + "-local";
};
function browserSession(req, secure, buy = false) {
  const name = cookieName(secure, buy) + "=";
  const token = (req.headers.cookie || "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(name))
    ?.slice(name.length);
  return /^[\w-]{43}$/.test(token || "") ? token : "";
}
function setSession(res, secure, value, buy = false) {
  const attributes = secure ? "Path=/; Secure" : buy ? "Path=/" : "Path=/api";
  res.setHeader(
    "Set-Cookie",
    cookieName(secure, buy) +
      "=" +
      value +
      "; " +
      attributes +
      "; HttpOnly; SameSite=Lax; Max-Age=" +
      (value ? sessionSeconds : 0),
  );
}

const allowed = {
  "/": "text/html; charset=utf-8",
  "/app.js": "text/javascript; charset=utf-8",
  "/app.css": "text/css; charset=utf-8",
  "/icon.png": "image/png",
  "/icon-192.png": "image/png",
  "/icon-512.png": "image/png",
  "/favicon.svg": "image/svg+xml",
  "/cappuccino.webp": "image/webp",
  "/fonts/golos-text-cyrillic-wght-normal.woff2": "font/woff2",
  "/fonts/golos-text-latin-wght-normal.woff2": "font/woff2",
};
const files = new Map(
  Object.entries(allowed).map(([url, mime]) => [
    url,
    {
      mime,
      bytes: readFileSync(
        new URL(
          "../web" + (url === "/" ? "/index.html" : url),
          import.meta.url,
        ),
      ),
    },
  ]),
);
files.set("/manifest.webmanifest", {
  mime: "application/manifest+json; charset=utf-8",
  bytes: Buffer.from(JSON.stringify({
    id: "/", name: "Small Talk", short_name: "Small Talk", lang: "ru",
    start_url: "/", scope: "/", display: "standalone",
    background_color: "#ffffff", theme_color: "#ffffff",
    icons: [192, 512].map(size => ({ src: "/icon-" + size + ".png", sizes: size + "x" + size, type: "image/png" })),
  })),
});
for (const path of ["/app.js", "/app.css"]) {
  const file = files.get(path);
  file.encoded = encoded(file.bytes);
  file.etag = 'W/"' + digest(file.bytes) + '"';
}
const json = (response, status, obj) => {
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.writeHead(status);
  response.end(JSON.stringify(obj));
};
async function readJson(req, compressedImport) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
    throw new Refused(415, "Неверный формат запроса.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > (compressedImport ? 64000 : 32768)) throw new Refused(413, "Слишком большой запрос.");
    chunks.push(chunk);
  }
  let bytes = Buffer.concat(chunks);
  if (compressedImport) {
    try {
      bytes = gunzipSync(bytes, { maxOutputLength: 1024 * 1024 });
    } catch (error) {
      if (error.code === "ERR_BUFFER_TOO_LARGE")
        throw new Refused(413, "Слишком большой график. Выберите меньше месяцев.");
      throw new Refused(400, "Не удалось прочитать сжатый график.");
    }
  }
  const b = JSON.parse(bytes.toString("utf8"));
  if (compressedImport && b?.change?.type !== "replaceImport")
    throw new Refused(415, "Сжатие доступно только для замены графика.");
  if (
    !b ||
    typeof b !== "object" ||
    Array.isArray(b) ||
    "profile" in b ||
    "admin" in b
  )
    throw new Refused(400, "Проверьте параметры.");
  return b;
}
// Short, per-client cooldown for repeated errors.
function loginGuard() {
  const failures = new Map();
  let pending = 0;
  return async (req, isPublic, login) => {
    const forwarded = String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .at(-1)
      .trim();
    const ip =
      isPublic && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
    const now = Date.now();
    const previous = failures.get(ip);
    const recent =
      previous && previous.until > now
        ? previous
        : { count: 0, until: now + 60000 };
    if (recent.count >= 8)
      throw new Refused(429, "Слишком много попыток. Попробуйте через минуту.");
    if (pending >= 4) throw new Refused(429, "Вход занят. Повторите через несколько секунд.");
    if (failures.size >= 4096 && !failures.has(ip))
      failures.delete(failures.keys().next().value);
    recent.count++;
    failures.set(ip, recent);
    pending++;
    try {
      const signed = await login();
      if (failures.get(ip) === recent) failures.delete(ip);
      return signed;
    } finally {
      pending--;
    }
  };
}
export function application(db, pushReady = () => false) {
  const secure = db.secure();
  if ((secure || process.env.ST_REQUIRE_SECURE === "1") && !db.ready())
    throw Error("Сначала настройте защищённый вход через консоль.");
  const script = files.get("/app.js").bytes;
  const entry = "/app.js?v=71-" + digest(script).slice(0, 16);
  const html = pageHtml(files.get("/").bytes.toString().replace('src="/app.js"', 'src="' + entry + '"'));
  const home = encoded(Buffer.from(secure
    ? html.replace('<html lang="ru">', '<html lang="ru" data-access="password">') : html));
  // The account-independent HTML differs between local PIN and hosted login.
  // A change to either asset also changes the worker update check.
  const worker = {
    mime: "text/javascript; charset=utf-8",
    bytes: workerSource("push-worker.mjs", { home: home.bytes, entry, script }),
  };
  const guard = loginGuard();
  const passwordGuard = loginGuard();
  return http.createServer(
    { requestTimeout: 20000, headersTimeout: 12000, maxHeaderSize: 12288 },
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; frame-ancestors 'none'; script-src 'self' 'sha256-${reloadHash}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'${req.url.split('?')[0] === '/' ? ' https://docs.google.com/spreadsheets/ https://*.googleusercontent.com/export/' : ''}`,
      );
      res.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=()",
      );
      try {
        const path = req.url.split("?")[0];
        if (path === "/health" && req.method === "GET")
          return json(res, 200, {
            ok: true,
            service: "smalltalk-shifts",
            login: secure ? "password" : "pin",
            recipes: db.recipeCount(),
            revision: process.env.ST_REVISION || "local",
            push: pushReady(),
          });
        const isPublic =
          req.headers.host === DOMAIN &&
          req.headers["x-forwarded-proto"] === "https";
        const local =
          req.headers.host === "127.0.0.1:18084" &&
          !req.headers["x-forwarded-proto"];
        if (!local && !isPublic)
          throw new Refused(421, "Неверный адрес сайта.");
        const origin = isPublic ? PUBLIC : LOCAL;
        if (req.method === "GET" || req.method === "HEAD") {
          if (secure && /^\/buy(?:\/|$)/i.test(path)) {
            const allowed = () => db.canOpenBuy(browserSession(req, isPublic, true), origin);
            return serveBuy(req, res, path, allowed);
          }
          if (path === "/menu.json") {
            res.setHeader("Cache-Control", "public, max-age=60");
            return json(res, 200, db.guestMenu());
          }
          const file = path === "/push-worker.js" ? worker : files.get(path);
          if (!file) throw new Refused(404, "Страница не найдена.");
          res.setHeader("content-type", file.mime);
          if (path === "/") return sendEncoded(req, res, home);
          res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          if (file.encoded) {
            res.setHeader("ETag", file.etag);
            if (req.headers["if-none-match"] === file.etag) {
              res.setHeader("Vary", "Accept-Encoding");
              res.writeHead(304);
              return res.end();
            }
            return sendEncoded(req, res, file.encoded);
          }
          res.writeHead(200);
          res.end(req.method === "HEAD" ? undefined : file.bytes);
          return;
        }
        const op = /^\/api\/(login|buy-login|buy-logout|resume|view|options|change|logout|push|staff-code|issue-password|manager-password|staff-password|buyer-password|buyer-access|supplies|recipes|academy|recipe-release)$/.exec(path)?.[1];
        if (req.method !== "POST" || !op || (secure && op === "recipe-release") ||
          (!secure && (op.endsWith("-password") || op.startsWith("buy-"))))
          throw new Refused(404, "Нет такого запроса.");
        if (
          req.headers.origin !== origin ||
          (req.headers["sec-fetch-site"] &&
            req.headers["sec-fetch-site"] !== "same-origin")
        )
          throw new Refused(403, "Неверный источник запроса.");
        const session = browserSession(req, isPublic);
        const encoding = req.headers["content-encoding"]?.toLowerCase();
        if (encoding && encoding !== "identity") {
          if (encoding !== "gzip" || op !== "change")
            throw new Refused(415, "Неверный формат запроса.");
          // Authenticate before unpacking. The write still checks the session
          // and the roster version again within the transaction.
          if (!session) throw new Refused(401, "Войдите снова.");
          if (!db.perform({ session, origin }, "view", {}).admin)
            throw new Refused(403, "Только для администратора.");
        }
        const body = await readJson(req, encoding === "gzip");
        if (op === "buy-login" || op === "buy-logout") {
          const previous = browserSession(req, isPublic, true);
          if (op === "buy-login") {
            const signed = await guard(req, isPublic, () => db.passwordLogin(body, origin, previous, true));
            setSession(res, isPublic, signed.session, true);
          } else {
            if (previous) db.perform({ session: previous, origin: origin + "/buy/" }, "logout", {});
            setSession(res, isPublic, "", true);
          }
          return json(res, 200, { ok: true });
        }
        if (op === "recipe-release") return json(res, 200, db.installRecipes(body));
        if (op === "login") {
          const signed = await guard(req, isPublic, () =>
            secure ? db.passwordLogin(body, origin, session) : db.login(body, origin, session),
          );
          setSession(res, isPublic, signed.session);
          return await sendView(req, res, { view: signed.view });
        }
        if (op === "logout") {
          if (session) db.perform({ session, origin }, op, body);
          setSession(res, isPublic, "");
          return json(res, 200, { ok: true });
        }
        if (!session) {
          if (op === "resume") return json(res, 200, null);
          throw new Refused(401, "Войдите снова.");
        }
        if (op === "manager-password" || op === "staff-password" || op === "buyer-password") {
          const saved = await passwordGuard(req, isPublic, () => db.setPassword({ session, origin }, op, body));
          if (op === "manager-password") setSession(res, isPublic, "");
          return json(res, 200, saved);
        }
        const result = db.perform({ session, origin }, op, body);
        if (op === "push") {
          if (body.action === "test") return json(res, 200, await db.push.test(digest(session)));
          result.online = pushReady();
        }
        if (op === "resume") setSession(res, isPublic, session);
        if (op === "resume" || op === "view") return await sendView(req, res, result);
        return json(res, 200, result);
      } catch (error) {
        if (res.destroyed || res.headersSent) return;
        if (error instanceof Refused)
          return json(res, error.status, { error: error.message });
        if (error instanceof Invalid)
          return json(res, 400, { error: error.message });
        if (
          error instanceof SyntaxError ||
          error instanceof TypeError ||
          error instanceof RangeError
        )
          return json(res, 400, { error: "Проверьте введённые данные." });
        console.error("Сбой приложения", error.code || error.name);
        return json(res, 500, {
          error: "Не удалось сохранить данные. Проверьте сервер.",
        });
      }
    },
  );
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const db = store();
  if (!db.read()) throw new Error("Создайте график через START.cmd");
  let online = false;
  const app = application(db, () => online);
  async function checkPush() {
    online = await relayReady();
  }
  void checkPush();
  const monitor = setInterval(checkPush, 15000);
  let running;
  const delivery = setInterval(() => {
    if (online && !running) running = db.push.drain()
      .catch(() => console.warn("Не удалось проверить очередь уведомлений"))
      .finally(() => { running = undefined; });
  }, 2000);
  function daily() {
    try {
      db.backup({ daily: true });
    } catch (e) {
      console.error("Не удалось создать ежедневную копию", e.code || e.name);
    }
  }
  if (!db.secure()) {
    daily();
    setInterval(daily, 3600000).unref();
  }
  app.listen(3000, process.env.BIND_ADDRESS || "127.0.0.1", () =>
    console.log("Small Talk запущен"),
  );
  function stop() {
    clearInterval(monitor);
    clearInterval(delivery);
    app.close(async () => {
      await running;
      db.close();
      process.exit(0);
    });
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
