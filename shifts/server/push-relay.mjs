// Standalone, stateless delivery to browser push services. No database, keys,
// public port or Docker socket. Only the app on the private network calls it.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export function validEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048 || !/^https:\/\/[!-~]+$/.test(value)) return false;
  const url = URL.parse(value);
  if (!url || url.href !== value || url.username || url.password || url.port || url.hash) return false;
  const path = url.pathname + url.search;
  switch (url.hostname) {
    case "web.push.apple.com":
      return /^\/[a-zA-Z0-9_=-]{16,}$/.test(path);
    case "fcm.googleapis.com":
      return /^\/(?:fcm\/send|wp)\/[a-zA-Z0-9:_=-]{16,}$/.test(path);
    case "updates.push.services.mozilla.com":
      return /^\/wpush\/v[12]\/[a-zA-Z0-9_=-]{16,}$/.test(path);
    default:
      return /^(?:[a-z0-9-]+\.)?notify\.windows\.com$/.test(url.hostname)
        && /^\/w\/?\?token=[a-zA-Z0-9+_%./=-]{16,}$/.test(path);
  }
}

export function relay(send = fetch) {
  return createServer({ requestTimeout: 12000, maxHeaderSize: 8192 }, async (req, res) => {
    const end = status => { res.writeHead(status); res.end(); };
    if (req.method === "GET" && req.url === "/ready") return end(204);
    const endpoint = req.headers["x-endpoint"], authorization = req.headers.authorization;
    const size = Number(req.headers["content-length"]);
    if (req.method !== "POST" || req.url !== "/deliver" || !validEndpoint(endpoint)
        || !/^vapid t=[\w.-]+, k=[\w-]{87}$/.test(authorization)
        || !(size >= 104 && size <= 512)) return end(400);
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await send(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: {
          authorization, "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
          ttl: req.headers["x-test"] === "1" ? "60" : "21600", urgency: "high",
        },
        body: Buffer.concat(chunks),
      });
      await response.body?.cancel();
      if (response.ok) return end(204);
      if ([404, 410].includes(response.status)) return end(410);
      if (response.status === 429) return end(429);
      return end(502);
    } catch {
      return end(503);
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  relay().listen(8787, "0.0.0.0");
