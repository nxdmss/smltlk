import { supplies } from "./supplies.mjs";
import { academy } from "./academy.mjs";
import { pushDevices } from "./push.mjs";
import { gunzipSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  pbkdf2,
  pbkdf2Sync,
  timingSafeEqual,
} from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  applyChange,
  project,
  Invalid,
  moscowNow,
  newPasswordError,
  displayName,
  swapOptions,
  transferOptions,
  transferCandidates,
} from "./domain.mjs";

export const DOMAIN = process.env.ST_DOMAIN || "shifts.example.com";
export const LOCAL = "http://127.0.0.1:18084";
export const PUBLIC = "https://" + DOMAIN;
export const randomToken = () => randomBytes(32).toString("base64url");
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function requireValue(ok, status, msg) {
  if (!ok) throw new Refused(status, msg);
}
const countByOwner = (d, id) =>
  d.people.some((p) => p.id === id && !p.archived);
const msgPin = "Код должен состоять из трёх цифр.";
const conflict = "График изменился. Обновите данные и повторите действие.";
const invalid = "Неверный код.";
const duplicate = "Код уже занят. Выберите другой.";
// Refresh the browser cookie on each visit. Server sessions have no timer.
export const sessionSeconds = 400 * 24 * 60 * 60;

const derive = promisify(scrypt);
const derivePin = promisify(pbkdf2);
const passwordTag = (value) => digest("smalltalk/access/v1/" + value);
const manualTag = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/;
const generated = /^[A-Za-z0-9_-]{24}$/;
const normalizePassword = value => typeof value === "string" && value.length <= 256 && value.isWellFormed()
  ? value.normalize("NFC") : "";
const hashPassword = (value, salt) => derive(value, Buffer.from(salt, "hex"), 32,
  { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });

async function passwordMatches(value, tag = "") {
  // Old random credentials remain valid until explicitly replaced.
  if (generated.test(value) && /^[a-f0-9]{64}$/.test(tag) &&
      timingSafeEqual(Buffer.from(tag, "hex"), Buffer.from(passwordTag(value), "hex"))) return true;
  const parsed = manualTag.exec(tag);
  // Also do one derivation on an unknown PIN.
  const derived = await hashPassword(value, parsed?.[1] ?? "0".repeat(32));
  return !!parsed && timingSafeEqual(derived, Buffer.from(parsed[2], "hex"));
}

