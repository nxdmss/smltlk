import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { Refused } from "./store.mjs";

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
  ["/buy/sw.js", ["text/javascript", readFileSync(new URL("./buy-worker.mjs", import.meta.url))]],
  ["/buy/boot.js", ["text/javascript", readFileSync(new URL("./buy-boot.mjs", import.meta.url))]],
  ...icons.map(icon => [icon.src, ["image/png", asset(icon.src.split("/").pop())]]),
]);

// Only authorize the inline scripts from the trusted, immutable Expo export.
// Neither the menu nor the login form interpolates request parameters.
const menu = asset("index.html");
const compressed = gzipSync(menu);
const hashes = [...menu.toString().matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  .map(([, js]) => "'sha256-" + createHash("sha256").update(js).digest("base64") + "'");
const policy = [
  "default-src 'self'", "frame-ancestors 'none'", "script-src 'self' " + hashes.join(" "),
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  "connect-src 'self' data:", "worker-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
const login = asset("login.html");

export function serveBuy(req, res, path, authorized) {
  if (path !== "/buy/" && /^\/buy\/?$/i.test(path)) {
    res.writeHead(308, { Location: "/buy/" });
    return res.end();
  }
  if (path !== "/buy/") {
    const file = assets.get(path);
    if (!file) throw new Refused(404, "Страница не найдена.");
    res.setHeader("Content-Type", file[0]);
    return res.end(req.method === "HEAD" ? undefined : file[1]);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Vary", "Cookie, Accept-Encoding");
  const signedIn = authorized();
  res.setHeader("X-Buy-Access", signedIn ? "menu" : "login");
  if (!signedIn) return res.end(req.method === "HEAD" ? undefined : login);
  res.setHeader("Content-Security-Policy", policy);
  if (req.method === "HEAD") return res.end();
  if (/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] || "")) {
    res.setHeader("Content-Encoding", "gzip");
    return res.end(compressed);
  }
  res.end(menu);
}
