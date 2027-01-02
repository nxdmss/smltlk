import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { application } from "../server/app.mjs";
import { loadSchedule } from "../server/import.mjs";
import { DOMAIN, PUBLIC, store } from "../server/store.mjs";

async function setup(t, schedule = loadSchedule()) {
  const dir = mkdtempSync(join(tmpdir(), "st-buy-"));
  const db = store(dir);
  schedule.data.people = [{ id: "p0", name: "Тест", job: "Бариста", code: "", email: "" }];
  db.init(schedule, "873", "013");
  const manager = { pin: "873", password: db.protect() };
  const server = application(db).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await once(server, "listening");
  async function http(path, body, cookie = "", { origin = PUBLIC, method = body ? "POST" : "GET", headers } = {}) {
    const req = request({
      host: "127.0.0.1", port: server.address().port, path, method,
      headers: { host: DOMAIN, "x-forwarded-proto": "https", origin, cookie, "content-type": "application/json", ...headers },
    });
    const response = once(req, "response");
    req.end(JSON.stringify(body));
    const [res] = await response;
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const decoded = res.headers["content-encoding"] === "gzip" && bytes.length ? gunzipSync(bytes) : bytes;
    return { status: res.statusCode, headers: res.headers, text: decoded.toString(), size: bytes.length };
  }
  const cookie = res => res.headers["set-cookie"][0].split(";")[0];
  return { http, manager, cookie };
}

test("The real start screen and recovery script precede the stylesheet and match the worker", async t => {
  const { http, manager, cookie } = await setup(t);
  const home = await http("/");
  const retry = home.text.indexOf("data-retry");
  assert.ok(retry > 0 && retry < 2048);
  const recovery = home.text.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = text => "sha256-" + createHash("sha256").update(text).digest("base64");
  assert.ok(home.headers["content-security-policy"].includes("'" + hash(recovery) + "'"));
  const entry = home.text.match(/data-entry src="(\/app\.js\?v=[^"]+)"/)[1];
  assert.ok(home.text.indexOf(recovery) < home.text.indexOf(entry));
  assert.ok(home.text.indexOf(entry) < home.text.indexOf("@font-face"));
  const script = await http(entry);
  const worker = await http("/push-worker.js");
  for (const asset of [entry, hash(home.text), hash(script.text)]) assert.ok(worker.text.includes(asset));
  const signed = cookie(await http("/api/login", manager));
  assert.equal((await http("/?shiftDay=2027-01-03", undefined, signed)).text, home.text);
  assert.equal((await http("/push-worker.js", undefined, signed)).text, worker.text);
  for (const page of [await http("/buy/"), await http("/buy/", undefined, cookie(await http("/api/buy-login", manager)))]) {
    assert.ok(page.text.indexOf(recovery) > 0 && page.text.indexOf(recovery) < 8192);
    assert.ok(page.headers["content-security-policy"].includes("'" + hash(recovery) + "'"));
  }
});

test("Only large, read-only schedule responses use negotiated gzip", async t => {
  const schedule = loadSchedule();
  schedule.data.sheetSource = "public-sheet-example-0000000000";
  schedule.data.live = Array.from({ length: 28 }, (_, i) => ({
    id: "s" + i, who: "p0", shop: 0, day: "2027-01-" + String(i + 1).padStart(2, "0"),
    start: "07:30", end: "15:00", note: "", mark: "Э",
  }));
  const { http, manager, cookie } = await setup(t, schedule);
  const gzip = { headers: { "accept-encoding": "br, gzip;q=0.8" } };
  const input = { marker: "never-return-this-request-field" };
  const signed = await http("/api/login", { ...manager, ...input }, "", gzip);
  const session = cookie(signed);
  for (const response of [signed, await http("/api/resume", input, session, gzip), await http("/api/view", input, session, gzip)]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers["content-encoding"], "gzip");
    assert.equal(response.headers.vary, "Accept-Encoding");
    assert.equal(response.headers["cache-control"], "private, no-store");
    assert.ok(response.size < Buffer.byteLength(response.text));
    for (const value of [manager.password, session.split("=")[1], input.marker])
      assert.ok(!response.text.includes(value));
    assert.doesNotMatch(response.text, /"(?:pin|token|password|session|secret)":/i);
    const body = JSON.parse(response.text);
    const view = response === signed ? body.view : body;
    assert.deepEqual(view.live, schedule.data.live);
    assert.equal(view.sheetSource, schedule.data.sheetSource);
    assert.ok(view.people.every(p => !p.code && !p.email));
  }
  const plain = await http("/api/view", {}, session, { headers: { "accept-encoding": "gzip;q=0" } });
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.deepEqual(JSON.parse(plain.text).live, schedule.data.live);
  const changed = await http("/api/change", { change: { type: "seen" } }, session, gzip);
  assert.equal(changed.status, 200);
  assert.ok(changed.size > 2048);
  assert.equal(changed.headers["content-encoding"], undefined);
  for (const op of ["staff-code", "issue-password"]) {
    const result = await http("/api/" + op, { id: "p0" }, session, gzip);
    assert.equal(result.status, 200);
    assert.ok(JSON.parse(result.text)[op === "staff-code" ? "code" : "password"]);
    assert.equal(result.headers["content-encoding"], undefined);
  }
  const denied = await http("/api/view", {}, "", gzip);
  assert.equal(denied.status, 401);
  assert.equal(denied.headers["content-encoding"], undefined);
});

