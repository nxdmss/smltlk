import { request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { store, LOCAL, digest } from "../server/store.mjs";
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

test("Secure mode revokes legacy sessions, rejects PIN-only entry and persists across restarts", async t => {
  const { db, root } = fixture(t);
  const old = db.login({ pin: "873" }, LOCAL);
  const password = db.protect();
  assert.throws(() => db.protect(), { status: 409 });
  assert.throws(() => db.perform({ origin: LOCAL, session: old.session }, "resume", {}), { status: 401 });
  const other = store(root);
  try {
    assert.equal(other.ready(), true);
    for (const body of [{ pin: "873" }, { pin: "013", password }, { pin: "873", password: "A".repeat(24) }])
      await assert.rejects(() => other.passwordLogin(body, LOCAL), { status: 403 });
    assert.throws(() => other.backup(), { status: 403 });
    const owner = await other.passwordLogin({ pin: "873", password }, LOCAL);
    const auth = { origin: LOCAL, session: owner.session };
    assert(!JSON.stringify(owner.view).includes(password));
    const issue = (who = auth, id = "p0") => other.perform(who, "issue-password", { id });
    assert.throws(() => issue(auth, "manager"), { status: 404 });
    assert.throws(() => issue(auth, "missing"), { status: 404 });
    const employee = issue();
    const staff = await other.passwordLogin({ pin: "013", password: employee.password }, LOCAL);
    const client = { session: staff.session, origin: LOCAL };
    assert.equal(staff.view.admin, false);
    assert.throws(() => issue(client), { status: 403 });
    await assert.rejects(() => other.passwordLogin({ pin: "873", ...employee }, LOCAL), { status: 403 });
    const card = other.perform(auth, "staff-code", { id: "p0" });
    assert.deepEqual(card, { code: "013", issued: true });
    const next = issue();
    await assert.rejects(() => other.passwordLogin({ pin: "013", ...employee }, LOCAL), { status: 403 });
    assert.throws(() => other.perform(client, "resume", {}), { status: 401 });
    assert.equal((await other.passwordLogin({ pin: "013", ...next }, LOCAL)).view.profile, "p0");
    const updated = other.protect(true);
    assert.throws(() => other.perform(auth, "resume", {}), { status: 401 });
    await assert.rejects(() => other.passwordLogin({ pin: "873", password }, LOCAL), { status: 403 });
    assert.equal((await other.passwordLogin({ pin: "873", password: updated }, LOCAL)).view.admin, true);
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

test("Existing valid sessions migrate to persistent access for every role without reviving expired tokens", async t => {
  const { db, root } = fixture(t);
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const sign = async (pin, password) => ({ origin: LOCAL, session: (await db.passwordLogin({ pin, password }, LOCAL)).session });
  const owner = await sign("873", db.protect());
  const pass = "test-only-secret";
  await db.setPassword(owner, "buyer-password", { pin: "777", password: pass });
  const buyer = await sign("777", pass);
  const expired = await sign("777", pass);
  const staff = await sign("013", db.perform(owner, "issue-password", { id: "p0" }).password);
  const old = new DatabaseSync(join(root, "smalltalk.sqlite"));
  try {
    old.prepare("UPDATE pin_sessions SET expires=?").run(now + 12 * 3600000);
    old.prepare("UPDATE pin_sessions SET expires=? WHERE hash=?").run(now - 1, digest(expired.session));
  } finally { old.close(); }
  const upgraded = store(root);
  try {
    const read = auth => upgraded.perform(auth, "resume", {});
    Date.now.mock.mockImplementation(() => now + 730 * 86400000);
    assert.equal(read(owner).admin, true);
    assert.equal(read(buyer).buyer, true);
    assert.equal(read(staff).profile, "p0");
    assert.throws(() => read(expired), { status: 401 });
    await upgraded.setPassword(owner, "buyer-password", { pin: "777", password: pass + "2" });
    assert.throws(() => read(buyer), { status: 401 });
    upgraded.perform(staff, "logout", {});
    assert.throws(() => read(staff), { status: 401 });
    assert.equal(read(owner).admin, true);
  } finally { upgraded.close(); }
});

test("Cloud login form, per-device rate limit, persistent administrator session and release endpoint", async t => {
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
  const signed = await db.passwordLogin({ pin: "873", password }, LOCAL);
  const now = Date.now;
  try {
    Date.now = () => now() + 11 * 3600000;
    db.perform({ session: signed.session, origin: LOCAL }, "resume", {});
    Date.now = () => now() + 13 * 3600000;
    assert.equal(db.perform({ session: signed.session, origin: LOCAL }, "view", {}).admin, true);
  } finally { Date.now = now; }
  const post = (path, body, session = "") => new Promise((resolve, reject) => {
    const req = request(base + "/api/" + path, { method: "POST",
      headers: { Host: new URL(LOCAL).host, Origin: LOCAL, "Content-Type": "application/json",
        ...(session ? { Cookie: "st-shifts-local=" + session } : {}) } },
      r => { r.resume(); resolve(r.statusCode); });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  assert.equal(await post("recipe-release", {}), 404);
  assert.equal(await post("issue-password", { id: "p0" }), 401);
  assert.equal(await post("staff-password", { id: "p0" }), 401);
  assert.equal(await post("manager-password", {}), 401);
  const body = { password: "An example only for this test" };
  assert.equal(await post("staff-password", { id: "p0", ...body }, signed.session), 200);
  const employee = await db.passwordLogin({ pin: "013", ...body }, LOCAL);
  assert.equal(await post("staff-password", { id: "p0", ...body }, employee.session), 403);
  assert.equal(await post("manager-password", { current: password, ...body }, employee.session), 403);
  for (let i = 0; i < 6; i++) assert.equal(await post("manager-password", body, signed.session), 403);
  assert.equal(await post("manager-password", { current: password, ...body }, signed.session), 429);
  assert.equal(await post("login", { pin: "873", password }), 200);
  for (let i = 0; i < 8; i++) assert.equal(await post("login", { pin: "873" }), 403);
  assert.equal(await post("login", { pin: "873", password }), 429);
});

test("Chosen staff and admin passwords survive restarts, keep the PIN and revoke only the intended sessions", async t => {
  const { db, root } = fixture(t);
  const admin = db.protect();
  const login = async (pin, password) => ({
    origin: LOCAL, session: (await db.passwordLogin({ pin, password }, LOCAL)).session,
  });
  const a = await login("873", admin);
  const b = await login("873", admin);
  const staff = async (password, id = "p0", auth = a) => db.setPassword(auth, "staff-password", { id, password });
  const own = async (current, password, auth = a) => db.setPassword(auth, "manager-password", { current, password });
  const phrase = "Листья под первым снегом 12";
  const updated = "Корзина свежих яблок 57";
  await assert.rejects(staff(phrase, "manager"), { status: 404 });
  await assert.rejects(staff(phrase, "missing"), { status: 404 });
  for (const bad of [null, 100000, "1234", "z".repeat(16), "у".repeat(129), " " + phrase, "aaa\n" + phrase])
    await assert.rejects(staff(bad), { status: 400 });
  assert.equal(db.perform(a, "staff-code", { id: "p0" }).issued, false);
  assert.deepEqual(await staff(phrase), { ok: true });
  const disk = new DatabaseSync(join(root, "smalltalk.sqlite"), { readOnly: true });
  try {
    const saved = disk.prepare("SELECT tag FROM access_keys WHERE uid='p0'").get().tag;
    assert.match(saved, /^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$/);
    await staff(phrase + "!");
    await staff(phrase);
    assert.notEqual(disk.prepare("SELECT tag FROM access_keys WHERE uid='p0'").get().tag, saved);
  } finally { disk.close(); }
  const s = await login("013", phrase);
  assert.equal(db.perform(s, "view", {}).profile, "p0");
  assert.throws(() => db.login({ pin: "873" }, LOCAL), { status: 403 });
  await assert.rejects(staff(updated, "p0", s), { status: 403 });
  await assert.rejects(own(admin, updated, s), { status: 403 });
  await assert.rejects(own("incorrect", updated), { status: 403 });
  await assert.rejects(own(admin, admin), { status: 400 });
  await assert.rejects(login("873", phrase), { status: 403 });
  await assert.rejects(login("000", phrase), { status: 403 });
  assert.deepEqual(await own(admin, updated), { ok: true });
  for (const who of [a, b]) assert.throws(() => db.perform(who, "view", {}), { status: 401 });
  await assert.rejects(login("873", admin), { status: 403 });
  assert.equal(db.perform(s, "view", {}).profile, "p0");
  const other = store(root);
  try {
    const owner = await other.passwordLogin({ pin: "873", password: updated }, LOCAL);
    const auth = { origin: LOCAL, session: owner.session };
    assert.equal(owner.view.admin, true);
    assert.deepEqual(other.perform(auth, "staff-code", { id: "p0" }), { code: "013", issued: true });
    assert.ok(!JSON.stringify(owner.view).includes(phrase));
    const replacement = "0123456789abcdefghijklmN"; // same format as a random credential
    await staff(replacement, "p0", auth);
    assert.throws(() => db.perform(s, "view", {}), { status: 401 });
    await assert.rejects(login("013", phrase), { status: 403 });
    const employee = await login("013", replacement);
    db.reset("p0", "014");
    await assert.rejects(login("013", replacement), { status: 403 });
    assert.throws(() => db.perform(employee, "view", {}), { status: 401 });
    const after = await login("014", replacement);
    const fresh = other.perform(auth, "issue-password", { id: "p0" });
    assert.throws(() => db.perform(after, "view", {}), { status: 401 });
    await assert.rejects(login("014", replacement), { status: 403 });
    await login("014", fresh.password);
    await assert.rejects(own(admin, phrase, auth), { status: 403 });
    await own(updated, phrase, auth);
    const recovery = db.protect(true);
    await assert.rejects(login("873", phrase), { status: 403 });
    await login("873", recovery);
    assert.equal(db.read().version, 1);
  } finally { other.close(); }
});

test("Staff and manager can choose six characters, including leading zeroes, but not five", async t => {
  const { db } = fixture(t);
  const current = db.protect();
  const manager = await db.passwordLogin({ pin: "873", password: current }, LOCAL);
  const auth = { origin: LOCAL, session: manager.session };
  for (const password of ["01234", "000000", "12345 ", "е\u0308abcd", "🙂🙂🙂🙂🙂"]) {
    await assert.rejects(db.setPassword(auth, "staff-password", { id: "p0", password }), { status: 400 });
    await assert.rejects(db.setPassword(auth, "manager-password", { current, password }), { status: 400 });
  }
  await db.setPassword(auth, "staff-password", { id: "p0", password: "084792" });
  await db.setPassword(auth, "manager-password", { current, password: "Чай6ё!" });
  const staff = await db.passwordLogin({ pin: "013", password: "084792" }, LOCAL);
  const owner = await db.passwordLogin({ pin: "873", password: "Чай6ё!" }, LOCAL);
  assert.equal(staff.view.profile, "p0");
  assert.equal(owner.view.admin, true);
});

test("An in-flight password verification or reset cannot undo a concurrent rotation", async t => {
  const { db } = fixture(t);
  const password = db.protect();
  const who = { origin: LOCAL, ...(await db.passwordLogin({ pin: "873", password }, LOCAL)) };
  const inflight = db.passwordLogin({ pin: "873", password }, LOCAL);
  const change = db.setPassword(who, "manager-password", { current: password, password: "One long test passphrase" });
  const fresh = db.protect(true);
  await Promise.all([assert.rejects(inflight, { status: 403 }), assert.rejects(change, { status: 401 })]);
  assert.equal((await db.passwordLogin({ pin: "873", password: fresh }, LOCAL)).view.admin, true);
});
