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

export function pushDevices(db, base, contact, check) {
  // At most one subscription per login and one login per browser. The explicit
  // trigger also strips devices when the offline backup tool clears sessions
  // in a connection that does not enable foreign_keys.
  db.exec('CREATE TABLE IF NOT EXISTS push_devices (' +
    'session TEXT PRIMARY KEY REFERENCES pin_sessions(hash) ON DELETE CASCADE, ' +
    'endpoint TEXT UNIQUE NOT NULL, auth TEXT NOT NULL, p256dh TEXT NOT NULL, ' +
    'event TEXT, day TEXT, due INTEGER, attempts INTEGER NOT NULL DEFAULT 0, ' +
    'last_test INTEGER NOT NULL DEFAULT 0);' +
    'CREATE TRIGGER IF NOT EXISTS clear_device AFTER DELETE ON pin_sessions BEGIN ' +
    'DELETE FROM push_devices WHERE session=OLD.hash; END;');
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

  // This is executed inside the same transaction as the publication. Rapid
  // publications replace a pending signal; drafts and personal data never leave.
  function enqueue(day) {
    run("UPDATE push_devices SET event=?,day=?,due=?,attempts=0 WHERE session IN " +
      "(SELECT hash FROM pin_sessions WHERE expires>?)", randomUUID(), day, Date.now() + 10000, Date.now());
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
      const batch = db.prepare("SELECT d.* FROM push_devices d JOIN pin_sessions s ON d.session=s.hash " +
        "WHERE d.due<=? AND s.expires>? ORDER BY d.due LIMIT 8").all(now, now);
      if (!batch.length) return;
      const active = new Set(JSON.parse(db.prepare("SELECT content FROM roster WHERE id=1").get().content)
        .people.filter(p => !p.archived).map(p => p.id));
      await Promise.all(batch.map(async device => {
        const owner = db.prepare("SELECT uid FROM pin_sessions WHERE hash=?").get(device.session);
        if (!owner || !(active.has(owner.uid) || ["manager", "buyer"].includes(owner.uid))) return forget(device);
        const status = await send(device, { day: device.day }, transport);
        if (status === 410) return forget(device);
        // A slow response must not erase a newer publication.
        const delay = [30000, 120000, 600000, 1800000, 3600000][device.attempts];
        if (status === 204 || !delay)
          run("UPDATE push_devices SET event=NULL,due=NULL,day=NULL WHERE session=? AND event=?", device.session, device.event);
        else
          run("UPDATE push_devices SET due=?,attempts=attempts+1 WHERE session=? AND event=?",
            Date.now() + delay, device.session, device.event);
        if (!delay && status !== 204) console.warn("Пуш не доставлен", status);
      }));
    } finally { busy = false; }
  }
  return { manage, enqueue, drain, test };
}