test("Buy has its own install scope and a private, independently revocable manager session", async t => {
  const { http, manager, cookie } = await setup(t);
  for (const path of ["/buy", "/Buy"]) {
    const redirect = await http(path);
    assert.ok([301, 302, 307, 308].includes(redirect.status));
    assert.equal(redirect.headers.location, "/buy/");
  }
  const manifest = JSON.parse((await http("/buy/manifest.webmanifest")).text);
  assert.equal(manifest.name, "Small Talk Buy");
  assert.equal(manifest.display, "standalone");
  for (const key of ["id", "start_url", "scope"]) assert.equal(manifest[key], "/buy/");
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(i => i.sizes === size + "x" + size);
    const src = new URL(icon.src, PUBLIC + "/buy/");
    assert.ok(src.href.startsWith(PUBLIC + "/buy/"));
    assert.equal((await http(src.pathname)).headers["content-type"], "image/png");
  }
  assert.match((await http("/buy/sw.js")).headers["content-type"], /javascript/);
  assert.equal(JSON.parse((await http("/manifest.webmanifest")).text).start_url, "/");
  assert.equal((await http("/buy/index.html")).status, 404);
  const compressed = { headers: { "accept-encoding": "br, gzip, deflate" } };
  for (const path of ["/", "/buy/"]) {
    const response = await http(path, undefined, "", compressed);
    assert.equal(response.headers["content-encoding"], "gzip");
    assert.doesNotMatch(response.text, /<link rel="stylesheet"/);
    assert.ok(response.text.includes(path === "/" ? 'id="opening"' : 'id="buy-retry"'));
    assert.match(response.text, /Повторить/);
  }
  const script = await http("/app.js", undefined, "", compressed);
  const plain = await http("/app.js", undefined, "", { headers: { "accept-encoding": "gzip;q=0" } });
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.equal(script.text, plain.text);
  assert.ok(script.size < plain.size);
  const unchanged = await http("/app.js", undefined, "", { headers: { "if-none-match": script.headers.etag } });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.size, 0);

  async function page(cookie, unlocked) {
    const head = await http("/buy/", undefined, cookie, { method: "HEAD" });
    assert.equal(head.headers["x-buy-access"], unlocked ? "menu" : "login");
    assert.equal(head.text.length, 0);
    const r = await http("/buy/", undefined, cookie);
    assert.equal(r.status, 200);
    assert.match(r.headers["cache-control"], /private, no-store/);
    const scripts = r.headers["content-security-policy"].match(/script-src [^;]+/)[0];
    assert.doesNotMatch(scripts, /unsafe-inline/);
    assert.ok(r.text.includes("Small Talk Buy") && r.text.includes("/buy/manifest.webmanifest"));
    assert.equal(r.text.includes("smalltalk.coffee.v1"), unlocked);
  }
  await page("", false);
  const small = await http("/api/login", manager, "", compressed);
  assert.ok(small.size <= 2048);
  assert.equal(small.headers["content-encoding"], undefined);
  const shifts = cookie(small);
  const staff = JSON.parse((await http("/api/issue-password", { id: "p0" }, shifts)).text);
  assert.ok(staff.password);
  const login = "/api/buy-login";
  assert.equal((await http(login, manager, "", { origin: "https://other.invalid" })).status, 403);
  assert.equal((await http(login, { pin: "873", password: "incorrect" })).status, 403);
  assert.equal((await http(login, { pin: "013", password: staff.password })).status, 403);
  const signed = await http(login, manager, shifts);
  assert.equal(signed.status, 200);
  assert.deepEqual(JSON.parse(signed.text), { ok: true });
  assert.match(signed.headers["set-cookie"][0], /^__Host-st-buy=.+; Path=\/; Secure; HttpOnly;/);
  const buy = cookie(signed);
  const both = shifts + "; " + buy;
  await page(both, true);
  const menu = await http("/buy/", undefined, buy, compressed);
  assert.match(menu.text, /id="opening"/);
  assert.doesNotMatch(menu.text, /data:image\/(?:webp|jpeg);base64,/);
  const art = menu.text.match(/\/buy\/media\/[a-f0-9]+\.webp/)?.[0];
  assert.ok(art);
  const image = await http(art, undefined, buy);
  assert.equal(image.headers["content-type"], "image/webp");
  assert.match(image.headers["cache-control"], /no-store/);
  assert.match(image.text.slice(0, 4), /RIFF/);
  assert.equal((await http(art, undefined, shifts)).status, 403);
  // Session separation must hold on the server as well as in the browser.
  await page(shifts.replace("__Host-st-shifts=", "__Host-st-buy="), false);
  assert.equal((await http("/api/view", {}, buy.replace("__Host-st-buy=", "__Host-st-shifts="))).status, 401);
  const logout = await http("/api/buy-logout", {}, both);
  assert.equal(logout.status, 200);
  assert.match(logout.headers["set-cookie"][0], /^__Host-st-buy=.*Max-Age=0/);
  await page(both, false);
  assert.equal((await http(art, undefined, both)).status, 403);
  assert.equal(JSON.parse((await http("/api/view", {}, both)).text).admin, true);

  const next = cookie(await http(login, manager));
  await http("/api/logout", {}, shifts + "; " + next);
  await page(next, true);
  const renewed = cookie(await http("/api/login", manager));
  assert.equal((await http("/api/manager-password",
    { current: manager.password, password: "New password for testing" }, renewed)).status, 200);
  await page(next, false);
});
