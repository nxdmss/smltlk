import { test } from "node:test";
import assert from "node:assert/strict";
import { request as http } from "node:http";
import { gzipSync } from "node:zlib";
import { application } from "../server/app.mjs";
import { LOCAL } from "../server/store.mjs";
import { request } from "../src/app/api.ts";

test("A large replacement crosses the proxy as one versioned admin request", async t => {
  const owner = "a".repeat(43), employee = "b".repeat(43);
  const writes = [];
  const app = application({
    secure: () => false,
    ready: () => true,
    perform({ session }, op, body) {
      if (op === "view") return { admin: session === owner };
      writes.push({ session, op, body });
      return { version: body.version + 1 };
    },
  });
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  function send(body, session = owner, path = "/api/change", headers = { "Content-Encoding": "gzip" }) {
    return new Promise((resolve, reject) => {
      const req = http({
        host: "127.0.0.1", port: app.address().port, path, method: "POST",
        headers: {
          host: "127.0.0.1:18084", origin: LOCAL, cookie: "st-shifts-local=" + session,
          "Content-Type": "application/json", ...headers,
        },
      }, res => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", chunk => text += chunk);
        res.on("end", () => resolve(Response.json(JSON.parse(text), { status: res.statusCode })));
      });
      req.on("error", reject);
      req.end(body);
    });
  }
  const packets = [];
  t.mock.method(globalThis, "fetch", async (path, options) => {
    const bytes = Buffer.from(await new Response(options.body).arrayBuffer());
    packets.push({ bytes, encoding: options.headers["Content-Encoding"] });
    return send(bytes, owner, path, options.headers);
  });
  const batch = {
    type: "replaceImport",
    slots: Array.from({ length: 5840 }, (_, i) => [i % 31 + 1, i % 4, i % 2, i % 2 ? "К" : "Э", i % 24]),
  };
  assert.ok(Buffer.byteLength(JSON.stringify(batch)) > 64000);
  assert.deepEqual(await request(batch, { version: 8 }), { version: 9 });
  assert.equal(packets[0].encoding, "gzip");
  assert.ok(packets[0].bytes.length < 64000);
  assert.deepEqual(writes, [{ session: owner, op: "change", body: { change: batch, version: 8 } }]);
  await request({ type: "replaceImport", slots: [] }, { version: 9 });
  assert.equal(packets[1].encoding, undefined);
  assert.equal((await send(packets[0].bytes, employee)).status, 403);
  assert.equal((await send(packets[0].bytes, "")).status, 401);
  assert.equal((await send(packets[0].bytes, owner, "/api/login")).status, 415);
  assert.equal((await send(gzipSync('{"change":{"type":"seen"}}'))).status, 415);
  assert.equal((await send("not gzip")).status, 400);
  assert.equal((await send(gzipSync("x".repeat(1024 * 1024 + 1)))).status, 413);
  assert.equal((await send(Buffer.alloc(64001))).status, 413);
  assert.equal((await send(Buffer.alloc(32769), owner, "/api/change", {})).status, 413);
  assert.equal(writes.length, 2);
});
