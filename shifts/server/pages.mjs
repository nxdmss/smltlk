import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { reload } from "./navigation.mjs";

const opening = readFileSync(new URL("../web/starting.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../web/app.css", import.meta.url), "utf8");

// Keep first paint independent of a second, blocking stylesheet request.
export function pageHtml(html) {
  return html.replace("<!-- app styles -->", () => "<style>" + css + "</style>")
    .replace('<div id="root"></div>', () => opening)
    .replace("<!-- retry -->", () => "<script>" + reload + "</script>");
}

// Precompress only static files at startup. Never compress account or API data.
export function encoded(bytes) {
  return { bytes, gzip: gzipSync(bytes) };
}

export function sendEncoded(req, res, file, vary = "Accept-Encoding") {
  const gzip = req.headers["accept-encoding"]?.split(",").some(entry => {
    const match = /^\s*gzip\s*(?:;\s*q\s*=\s*([\d.]+)\s*)?$/i.exec(entry);
    return match && Number(match[1] ?? 1) > 0;
  });
  res.setHeader("Vary", vary);
  if (gzip) res.setHeader("Content-Encoding", "gzip");
  return res.end(req.method === "HEAD" ? undefined : gzip ? file.gzip : file.bytes);
}
