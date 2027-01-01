import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Refused } from "./store.mjs";
import { workerSource } from "./navigation.mjs";
import { encoded, pageHtml, sendEncoded } from "./pages.mjs";

const asset = name => readFileSync(new URL("../web/buy/" + name, import.meta.url));
const icons = [192, 512].map(size => ({
  src: "/buy/icon-" + size + ".png", sizes: size + "x" + size, type: "image/png", purpose: "any maskable",
}));
const manifest = {
  id: "/buy/", name: "Small Talk Buy", short_name: "Small Talk Buy", lang: "ru",
  start_url: "/buy/", scope: "/buy/", display: "standalone",
  theme_color: "#ffffff", background_color: "#ffffff", icons,
};
const assets = new Map([
  ["/buy/manifest.webmanifest", ["application/manifest+json", Buffer.from(JSON.stringify(manifest))]],
  ["/buy/sw.js", ["text/javascript", workerSource("buy-worker.mjs")]],
  ["/buy/boot.js", ["text/javascript", readFileSync(new URL("./buy-boot.mjs", import.meta.url))]],
  ...icons.map(icon => [icon.src, ["image/png", asset(icon.src.split("/").pop())]]),
]);

// Keep the offline Expo export intact. On the server, only transfer images
// as their rows mount, with the same access check as the menu itself.
const media = new Map();
const html = pageHtml(asset("index.html").toString()).replace(
  /data:image\/(webp|jpeg);base64,([A-Za-z0-9+/=]+)/g,
  (_, type, base64) => {
    const bytes = Buffer.from(base64, "base64");
    const id = createHash("sha256").update(bytes).digest("hex");
    const path = "/buy/media/" + id + "." + type;
    media.set(path, { bytes, mime: "image/" + type });
    return path;
  },
);
const menu = encoded(Buffer.from(html));
// Hash the actual scripts after replacing embedded images.
const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  .map(([, js]) => "'sha256-" + createHash("sha256").update(js).digest("base64") + "'");
const policy = [
  "default-src 'self'", "frame-ancestors 'none'", "script-src 'self' " + hashes.join(" "),
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  "connect-src 'self' data:", "worker-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
const login = encoded(Buffer.from(pageHtml(asset("login.html").toString())));

export function serveBuy(req, res, path, authorized) {
  if (path !== "/buy/" && /^\/buy\/?$/i.test(path)) {
    res.writeHead(308, { Location: "/buy/" });
    return res.end();
  }
  if (path !== "/buy/") {
    const image = media.get(path);
    if (image) {
      if (!authorized()) throw new Refused(403, "Войдите в меню.");
      res.setHeader("Content-Type", image.mime);
      return res.end(req.method === "HEAD" ? undefined : image.bytes);
    }
    const file = assets.get(path);
    if (!file) throw new Refused(404, "Страница не найдена.");
    res.setHeader("Content-Type", file[0]);
    return res.end(req.method === "HEAD" ? undefined : file[1]);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const signedIn = authorized();
  res.setHeader("X-Buy-Access", signedIn ? "menu" : "login");
  if (signedIn) res.setHeader("Content-Security-Policy", policy);
  return sendEncoded(req, res, signedIn ? menu : login, "Cookie, Accept-Encoding");
}
