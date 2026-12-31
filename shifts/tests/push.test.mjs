import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, generateKeyPairSync, randomBytes, randomUUID, verify } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { LOCAL, PUBLIC, store, digest } from "../server/store.mjs";
import { encryptPush, vapid } from "../server/web-push.mjs";
import { validEndpoint, relay } from "../server/push-relay.mjs";

test("Web Push matches the complete RFC 8291 section 5 example and signs the push origin (RFC 8292)", () => {
  const sender = createECDH("prime256v1");
  sender.setPrivateKey(Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"));
  const body = encryptPush({
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  }, "When I grow up, I want to be a watermelon", sender, Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"));
  assert.equal(body.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
    "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
    "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const signer = vapid(privateKey, PUBLIC);
  const auth = signer.authorization("https://web.push.apple.com/test");
  const [header, claims, sig] = auth.slice(8).split(", ")[0].split(".");
  assert.equal(verify("sha256", Buffer.from(header + "." + claims),
    { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")), true);
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(aud, "https://web.push.apple.com");
  assert.equal(sub, PUBLIC);
  assert.ok(exp > Date.now() / 1000 && exp < Date.now() / 1000 + 86400);
  assert.equal(auth, signer.authorization("https://web.push.apple.com/another"));
  assert.notEqual(auth, signer.authorization("https://fcm.googleapis.com/fcm/send/new"));
});

const endpoint = "https://web.push.apple.com/" + "a1-X".repeat(12);
const android = "https://fcm.googleapis.com/fcm/send/abc:" + "B1".repeat(24);
function subscription(endpoint) {
  const curve = createECDH("prime256v1");
  return { endpoint, keys: { auth: randomBytes(16).toString("base64url"), p256dh: curve.generateKeys().toString("base64url") } };
}
test("The relay accepts only HTTPS browser services and never follows redirects", async t => {
  for (const url of [endpoint, android, "https://updates.push.services.mozilla.com/wpush/v2/" + "_a".repeat(16)])
    assert.equal(validEndpoint(url), true);
  for (const url of ["https://127.0.0.1/test", "http://web.push.apple.com/x", endpoint + "#bad", endpoint + "?token=123",
    "https://web.push.apple.com@localhost/test", "https://web.push.apple.com.foo.invalid/a1234567891234567",
    "https://fcm.googleapis.com/v1/projects/x/messages:send", "https://fcm.googleapis.com:8000/wp/aaaaaaaaaaaaaaaa", null])
    assert.equal(validEndpoint(url), false);
  let request;
  const server = relay(async (url, options) => {
    request = { url, ...options };
    return new Response(null, { status: 410 });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const signer = vapid(generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey, PUBLIC);
  assert.equal((await fetch(base + "/ready")).status, 204);
  const post = url => fetch(base + "/deliver", {
    method: "POST", headers: { "x-endpoint": url, authorization: signer.authorization(endpoint) },
    body: encryptPush(subscription(endpoint).keys, '{"test":true}'),
  });
  assert.equal((await post("http://127.0.0.1/test")).status, 400);
  assert.equal(request, undefined);
  assert.equal((await post(endpoint)).status, 410);
  assert.equal(request.url, endpoint);
  assert.equal(request.redirect, "error");
  assert.equal(request.headers["content-encoding"], "aes128gcm");
  assert.equal(request.headers.urgency, "high");
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "st-push-"));
  const f = { db: store(dir), dir };
  t.after(() => { f.db.close(); rmSync(dir, { recursive: true, force: true }); });
  const people = ["p0", "p1"].map(id => ({ id, name: "Имя " + id, job: "Бариста", skill: "barista", code: "", email: "" }));
  f.db.init({ data: { live: [], published: [], notices: [], drafts: {}, people }, source: "push-test" }, "908", "037");
  f.db.enroll("Имя p1", "302");
  const user = pin => ({ session: f.db.login({ pin }, LOCAL).session, origin: LOCAL });
  f.manager = user("908");
  f.first = user("037");
  f.other = user("302");
  f.change = change => f.db.perform(f.manager, "change", { change, version: f.db.read().version });
  f.push = (who, action, fields = {}) => f.db.perform(who, "push",
    { account: who === f.first ? "p0" : who === f.other ? "p1" : "manager", action, ...fields });
  f.enable = (who, url) => f.push(who, "enable", { publicKey: f.push(who, "status").publicKey, subscription: subscription(url) });
  return f;
}
const week = "2027-01-04", next = "2027-01-11";
const save = (week, dates = [week]) => ({ type: "save", week, dates, item: {
  id: "", who: "p0", day: week, start: "07:30", end: "15:00", shop: 0, mark: "К", note: "Не для пушей",
} });
const publish = { type: "publish", week };
test("Only successful publications fan out to all devices, including unchanged staff; retry survives a restart", async t => {
  const f = fixture(t);
  const time = Date.now();
  t.mock.method(Date, "now", () => time);
  assert.throws(() => f.push(f.first, "enable", { account: "p1" }), { status: 409 });
  assert.throws(() => f.enable(f.first, "http://localhost:3000/api/login"), { status: 400 });
  const publicKey = f.push(f.first, "status").publicKey;
  assert.throws(() => f.push(f.first, "enable", { publicKey, subscription: { endpoint, keys: {} } }), { status: 400 });
  f.enable(f.first, endpoint);
  f.enable(f.other, android);
  assert.equal(f.push(f.other, "status", { endpoint: android }).enabled, true);
  f.change(save(week));
  const delivered = [];
  const send = async (device, payload) => {
    delivered.push([device.endpoint, payload]);
    return device.endpoint === endpoint ? 204 : 503;
  };
  Date.now.mock.mockImplementation(() => time + 30000);
  await f.db.push.drain(send);
  f.change({ type: "discard", week });
  f.change(save(week, [week, "2027-01-05"]));
  f.change(save(next));
  assert.throws(() => f.db.perform(f.manager, "change", { version: 1, change: publish }), { status: 409 });
  Date.now.mock.mockImplementation(() => time + 60000);
  await f.db.push.drain(send);
  assert.deepEqual(delivered, []);
  f.change({ type: "weeks", action: "publish", weeks: [next, week] });
  await f.db.push.drain(send);
  assert.deepEqual(delivered, []);
  f.db.close();
  f.db = store(f.dir);
  assert.equal(f.push(f.first, "status").publicKey, publicKey);
  Date.now.mock.mockImplementation(() => time + 75000);
  await f.db.push.drain(send);
  assert.deepEqual(delivered.sort(), [[android, { day: week }], [endpoint, { day: week, mine: true }]]);
  Date.now.mock.mockImplementation(() => time + 120000);
  await f.db.push.drain(async (device, payload) => { delivered.push([device.endpoint, payload]); return 410; });
  assert.equal(delivered.length, 3);
  assert.equal(delivered[2][0], android);
  assert.equal(f.push(f.other, "status", { endpoint: android }).enabled, false);
  assert.equal(f.push(f.first, "status", { endpoint }).enabled, true);
  assert.doesNotMatch(JSON.stringify(f.db.perform(f.manager, "view", {})), /push\.apple|fcm\.googleapis|p256dh/);
});

test("Test is device-only, revocation cancels delivery and portable backups clear endpoints", async t => {
  const f = fixture(t);
  const time = Date.now();
  t.mock.method(Date, "now", () => time);
  f.enable(f.first, endpoint);
  f.enable(f.other, android);
  f.push(f.first, "test", { endpoint });
  const sent = [];
  const send = async (device, payload) => { sent.push([device.endpoint, payload]); return 204; };
  await f.db.push.test(digest(f.first.session), send);
  assert.deepEqual(sent, [[endpoint, { test: true }]]);
  assert.throws(() => f.push(f.first, "test", { endpoint }), { status: 429 });
  assert.throws(() => f.push(f.other, "test", { endpoint }), { status: 409 });
  f.change(save(week));
  f.change(publish);
  f.change(save(next));
  f.change({ type: "publishMonth", month: "2027-01-01" });
  f.db.perform(f.first, "logout", {});
  Date.now.mock.mockImplementation(() => time + 15000);
  await f.db.push.drain(send);
  assert.deepEqual(sent.slice(1), [[android, { day: next }]]);
  f.push(f.other, "disable");
  assert.equal(f.push(f.other, "status", { endpoint: android }).enabled, false);
  f.enable(f.other, android);
  f.change(save("2027-01-18"));
  f.change({ type: "publish", week: "2027-01-18" });
  const db = new DatabaseSync(join(f.dir, "smalltalk.sqlite"));
  try {
    assert.equal(db.prepare("SELECT count(*) AS n FROM push_outbox").get().n, 1);
    db.exec("PRAGMA foreign_keys=OFF; PRAGMA trusted_schema=OFF; DELETE FROM pin_sessions");
    assert.equal(db.prepare("SELECT count(*) AS n FROM push_devices").get().n, 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM push_outbox").get().n, 0);
  } finally { db.close(); }
});

async function drain(db) {
  const events = [];
  await db.push.drain(async ({ endpoint }, payload) => { events.push([endpoint, payload]); return 204; });
  return events.sort();
}

test("A personal change points to its actual day even after another publication and reauthentication", async t => {
  let now = Date.parse("2026-12-30T16:00:00Z");
  t.mock.method(Date, "now", () => now);
  const f = fixture(t);
  f.enable(f.first, endpoint);
  f.enable(f.other, android);
  const day = "2027-01-07";
  f.change(save(week, [day]));
  f.change(publish);
  const more = save(next);
  more.item.who = "p1";
  f.change(more);
  f.change({ type: "publish", week: next });
  const old = f.first.session;
  f.first.session = f.db.login({ pin: "037" }, LOCAL, old).session;
  assert.equal(f.push(f.first, "status", { endpoint }).enabled, true);
  assert.throws(() => f.db.perform({ session: old, origin: LOCAL }, "view", {}), { status: 401 });
  now += 11000;
  assert.deepEqual(await drain(f.db), [[android, { day: next, mine: true }], [endpoint, { day, mine: true }]]);
  const switched = f.db.login({ pin: "302" }, LOCAL, f.first.session);
  assert.equal(f.push({ session: switched.session, origin: LOCAL }, "status", { account: "p1", endpoint }).enabled, false);
});

test("A pending schedule from the previous release coexists with a swap and is not resent after restart", async t => {
  const now = Date.parse("2026-12-30T16:00:00Z");
  t.mock.method(Date, "now", () => now);
  const f = fixture(t);
  f.change(save(week));
  const other = save(week, ["2027-01-05"]);
  other.item.who = "p1";
  f.change(other);
  f.change(publish);
  f.enable(f.first, endpoint);
  f.enable(f.other, android);
  const sql = new DatabaseSync(join(f.dir, "smalltalk.sqlite"));
  try {
    sql.prepare("UPDATE push_devices SET event=?,day=?,due=? WHERE endpoint=?").run(randomUUID(), week, now, android);
  } finally { sql.close(); }
  const restart = () => { f.db.close(); f.db = store(f.dir); };
  restart();
  const give = f.db.perform(f.first, "view", {}).live[0].id;
  const take = f.db.perform(f.other, "view", {}).live[0].id;
  const change = (user, change) => f.db.perform(user, "change", { change, version: f.db.read().version });
  const { id } = change(f.first, { type: "offer", give, take }).exchanges[0];
  assert.deepEqual(await drain(f.db), [[android, { day: week }], [android, { kind: "swap" }]]);
  restart();
  assert.deepEqual(await drain(f.db), []);
  change(f.other, { type: "answer", id, action: "accept" });
  assert.deepEqual(await drain(f.db), [[android, { kind: "swapped" }], [endpoint, { kind: "swapped" }]]);
});

test("Offers, answers and hours go only to their recipients and do not replay on read", async t => {
  let now = Date.parse("2026-12-30T16:00:00Z");
  t.mock.method(Date, "now", () => now);
  const f = fixture(t);
  f.change(save(week));
  f.change(publish);
  const managerPhone = endpoint + "z";
  f.enable(f.first, endpoint);
  f.enable(f.other, android);
  f.enable(f.manager, managerPhone);
  const change = (user, change) => f.db.perform(user, "change", { change, version: f.db.read().version });
  const give = f.db.perform(f.first, "view", {}).live[0].id;
  const [recipient] = f.db.perform(f.first, "options", { give, mode: "transfer", version: f.db.read().version });
  const offer = () => change(f.first, { type: "transfer", give, recipient }).transfers[0].id;
  const id = offer();
  assert.deepEqual(await drain(f.db), [[android, { kind: "transfer" }]]);
  change(f.other, { type: "seen" });
  assert.deepEqual(await drain(f.db), []);
  change(f.other, { type: "answer", id, action: "decline" });
  assert.deepEqual(await drain(f.db), [[endpoint, { kind: "transfer-declined" }]]);
  change(f.first, { type: "answer", id: offer(), action: "cancel" });
  assert.deepEqual(await drain(f.db), [[android, { kind: "withdrawn" }]]);
  change(f.other, { type: "answer", id: offer(), action: "accept" });
  assert.deepEqual(await drain(f.db), [[android, { kind: "accepted" }],
    [endpoint, { kind: "transferred" }], [managerPhone, { kind: "transferred" }]].sort());
  now = Date.parse("2027-01-05T16:00:00Z");
  for (const hours of ["absent", null, { start: "08:00", end: "15:00" }]) {
    f.change({ type: "confirm", id: give, hours });
    assert.deepEqual(await drain(f.db), [[android, { kind: "hours" }]]);
  }
});

test("New reports reach manager and buyer once, corrections notify only the other reviewer", async t => {
  const f = fixture(t);
  const sign = async (pin, password) => ({ origin: LOCAL, ...await f.db.passwordLogin({ pin, password }, LOCAL) });
  const admin = await sign("908", f.db.protect());
  const password = randomUUID();
  await f.db.setPassword(admin, "buyer-password", { pin: "555", password });
  const buyer = await sign("555", password);
  const staff = await sign("037", f.db.perform(admin, "issue-password", { id: "p0" }).password);
  const enable = (who, account, url) => {
    const { publicKey } = f.db.perform(who, "push", { account, action: "status" });
    f.db.perform(who, "push", { action: "enable", account, publicKey, subscription: subscription(url) });
  };
  enable(admin, "manager", endpoint);
  enable(buyer, "buyer", android);
  enable(staff, "p0", endpoint + "y");
  const call = (who, action, data = {}) => f.db.perform(who, "supplies", { action, ...data });
  const { version } = call(staff, "catalog");
  const data = { shop: 1, version, orderUnit: "шт", order: {}, stock: {}, kamila: {}, needs: ["Лайм"] };
  const submission = { ...data, token: randomUUID() };
  const { id } = call(staff, "submit", submission);
  assert.equal(call(staff, "submit", submission).id, id);
  const report = { kind: "report", shop: 1 };
  assert.deepEqual(await drain(f.db), [[android, report], [endpoint, report]]);
  const fix = { ...data, id, revision: 0, needs: ["Мята"] };
  call(buyer, "correct", fix);
  assert.throws(() => call(admin, "correct", fix), { status: 409 });
  assert.deepEqual(await drain(f.db), [[endpoint, { kind: "correction", shop: 1 }]]);
  call(admin, "correct", { ...data, id, revision: 1 });
  assert.deepEqual(await drain(f.db), [[android, { kind: "correction", shop: 1 }]]);
});
