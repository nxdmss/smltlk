import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { gzip, gzipSync } from "node:zlib";
import { reload } from "./navigation.mjs";

const opening = readFileSync(new URL("../web/starting.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../web/app.css", import.meta.url), "utf8");

// Keep first paint independent of a second, blocking stylesheet request.
export function pageHtml(html) {
  return html.replace("<!-- app styles -->", () => "<style>" + css + "</style>")
    .replace('<div id="root"></div>', () => opening)
    .replace("<!-- retry -->", () => "<script>" + reload + "</script>");
}

// Only static files are precompressed and kept in memory.
export function encoded(bytes) {
  return { bytes, gzip: gzipSync(bytes) };
}

function acceptsGzip(req) {
  return req.headers["accept-encoding"]?.split(",").some(entry => {
    const match = /^\s*gzip\s*(?:;\s*q\s*=\s*([\d.]+)\s*)?$/i.exec(entry);
    return match && Number(match[1] ?? 1) > 0;
  });
}

export function sendEncoded(req, res, file, vary = "Accept-Encoding") {
  const compressed = acceptsGzip(req);
  res.setHeader("Vary", vary);
  if (compressed) res.setHeader("Content-Encoding", "gzip");
  return res.end(req.method === "HEAD" ? undefined : compressed ? file.gzip : file.bytes);
}

const compress = promisify(gzip);

// Only the read-only roster projection. Login credentials and session tokens
// never enter this body, and no request fields are echoed back in it.
export async function sendView(req, res, projection) {
  const bytes = Buffer.from(JSON.stringify(projection));
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Vary", "Accept-Encoding");
  if (bytes.length > 2048 && acceptsGzip(req)) {
    const body = await compress(bytes, { level: 1 }).catch(() => null);
    if (body && body.length < bytes.length) {
      res.setHeader("Content-Encoding", "gzip");
      return res.end(body);
    }
  }
  return res.end(bytes);
}