// Keys live in the installation's data volume, outside SQLite snapshots.
function localKey(dir, filename) {
  const name = join(dir, filename);
  if (!existsSync(name)) {
    try {
      writeFileSync(name, randomBytes(32), { flag: "wx", mode: 0o600 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  const key = readFileSync(name);
  if (key.length !== 32) throw new Error("Повреждён файл " + filename + ".");
  return key;
}
// Only the fingerprint of a single, private release is shipped with the code.
// It commits to both the random one-use secret and the exact compressed book.
const recipeRelease = "44bd23c110e2676a2be9fa68ef7aab033c90141b59238e1f6186dccd08c0d50c";
export const fileName = "smalltalk.sqlite";

export function store(
  base = process.env.ST_DATA || "./data",
  backupDir = process.env.ST_BACKUPS || "./backups",
) {
  base = resolve(base);
  backupDir = resolve(backupDir);
  if (process.env.ST_REQUIRE_SECURE === "1" &&
      [fileName, "login-index.key", "staff-codes.key"].some(name => !existsSync(join(base, name))))
    throw Error("Нет полной базы и ключей. Запуск запрещён.");
  mkdirSync(base, { recursive: true, mode: 0o700 });
  const key = localKey(base, "login-index.key");
  const staffKey = localKey(base, "staff-codes.key");
  const keyId = digest(key);
  const lookup = (pin) => createHmac("sha256", key).update(pin).digest("hex");
  const db = new DatabaseSync(join(base, fileName));
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS roster(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL, content TEXT NOT NULL,source TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier BLOB NOT NULL);
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS recipe_book (
      id INTEGER PRIMARY KEY CHECK(id=1), content TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_index (
      uid TEXT PRIMARY KEY REFERENCES accounts(uid) ON DELETE CASCADE,
      key_id TEXT NOT NULL, salt TEXT NOT NULL, tag TEXT NOT NULL, UNIQUE(key_id,tag)
    );
    CREATE TABLE IF NOT EXISTS staff_codes (
      uid TEXT PRIMARY KEY REFERENCES accounts(uid) ON DELETE CASCADE CHECK(uid <> 'manager'),
      sealed BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pin_sessions (
      hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(uid) ON DELETE CASCADE,
      scope TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pin_sessions_uid ON pin_sessions(uid);
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS grants;
    COMMIT;
  `);
  const push = pushDevices(db, base, PUBLIC, requireValue);
  const orders = supplies(db, requireValue, push.report);
  const training = academy(db, requireValue, orders.catalog);
  const run = (s, ...params) => db.prepare(s).run(...params);
  const first = (s, ...params) => db.prepare(s).get(...params);
  // Zero means "until revoked". Carry over only still-valid sessions from
  // older builds. Expired tokens must never become valid again on restart.
  tx(() => {
    const now = Date.now();
    run("DELETE FROM pin_sessions WHERE expires<>0 AND expires<=?", now);
    run("UPDATE pin_sessions SET expires=0 WHERE expires>?", now);
  });
  // Persist the switch in SQLite. Clearing an environment variable or changing
  // the deployment must never turn PIN-only login back on for migrated data.
  const secure = () => !!first("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='access_keys'");
  const ready = () => secure() && !!first("SELECT 1 FROM access_keys WHERE uid='manager'");
  function replacePassword(uid, tag) {
    run("INSERT INTO access_keys(uid,tag) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET tag=excluded.tag",
      uid, tag);
    revoke(uid);
  }
  function issue(uid) {
    const password = randomBytes(18).toString("base64url");
    replacePassword(uid, passwordTag(password));
    return password;
  }
  function protect(rotate = false) {
    return tx(() => {
      requireValue(read() && first("SELECT 1 FROM accounts WHERE uid='manager'"), 409, "Нет администратора.");
      requireValue(rotate ? secure() : !secure(), 409, "Проверьте режим входа.");
      if (!rotate) {
        db.exec("CREATE TABLE access_keys(uid TEXT PRIMARY KEY REFERENCES accounts(uid) ON DELETE CASCADE,tag TEXT NOT NULL UNIQUE)");
        run("DELETE FROM pin_sessions");
      }
      return issue("manager");
    });
  }
  function tx(callback) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = callback();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const read = () =>
    first("SELECT content,version,source FROM roster WHERE id=1");
  const revoke = (uid) => run("DELETE FROM pin_sessions WHERE uid=?", uid);
  function remember(uid, salt, tag) {
    run(
      "INSERT INTO login_index(uid,key_id,salt,tag) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET key_id=excluded.key_id,salt=excluded.salt,tag=excluded.tag",
      uid,
      keyId,
      salt,
      tag,
    );
  }
  // Only store codes explicitly issued by an operator. Authentication continues
  // to use the salted verifier, including for accounts created before this table.
  function storeStaffCode(uid, salt, code) {
    if (uid === "manager") return;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", staffKey, iv);
    cipher.setAAD(Buffer.from(JSON.stringify([uid, salt])));
    const sealed = Buffer.concat([iv, cipher.update(code, "utf8"), cipher.final(), cipher.getAuthTag()]);
    run(
      "INSERT INTO staff_codes(uid,sealed) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET sealed=excluded.sealed",
      uid, sealed,
    );
  }
  function readStaffCode(uid) {
    const row = first(
      "SELECT a.salt, c.sealed FROM accounts a JOIN staff_codes c ON c.uid=a.uid WHERE a.uid=?",
      uid,
    );
    if (!row || row.sealed.length !== 31) return null;
    const { sealed, salt } = row;
    const decipher = createDecipheriv("aes-256-gcm", staffKey, sealed.subarray(0, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([uid, salt])));
    decipher.setAuthTag(sealed.subarray(-16));
    try {
      return Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]).toString("utf8");
    } catch {
      // Older versions may have changed the PIN, or the backup came from another PC.
      return null;
    }
  }
  // Old rows get indexed lazily, using only the PIN supplied by their owner.
  // Never pick a role by order when two legacy credentials happen to match.
  function matches(pin) {
    const tag = lookup(pin);
    const candidates = db
      .prepare(
        "SELECT a.* FROM accounts a LEFT JOIN login_index i ON i.uid=a.uid " +
          "WHERE i.uid IS NULL OR i.key_id<>? OR i.salt<>a.salt OR i.tag=?",
      )
      .all(keyId, tag);
    return candidates.filter((row) =>
      timingSafeEqual(
        row.verifier,
        pbkdf2Sync(pin, row.salt, 600000, 32, "sha256"),
      ),
    );
  }
  function setPin(uid, pin, preserveSame = false) {
    requireValue(typeof pin === "string" && /^\d{3}$/.test(pin), 400, msgPin);
    const found = matches(pin);
    if (found.some((row) => row.uid !== uid)) throw new Invalid(duplicate);
    if (preserveSame && found.length) {
      remember(uid, found[0].salt, lookup(pin));
      storeStaffCode(uid, found[0].salt, pin);
      return;
    }
    const salt = randomToken();
    const verifier = pbkdf2Sync(pin, salt, 600000, 32, "sha256");
    revoke(uid);
    run(
      "INSERT INTO accounts VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET salt=excluded.salt,verifier=excluded.verifier",
      uid,
      salt,
      verifier,
    );
    remember(uid, salt, lookup(pin));
    storeStaffCode(uid, salt, pin);
  }
  function init({ data, source }, admin, own) {
    return tx(() => {
      requireValue(!read(), 409, "График уже создан.");
      setPin("manager", admin);
      setPin("p0", own);
      run("INSERT INTO roster VALUES(1,1,?,?)", JSON.stringify(data), source);
    });
  }
  function migrate({ data, source }) {
    return tx(() => {
      requireValue(!secure(), 403, "Здесь нужен полный перенос базы.");
      requireValue(read(), 400, "Сначала запустите START.cmd");
      run("DELETE FROM accounts WHERE uid NOT IN ('manager','p0')");
      run("DELETE FROM pin_sessions");
      run(
        "UPDATE roster SET content=?,version=version+1,source=? WHERE id=1",
        JSON.stringify(data),
        source,
      );
    });
  }
  const accountIds = () =>
    new Set(
      db
        .prepare("SELECT uid FROM accounts")
        .all()
        .map((row) => row.uid),
    );
  // Local operator command only. Attach access to an existing roster entry
  // without rewriting its history or taking an occupied code from anyone.
  function enroll(name, pin) {
    return tx(() => {
      const row = read();
      requireValue(row, 400, "Сначала запустите START.cmd.");
      requireValue(
        typeof name === "string" && name.trim(),
        400,
        "Укажите имя сотрудника.",
      );
      requireValue(typeof pin === "string" && /^\d{3}$/.test(pin), 400, msgPin);
      const data = JSON.parse(row.content);
      const normalize = (s) =>
        s
          .trim()
          .replace(/\s+/g, " ")
          .toLocaleLowerCase("ru")
          .replace(/ё/g, "е");
      const found = data.people.filter(
        (p) => normalize(displayName(p.name)) === normalize(displayName(name)),
      );
      requireValue(
        found.length <= 1 && !found[0]?.archived,
        400,
        "Проверьте профиль в разделе «Команда».",
      );
      let person = found[0];
      if (person && accountIds().has(person.id)) {
        const owners = matches(pin);
        requireValue(
          owners.length === 1 && owners[0].uid === person.id,
          409,
          "У сотрудника уже есть другой код. Измените его в профиле.",
        );
        storeStaffCode(person.id, owners[0].salt, pin);
        return person.name;
      }
      if (!person) {
        applyChange(
          data,
          {
            type: "person",
            person: { name, job: "Без статуса", code: "", email: "", id: "" },
          },
          "",
          true,
          moscowNow(),
        );
        person = data.people.at(-1);
      }
      setPin(person.id, pin);
      run(
        "UPDATE roster SET content=?,version=version+1 WHERE id=1",
        JSON.stringify(data),
      );
      return person.name;
    });
  }
  function view(row, uid) {
    const data = JSON.parse(row.content);
    if (uid === "buyer") requireValue(!data.people.some(p => p.id === uid), 403, invalid);
    requireValue(uid === "manager" || (uid === "buyer" ? ready() : countByOwner(data, uid)), 403, invalid);
    const v = project(
      data,
      uid === "manager",
      uid === "manager" ? "" : uid,
      uid === "manager",
      row.version,
      moscowNow(),
    );
    v.supplies = orders.state(uid);
    if (v.admin) {
      const ids = accountIds();
      v.people = v.people.map((p) => ({
        ...p,
        code: "",
        email: "",
        hasPin: ids.has(p.id),
      }));
    }
    return v;
  }
  function login({ pin }, origin, previous = "") {
    requireValue(origin === LOCAL || origin === PUBLIC, 403, "Неверный адрес.");
    requireValue(typeof pin === "string" && /^\d{3}$/.test(pin), 400, msgPin);
    return tx(() => {
      requireValue(!secure() && process.env.ST_REQUIRE_SECURE !== "1", 403, "Проверьте код и пароль.");
      const found = matches(pin);
      requireValue(found.length === 1, 403, invalid);
      return grant(found[0], pin, origin, previous);
    });
  }
  async function passwordLogin({ pin, password }, origin, previous = "", forBuy = false) {
    const denied = "Проверьте код и пароль.";
    requireValue(origin === LOCAL || origin === PUBLIC, 403, "Неверный адрес.");
    requireValue(typeof pin === "string" && /^\d{3}$/.test(pin), 400, msgPin);
    const value = normalizePassword(password);
    requireValue(ready() && value, 403, denied);
    // PIN lookup selects the salted verifier. Never index a chosen password by a fast digest.
    const account = first(
      "SELECT a.*, k.tag FROM accounts a JOIN access_keys k ON k.uid=a.uid " +
      "JOIN login_index i ON i.uid=a.uid AND i.salt=a.salt WHERE i.key_id=? AND i.tag=?",
      keyId, lookup(pin),
    ) ?? (generated.test(value) && first(
      "SELECT a.*, k.tag FROM accounts a JOIN access_keys k ON k.uid=a.uid WHERE k.tag=?", passwordTag(value),
    ));
    requireValue(await passwordMatches(value, account?.tag), 403, denied);
    requireValue(timingSafeEqual(account.verifier, await derivePin(pin, account.salt, 600000, 32, "sha256")), 403, denied);
    return tx(() => {
      // Another request may have reset this code or password during the asynchronous work.
      requireValue(first("SELECT 1 FROM accounts a JOIN access_keys k ON k.uid=a.uid WHERE a.uid=? AND a.salt=? AND k.tag=?",
        account.uid, account.salt, account.tag), 403, denied);
      if (forBuy) {
        requireValue(account.uid === "manager", 403, denied);
        // A Buy session cannot unlock the staff API, even with a renamed cookie.
        const scope = origin + "/buy/";
        const session = randomToken();
        if (previous) run("DELETE FROM pin_sessions WHERE hash=? AND scope=?", digest(previous), scope);
        run("INSERT INTO pin_sessions VALUES(?,?,?,0)", digest(session), account.uid, scope);
        return { session };
      }
      return grant(account, pin, origin, previous);
    });
  }
  function grant(account, pin, origin, previous) {
    const { uid, salt } = account;
    const result = view(read(), uid);
    remember(uid, salt, lookup(pin));
    const session = randomToken();
    run("INSERT INTO pin_sessions VALUES(?,?,?,0)", digest(session), uid, origin);
    if (previous) {
      const old = digest(previous);
      // Re-authentication in the same profile also preserves undelivered pushes.
      run("UPDATE push_devices SET session=? WHERE session=? AND EXISTS " +
        "(SELECT 1 FROM pin_sessions WHERE hash=? AND uid=? AND scope=?)", digest(session), old, old, uid, origin);
      run("DELETE FROM pin_sessions WHERE hash=? AND scope=?", old, origin);
    }
    return { session, view: result };
  }
  function identity(auth) {
    const row = first(
      "SELECT uid FROM pin_sessions WHERE hash=? AND scope=? AND (expires=0 OR expires>?)",
      digest(auth.session),
      auth.origin,
      Date.now(),
    );
    requireValue(row, 401, "Войдите снова.");
    return row.uid;
  }
  function canOpenBuy(session, origin) {
    if (!session) return false;
    try {
      return identity({ session, origin: origin + "/buy/" }) === "manager";
    } catch (error) {
      if (error instanceof Refused && error.status === 401) return false;
      throw error;
    }
  }
  async function setPassword(auth, path, body) {
    const self = path === "manager-password";
    const buyer = path === "buyer-password";
    const uid = self ? "manager" : buyer ? "buyer" : body.id;
    function target() {
      requireValue(ready() && identity(auth) === "manager", 403, "Только для администратора.");
      if (buyer) {
        requireValue(!JSON.parse(read().content).people.some(p => p.id === uid), 409, "Этот идентификатор занят.");
        requireValue(typeof body.pin === "string" && /^\d{3}$/.test(body.pin), 400, msgPin);
        return first("SELECT salt,tag FROM accounts JOIN access_keys USING(uid) WHERE uid='buyer'") ?? {};
      }
      if (!self) {
        requireValue(path === "staff-password" && typeof uid === "string" && uid !== "manager" && uid !== "buyer" &&
          countByOwner(JSON.parse(read().content), uid), 404, "Сотрудник не найден.");
      }
      const account = first(
        "SELECT a.salt,k.tag FROM accounts a JOIN login_index i ON i.uid=a.uid AND i.salt=a.salt " +
        "LEFT JOIN access_keys k ON k.uid=a.uid WHERE a.uid=? AND i.key_id=?", uid, keyId);
      requireValue(account, 409, "Сначала сохраните код входа в карточке сотрудника.");
      return account;
    }
    const before = target();
    const value = normalizePassword(body.password);
    const error = newPasswordError(value);
    requireValue(!error, 400, error);
    if (self) {
      const current = normalizePassword(body.current);
      requireValue(current && await passwordMatches(current, before.tag), 403, "Неверный текущий пароль.");
      requireValue(current !== value, 400, "Введите другой пароль.");
    } else if (before.tag) {
      requireValue(!await passwordMatches(value, before.tag), 400, "Этот пароль уже используется.");
    }
    const salt = randomBytes(16).toString("hex");
    const hash = await hashPassword(value, salt);
    return tx(() => {
      const now = target();
      requireValue(before.salt === now.salt && before.tag === now.tag, 409, "Данные входа изменились. Откройте форму заново.");
      if (buyer) setPin(uid, body.pin, true);
      replacePassword(uid, "scrypt-v1:" + salt + ":" + hash.toString("hex"));
      return { ok: true };
    });
  }
  function recipeCount() {
    return first("SELECT json_array_length(content, '$.cards') AS n FROM recipe_book WHERE id=1")?.n ?? 0;
  }
  // This is the entire public surface of the recipe book. Build new objects,
  // never forward a recipe, its ingredients, notes, preparation or references.
  function guestMenu() {
    const row = first("SELECT content FROM recipe_book WHERE id=1");
    if (!row) return [];
    const groups = new Set(["new", "classic", "cold", "sweet", "shake", "tea"]);
    return JSON.parse(row.content).cards
      .filter(c => groups.has(c.group) && typeof c.name === "string" &&
        typeof c.id === "string" && /^[a-z0-9-]+$/.test(c.id))
      .map(({ id, name, group, variants }) => ({
        id, name, group,
        sizes: [...new Set(variants.map(v => v.label)
          .filter(label => typeof label === "string" &&
            /^(?:[1-9]\d{1,3}\s*мл|маленький|средний|обычный|большой|одинарный|двойной)$/iu.test(label.trim()))
          .map(label => label.trim()))],
      }));
  }
  function installRecipes({ secret, payload }) {
    // No general import or overwrite. Authenticate the release before decompressing.
    requireValue(
      typeof secret === "string" && /^[A-Za-z0-9_-]{43}$/.test(secret) &&
        typeof payload === "string" && digest(secret + "." + payload) === recipeRelease,
      403, "Выпуск не подтверждён.",
    );
    const content = gunzipSync(Buffer.from(payload, "base64"), {
      maxOutputLength: 128 * 1024,
    }).toString("utf8");
    requireValue(JSON.parse(content).cards.length === 56, 400, "Неполный каталог.");
    run("INSERT OR IGNORE INTO recipe_book(id,content) VALUES (1,?)", content);
    return { count: recipeCount() };
  }
  function perform(auth, path, body) {
    const op = () => {
      if (path === "logout") {
        run(
          "DELETE FROM pin_sessions WHERE hash=? AND scope=?",
          digest(auth.session),
          auth.origin,
        );
        return { ok: true };
      }
      const uid = identity(auth);
      const manager = uid === "manager";
      const row = read();
      if (path === "resume" || path === "view") return view(row, uid);
      if (path === "push") {
        requireValue(manager || (uid === "buyer" ? ready() : countByOwner(JSON.parse(row.content), uid)), 403, invalid);
        return push.manage(digest(auth.session), uid, body);
      }
      if (path === "buyer-access") {
        requireValue(manager && ready(), 403, "Только для администратора.");
        requireValue(!JSON.parse(row.content).people.some(p => p.id === "buyer"), 409, "Этот идентификатор занят.");
        if (body.disable === true) run("DELETE FROM accounts WHERE uid='buyer'");
        return { active: accountIds().has("buyer"), code: readStaffCode("buyer") };
      }
      if (uid === "buyer") {
        requireValue(ready() && path === "supplies" && !JSON.parse(row.content).people.some(p => p.id === uid),
          403, "Недоступно для этого профиля.");
        return orders.handle(uid, [], body);
      }
      const d = JSON.parse(row.content);
      requireValue(manager || countByOwner(d, uid), 403, invalid);
      if (path === "supplies") return orders.handle(uid, d.people, body);
      if (path === "academy") return training.handle(uid, body);
      if (path === "staff-code" || path === "issue-password") {
        requireValue(manager, 403, "Только для администратора.");
        requireValue(
          typeof body.id === "string" && body.id !== "manager" && countByOwner(d, body.id),
          404, "Сотрудник не найден.",
        );
        if (path === "issue-password") {
          requireValue(ready() && accountIds().has(body.id), 403, "Сначала сохраните код входа.");
          return { password: issue(body.id) };
        }
        return { code: readStaffCode(body.id), ...(secure() ? {
          issued: !!first("SELECT 1 FROM access_keys WHERE uid=?", body.id),
        } : {}) };
      }
      if (path === "recipes") {
        const book = first("SELECT content FROM recipe_book WHERE id=1");
        requireValue(book, 503, "Техкарты загружаются. Попробуйте ещё раз через минуту.");
        return JSON.parse(book.content);
      }
      if (path === "options") {
        requireValue(!manager, 403, "Доступно только сотрудникам.");
        requireValue(body.version === row.version, 409, conflict);
        const options =
          body.mode === "recipients"
            ? transferCandidates
            : body.mode === "transfer" ? transferOptions : swapOptions;
        return options(d, uid, body.give, moscowNow(), accountIds());
      }
      const change = body.change;
      requireValue(
        path === "change" && change && typeof change.type === "string",
        400,
        "Неизвестная операция.",
      );
      requireValue(
        manager
          ? !["offer", "transfer", "answer"].includes(change.type)
          : ["seen", "offer", "transfer", "answer"].includes(change.type),
        403,
        "Недоступно для этого профиля.",
      );
      // Reading the inbox and answering a specific request cannot edit
      // unrelated rows. Answers revalidate both duties inside this transaction.
      if (change.type !== "seen" && change.type !== "answer")
        requireValue(body.version === row.version, 409, conflict);
      let reset;
      if (change.type === "person") {
        const p = change.person;
        requireValue(
          p &&
            typeof p.id === "string" &&
            typeof p.code === "string" &&
            (!p.code || /^\d{3}$/.test(p.code)),
          400,
          msgPin,
        );
        if (!p.id) requireValue(p.code, 400, "Укажите код сотрудника.");
        reset = p.code;
        change.person = {
          name: p.name,
          skill: p.skill,
          badge: p.badge,
          sheetColor: p.sheetColor,
          planPreference: p.planPreference,
          id: p.id,
          code: "",
          email: "",
        };
      }
      const queueNotifications = push.watchInbox(d);
      const publishedDay = applyChange(
        d,
        change,
        manager ? "" : uid,
        manager,
        moscowNow(),
        change.type === "offer" || change.type === "transfer"
          ? accountIds()
          : undefined,
      );
      if (reset) setPin(change.person.id || d.people.at(-1).id, reset, true);
      const content = JSON.stringify(d);
      if (change.type === "seen" && content === row.content)
        return view(row, uid);
      requireValue(
        run(
          "UPDATE roster SET content=?,version=version+1 WHERE id=1 AND version=?",
          content,
          row.version,
        ).changes,
        409,
        conflict,
      );
      queueNotifications(manager && publishedDay);
      return view({ content, version: row.version + 1 }, uid);
    };
    return ["resume", "view", "options", "recipes", "staff-code"].includes(path) ? op() : tx(op);
  }
  function backup({ daily = false } = {}) {
    requireValue(!secure(), 403, "Используйте зашифрованные резервные копии.");
    mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    const stamp = new Date().toISOString().replaceAll(":", "-");
    const filename = daily
      ? "daily-" + stamp.slice(0, 10) + ".sqlite"
      : "manual-" + stamp + ".sqlite";
    const target = join(backupDir, filename);
    if (daily && existsSync(target)) return filename;
    const tmp = join(backupDir, ".snapshot-" + randomToken());
    run("VACUUM INTO ?", tmp);
    const checkDb = new DatabaseSync(tmp, { readOnly: true });
    try {
      if (
        checkDb.prepare("PRAGMA integrity_check").get().integrity_check !== "ok"
      )
        throw Error("Ошибка проверки копии.");
    } finally {
      checkDb.close();
    }
    renameSync(tmp, target);
    if (daily) {
      const files = readdirSync(backupDir)
        .filter((x) => /^daily-\d{4}-\d{2}-\d{2}\.sqlite$/.test(x))
        .sort();
      for (const file of files.slice(0, -14)) unlinkSync(join(backupDir, file));
    }
    return filename;
  }
  function restore(file) {
    requireValue(!secure(), 403, "Используйте полное восстановление.");
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      requireValue(
        copy.prepare("PRAGMA integrity_check").get().integrity_check === "ok",
        400,
        "Копия повреждена.",
      );
      const saved = copy.prepare("SELECT * FROM roster WHERE id=1").get();
      const accounts = copy.prepare("SELECT * FROM accounts").all();
      const codes = copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='staff_codes'").get()
        ? copy.prepare("SELECT uid,sealed FROM staff_codes WHERE uid <> 'manager'").all()
        : [];
      const book = copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recipe_book'").get()
        ? copy.prepare("SELECT content FROM recipe_book WHERE id=1").get()
        : null;
      const data = JSON.parse(saved.content);
      requireValue(
        Array.isArray(data.live) &&
          Array.isArray(data.people) &&
          accounts.some((a) => a.uid === "manager") &&
          accounts.some((a) => a.uid === "p0"),
        400,
        "Неверный формат копии.",
      );
      tx(() => {
        orders.restore(copy);
        if (book) run("INSERT OR IGNORE INTO recipe_book(id,content) VALUES(1,?)", book.content);
        run("DELETE FROM accounts");
        run("DELETE FROM roster");
        run(
          "INSERT INTO roster VALUES (1,?,?,?)",
          saved.version + 1,
          saved.content,
          saved.source,
        );
        for (const a of accounts)
          run("INSERT INTO accounts VALUES (?,?,?)", a.uid, a.salt, a.verifier);
        for (const c of codes)
          run("INSERT INTO staff_codes(uid,sealed) VALUES(?,?)", c.uid, c.sealed);
        training.restore(copy);
      });
    } finally {
      copy.close();
    }
  }
  return {
    push,
    secure,
    ready,
    protect,
    read,
    init,
    restore,
    enroll,
    login,
    passwordLogin,
    canOpenBuy,
    setPassword,
    perform,
    recipeCount,
    guestMenu,
    installRecipes,
    backup,
    migrate,
    reset: (uid, pin) => tx(() => setPin(uid, pin)),
    close: () => db.close(),
  };
}
