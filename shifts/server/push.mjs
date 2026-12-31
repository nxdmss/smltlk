import { createPrivateKey, ECDH, generateKeyPairSync, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validEndpoint } from "./push-relay.mjs";
import { deliver, vapid } from "./web-push.mjs";

function signingKey(base) {
  const name = join(base, "push-vapid.key");
  try { return createPrivateKey(readFileSync(name)); } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  writeFileSync(name, privateKey.export({ type: "pkcs8", format: "pem" }), { flag: "wx", mode: 0o600 });
  return privateKey;
}
function validKeys({ auth, p256dh } = {}) {
  const encoded = (v, n) => typeof v === "string" && v.length === n && Buffer.from(v, "base64url").toString("base64url") === v;
  if (!encoded(auth, 22) || !encoded(p256dh, 87)) return false;
  try {
    const key = Buffer.from(p256dh, "base64url");
    return key[0] === 4 && ECDH.convertKey(key, "prime256v1").equals(key);
  } catch { return false; }
}

// Only these event codes leave the server. Notice titles may contain names,
// and the full text can include hours and private notes.
const noticeKinds = new Map([
  ["Часы изменены", "hours"], ["Часы восстановлены по графику", "hours"], ["Отмечен невыход", "hours"],
  ["Сотрудники обменялись сменами", "swapped"], ["Обмен состоялся", "swapped"],
  ["Смена передана", "transferred"], ["Смена принята", "accepted"],
  ["Предложение отозвано", "withdrawn"], ["Обмен отклонён", "swap-declined"],
  ["Передача смены отклонена", "transfer-declined"], ["Обмен отменён", "swap-cancelled"],
  ["Передача смены отменена", "transfer-cancelled"],
]);

