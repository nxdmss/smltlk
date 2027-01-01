import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { application } from "../server/app.mjs";
import { loadSchedule } from "../server/import.mjs";
import { DOMAIN, PUBLIC, store } from "../server/store.mjs";

test("Buy has its own install scope and a private, independently revocable manager session", async t => {
  const dir = mkdtempSync(join(tmpdir(), "st-buy-"));
  const db = store(dir);
  const schedule = loadSchedule();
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
  async function http(path, body, cookie = "", { origin = PUBLIC, method = body ? "POST" : "GET" } = {}) {
    const req = request({
      host: "127.0.0.1", port: server.address().port, path, method,
      headers: { host: DOMAIN, "x-forwarded-proto": "https", origin, cookie, "content-type": "application/json" },
    });
    const response = once(req, "response");
    req.end(JSON.stringify(body));
    const [res] = await response;
    let text = "";
    for await (const chunk of res.setEncoding("utf8")) text += chunk;
    return { status: res.statusCode, headers: res.headers, text };
  }
  const cookie = res => res.headers["set-cookie"][0].split(";")[0];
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
  const shifts = cookie(await http("/api/login", manager));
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
  // Session separation must hold on the server as well as in the browser.
  await page(shifts.replace("__Host-st-shifts=", "__Host-st-buy="), false);
  assert.equal((await http("/api/view", {}, buy.replace("__Host-st-buy=", "__Host-st-shifts="))).status, 401);
  const logout = await http("/api/buy-logout", {}, both);
  assert.equal(logout.status, 200);
  assert.match(logout.headers["set-cookie"][0], /^__Host-st-buy=.*Max-Age=0/);
  await page(both, false);
  assert.equal(JSON.parse((await http("/api/view", {}, both)).text).admin, true);

  const next = cookie(await http(login, manager));
  await http("/api/logout", {}, shifts + "; " + next);
  await page(next, true);
  const renewed = cookie(await http("/api/login", manager));
  assert.equal((await http("/api/manager-password",
    { current: manager.password, password: "New password for testing" }, renewed)).status, 200);
  await page(next, false);
});
