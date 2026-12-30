import { request } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { store, LOCAL } from "../server/store.mjs";
import { loadSchedule } from "../server/import.mjs";
import { application } from "../server/app.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "st-protect-"));
  const db = store(root);
  t.after(() => {
    db.close();
    rmSync(root, { force: true, recursive: true });
  });
  const s = loadSchedule();
  s.data.people = [{ id: "p0", name: "Тест", job: "Бариста", code: "", email: "" }];
  db.init(s, "873", "013");
  return { db, root };
}

test("Secure mode revokes legacy sessions, rejects PIN-only entry and persists across restarts", t => {
  const { db, root } = fixture(t);
  const old = db.login({ pin: "873" }, LOCAL);
  const password = db.protect();
  assert.throws(() => db.protect(), { status: 409 });
  assert.throws(() => db.perform({ origin: LOCAL, session: old.session }, "resume", {}), { status: 401 });
  const other = store(root);
  try {
    assert.equal(other.ready(), true);
    for (const body of [{ pin: "873" }, { pin: "013", password }, { pin: "873", password: "A".repeat(24) }])
      assert.throws(() => other.login(body, LOCAL), { status: 403 });
    assert.throws(() => other.backup(), { status: 403 });
    const owner = other.login({ pin: "873", password }, LOCAL);
    const auth = { origin: LOCAL, session: owner.session };
    assert(!JSON.stringify(owner.view).includes(password));
    const issue = (who = auth, id = "p0") => other.perform(who, "issue-password", { id });
    assert.throws(() => issue(auth, "manager"), { status: 404 });
    assert.throws(() => issue(auth, "missing"), { status: 404 });
    const employee = issue();
    const staff = other.login({ pin: "013", password: employee.password }, LOCAL);
    const client = { session: staff.session, origin: LOCAL };
    assert.equal(staff.view.admin, false);
    assert.throws(() => issue(client), { status: 403 });
    assert.throws(() => other.login({ pin: "873", ...employee }, LOCAL), { status: 403 });
    const card = other.perform(auth, "staff-code", { id: "p0" });
    assert.deepEqual(card, { code: "013", issued: true });
    const next = issue();
    assert.throws(() => other.login({ pin: "013", ...employee }, LOCAL), { status: 403 });
    assert.throws(() => other.perform(client, "resume", {}), { status: 401 });
    assert.equal(other.login({ pin: "013", ...next }, LOCAL).view.profile, "p0");
    const updated = other.protect(true);
    assert.throws(() => other.perform(auth, "resume", {}), { status: 401 });
    assert.throws(() => other.login({ pin: "873", password }, LOCAL), { status: 403 });
    assert.equal(other.login({ pin: "873", password: updated }, LOCAL).view.admin, true);
  } finally { other.close(); }
});

test("VPS must fail closed on missing data, either key or incomplete setup", t => {
  const { db, root } = fixture(t);
  process.env.ST_REQUIRE_SECURE = "1";
  try {
    assert.throws(() => store(join(root, "missing")), /ключей/);
    assert.throws(() => application(db), /консоль/);
    assert.throws(() => db.login({ pin: "873" }, LOCAL), { status: 403 });
    db.protect();
    rmSync(join(root, "staff-codes.key"));
    assert.throws(() => store(root), /ключей/);
  } finally { delete process.env.ST_REQUIRE_SECURE; }
});

test("Cloud login form, per-device rate limit, administrator session limit and release endpoint", async t => {
  const { db } = fixture(t);
  const password = db.protect();
  const server = application(db);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const home = await new Promise((resolve, reject) => {
    request(base + "/", { headers: { Host: new URL(LOCAL).host } }, async response => {
      let text = "";
      for await (const chunk of response) text += chunk;
      resolve(text);
    }).on("error", reject).end();
  });
  assert.match(home, /data-access="password"/);
  assert.equal((await (await fetch(base + "/health")).json()).login, "password");
  const signed = db.login({ pin: "873", password }, LOCAL);
  const now = Date.now;
  try {
    Date.now = () => now() + 11 * 3600000;
    db.perform({ session: signed.session, origin: LOCAL }, "resume", {});
    Date.now = () => now() + 13 * 3600000;
    assert.throws(() => db.perform({ session: signed.session, origin: LOCAL }, "view", {}), { status: 401 });
  } finally { Date.now = now; }
  const post = (path, body) => new Promise((resolve, reject) => {
    const req = request(base + "/api/" + path, { method: "POST",
      headers: { Host: new URL(LOCAL).host, Origin: LOCAL, "Content-Type": "application/json" } },
      r => { r.resume(); resolve(r.statusCode); });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  assert.equal(await post("recipe-release", {}), 404);
  assert.equal(await post("issue-password", { id: "p0" }), 401);
  assert.equal(await post("login", { pin: "873", password }), 200);
  for (let i = 0; i < 8; i++) assert.equal(await post("login", { pin: "873" }), 403);
  assert.equal(await post("login", { pin: "873", password }), 429);
});