export function pushDevices(db, base, contact, check) {
  // At most one subscription per login and one login per browser. The explicit
  // trigger also strips devices when the offline backup tool clears sessions
  // in a connection that does not enable foreign_keys.
  db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS push_devices (
      session TEXT PRIMARY KEY REFERENCES pin_sessions(hash) ON DELETE CASCADE,
      endpoint TEXT UNIQUE NOT NULL, auth TEXT NOT NULL, p256dh TEXT NOT NULL,
      event TEXT, day TEXT, due INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
      last_test INTEGER NOT NULL DEFAULT 0
    );
    CREATE TRIGGER IF NOT EXISTS clear_device AFTER DELETE ON pin_sessions BEGIN
      DELETE FROM push_devices WHERE session=OLD.hash;
    END;
    CREATE TABLE IF NOT EXISTS push_outbox (
      session TEXT NOT NULL REFERENCES push_devices(session) ON DELETE CASCADE ON UPDATE CASCADE,
      topic TEXT NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL,
      due INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(session,topic)
    );
    CREATE INDEX IF NOT EXISTS push_due ON push_outbox(due);
    CREATE TRIGGER IF NOT EXISTS clear_pending_push AFTER DELETE ON push_devices BEGIN
      DELETE FROM push_outbox WHERE session=OLD.session;
    END;
    -- Preserve pending publications from the schedule-only release.
    INSERT OR IGNORE INTO push_outbox(session,topic,event,payload,due,attempts)
      SELECT session,'schedule',event,json_object('day',day),due,attempts
      FROM push_devices WHERE event IS NOT NULL AND due IS NOT NULL;
    UPDATE push_devices SET event=NULL,day=NULL,due=NULL,attempts=0 WHERE event IS NOT NULL;
    COMMIT;
  `);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = session => db.prepare("SELECT * FROM push_devices WHERE session=?").get(session);
  let keys;
  const signer = () => keys ??= vapid(signingKey(base), contact);

  function manage(session, uid, body) {
    check(body.account === uid, 409, "Аккаунт изменился. Откройте приложение заново.");
    if (body.action === "disable") {
      run("DELETE FROM push_devices WHERE session=?", session);
      return { enabled: false };
    }
    const current = get(session);
    if (body.action === "status") {
      return { publicKey: signer().publicKey, enabled: !!current && current.endpoint === body.endpoint };
    }
    if (body.action === "test") {
      check(current && current.endpoint === body.endpoint, 409, "Включите уведомления заново.");
      const last = db.prepare("SELECT max(last_test) AS t FROM push_devices d JOIN pin_sessions s ON d.session=s.hash WHERE s.uid=?").get(uid);
      check(last.t <= Date.now() - 30000, 429, "Подождите 30 секунд перед следующей проверкой.");
      run("UPDATE push_devices SET last_test=? WHERE session=?", Date.now(), session);
      return { ok: true };
    }
    check(body.action === "enable" && body.publicKey === signer().publicKey, 400, "Обновите страницу и повторите.");
    const { endpoint, keys: subscriptionKeys } = body.subscription ?? {};
    check(validEndpoint(endpoint) && subscriptionKeys && validKeys(subscriptionKeys),
      400, "Браузер вернул неподдерживаемую подписку.");
    const { auth, p256dh } = subscriptionKeys;
    if (current?.endpoint === endpoint && current.auth === auth && current.p256dh === p256dh)
      return { enabled: true };
    run("DELETE FROM push_devices WHERE session=? OR endpoint=?", session, endpoint);
    run("INSERT INTO push_devices(session,endpoint,auth,p256dh,last_test) VALUES(?,?,?,?,?)",
      session, endpoint, auth, p256dh, current?.last_test ?? 0);
    return { enabled: true };
  }

  // Logout, access revocation and account deletion also remove pending messages.
  const queue = db.prepare(`
    INSERT INTO push_outbox(session,topic,event,payload,due)
      SELECT d.session,?,?,?,? FROM push_devices d JOIN pin_sessions s ON d.session=s.hash
      WHERE (? IS NULL OR s.uid=?)
    ON CONFLICT(session,topic) DO UPDATE SET event=excluded.event,due=excluded.due,attempts=0,
      payload=CASE WHEN excluded.topic='schedule' AND push_outbox.attempts=0
        AND json_extract(push_outbox.payload,'$.mine')=1 AND json_extract(excluded.payload,'$.mine') IS NULL
        THEN push_outbox.payload ELSE excluded.payload END
  `);
  function enqueue(uid, topic, payload, delay = 0) {
    queue.run(topic, randomUUID(), JSON.stringify(payload), Date.now() + delay, uid, uid);
  }
  // Snapshot ids before applyChange. Queue just the new entries, in the same
  // transaction as the inbox. Reading the bell never replays old notices.
  function watchInbox(roster) {
    const notices = new Set(roster.notices.map(n => n.id));
    const offers = new Set(roster.swaps?.map(s => s.id));
    return day => {
      if (day) enqueue(null, "schedule", { day }, 10000);
      const personal = new Map();
      for (const notice of roster.notices) {
        if (notices.has(notice.id)) continue;
        if (day && notice.shiftDay) {
          const prior = personal.get(notice.who);
          if (!prior || notice.shiftDay < prior) personal.set(notice.who, notice.shiftDay);
        } else {
          const kind = noticeKinds.get(notice.title.split(" · ")[0]) ?? "notice";
          enqueue(notice.who, "notice:" + notice.id, { kind });
        }
      }
      // One alert even if the whole month was edited for this employee.
      for (const [who, shiftDay] of personal) enqueue(who, "schedule", { day: shiftDay, mine: true }, 10000);
      for (const s of roster.swaps ?? []) {
        if (!offers.delete(s.id)) enqueue(s.to, "offer:" + s.id, { kind: s.take === null ? "transfer" : "swap" });
      }
      for (const id of offers) run("DELETE FROM push_outbox WHERE topic=?", "offer:" + id);
    };
  }
  function report(id, shop, correctedBy) {
    const topic = "report:" + id;
    // A correction marks the editor's copy read and the other copy unread.
    if (correctedBy) run("DELETE FROM push_outbox WHERE topic=?", topic);
    for (const uid of ["manager", "buyer"]) {
      if (uid !== correctedBy) enqueue(uid, topic, { kind: correctedBy ? "correction" : "report", shop });
    }
  }
  function forget(device) {
    run("DELETE FROM push_devices WHERE session=? AND endpoint=?", device.session, device.endpoint);
  }
  async function send(device, payload, transport) {
    try {
      return await transport(device, payload, signer());
    } catch { return 503; }
  }
  async function test(session, transport = deliver) {
    const device = get(session);
    check(device, 409, "Включите уведомления заново.");
    const status = await send(device, { test: true }, transport);
    if (status === 410) forget(device);
    check(status !== 410, 409, "Подписка истекла. Включите уведомления заново.");
    check(status === 204, 503, "Сервис уведомлений недоступен. Повторите позже.");
    return { ok: true };
  }

  let busy = false;
  async function drain(transport = deliver) {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      const batch = db.prepare("SELECT q.*,d.endpoint,d.auth,d.p256dh,s.uid FROM push_outbox q " +
        "JOIN push_devices d ON d.session=q.session JOIN pin_sessions s ON s.hash=q.session " +
        "WHERE q.due<=? ORDER BY q.due,q.rowid LIMIT 8").all(now);
      if (!batch.length) return;
      const active = new Set(JSON.parse(db.prepare("SELECT content FROM roster WHERE id=1").get().content)
        .people.filter(p => !p.archived).map(p => p.id));
      await Promise.all(batch.map(async device => {
        if (!active.has(device.uid) && !["manager", "buyer"].includes(device.uid)) return forget(device);
        const status = await send(device, JSON.parse(device.payload), transport);
        if (status === 410) return forget(device);
        // A slow response must not erase a newer publication.
        const delay = [30000, 120000, 600000, 1800000, 3600000][device.attempts];
        if (status === 204 || !delay)
          run("DELETE FROM push_outbox WHERE session=? AND event=?", device.session, device.event);
        else
          run("UPDATE push_outbox SET due=?,attempts=attempts+1 WHERE session=? AND event=?",
            Date.now() + delay, device.session, device.event);
        if (!delay && status !== 204) console.warn("Пуш не доставлен", status);
      }));
    } finally { busy = false; }
  }
  return { manage, watchInbox, report, drain, test };
}
