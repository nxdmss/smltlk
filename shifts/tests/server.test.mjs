import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { request } from "node:http";
import { store, LOCAL, PUBLIC, DOMAIN } from "../server/store.mjs";
import { imported, loadSchedule } from "../server/import.mjs";
import { application } from "../server/app.mjs";

const root = () => mkdtempSync(join(tmpdir(), "smalltalk-test-"));
const base = loadSchedule();
base.data.people = Array.from({ length: 4 }, (_, i) => ({
  id: "p" + i,
  name: "Бариста" + (i + 1),
  job: "Бариста",
  skill: "barista",
  code: "",
  email: "",
}));
base.data.published = ["2026-12-28"];
base.data.live = [
  ["07:30", "15:00"],
  ["15:00", "23:00"],
].map(([start, end], i) => ({
  id: "test" + i,
  day: "2026-12-28",
  who: "p0",
  shop: 0,
  mark: "К",
  note: "",
  start,
  end,
}));
const future = new Date(Date.now() + 60 * 86400000);
future.setUTCDate(future.getUTCDate() - ((future.getUTCDay() + 6) % 7));
const nextWeek = future.toISOString().slice(0, 10);
const localCode = "873",
  staffCode = "013";
test("The worker can import the private export including a full day, confirmed times, drafts and weekly patterns", () => {
  const roster = structuredClone(base.data);
  roster.live[0].actual = { start: "07:40", end: "14:55" };
  roster.live[1].absent = true;
  roster.drafts = {
    "2026-12-28": roster.live.filter((s) => s.day === "2026-12-28"),
  };
  roster.draftPatterns = {
    "2026-12-28": {
      0: [
        { start: "07:40", end: "15:00" },
        { start: "15:00", end: "23:00" },
      ],
    },
  };
  roster.people[0].code = "789";
  roster.people[0].email = "example@example.invalid";
  roster.people[0].sheetColor = "#8ffed1";
  const file = { format: "smalltalk-roster-v1", version: 19, roster };
  const data = imported(file);
  assert.deepEqual(data.live, roster.live);
  assert.deepEqual(data.drafts, roster.drafts);
  assert.deepEqual(data.draftPatterns, roster.draftPatterns);
  assert.equal(data.people[0].code, "");
  assert.equal(data.people[0].email, "");
  assert.equal(data.people[0].sheetColor, "#8FFED1");
  assert.equal(data.notices.length, 0);
  assert.equal(data.live.length, 2);
  assert.equal(data.people.filter((p) => !p.archived).length, 4);
  roster.live[0].shop = 18;
  assert.throws(() => imported(file));
});
test("Database survives restarts, backup is restorable without reusing old device permissions, only one setup", (t) => {
  const dir = root();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const open = () => store(join(dir, "db"), join(dir, "copies"));
  let db = open();
  db.init(base, localCode, staffCode);
  assert.throws(() => db.init(base, localCode, staffCode));
  const first = db.backup({ daily: true });
  assert.equal(first, db.backup({ daily: true }));
  assert.equal(readdirSync(join(dir, "copies")).length, 1);
  db.close();
  db = open();
  const a = db.login({ pin: localCode }, LOCAL);
  const auth = { ...a, origin: LOCAL };
  const newView = db.perform(auth, "change", {
    version: 1,
    change: {
      type: "save",
      dates: [nextWeek],
      week: nextWeek,
      item: {
        day: nextWeek,
        id: "",
        shop: 0,
        start: "07:30",
        end: "15:00",
        who: "p0",
        mark: "Э",
        note: "",
      },
    },
  });
  assert.equal(newView.drafts[nextWeek].length, 1);
  const manual = db.backup();
  db.close();
  db = open();
  assert.equal(db.read().version, 2);
  db.restore(join(dir, "copies", first));
  assert.deepEqual(JSON.parse(db.read().content).drafts, {});
  assert.throws(
    () => db.perform(auth, "view", {}),
    (e) => e.status === 401,
  );
  db.restore(join(dir, "copies", manual));
  assert.equal(JSON.parse(db.read().content).drafts[nextWeek].length, 1);
  db.close();
});
test("Direct login at both origins, permissions, conflicts, multiple devices, publishing and logout", async (t) => {
  const dir = root(),
    db = store(join(dir, "db"), join(dir, "copies"));
  db.init(base, localCode, staffCode);
  const app = application(db);
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    app.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  function http(path, body = null, auth = {}, extra = {}) {
    const headers = {
      host: auth.public ? DOMAIN : "127.0.0.1:18084",
      "content-type": "application/json",
      origin: auth.public ? PUBLIC : LOCAL,
      ...(auth.public ? { "x-forwarded-proto": "https" } : {}),
      cookie: auth.cookie || "",
      ...extra,
    };
    return new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: app.address().port,
          path,
          method: body === null ? "GET" : "POST",
          headers,
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (c) => (text += c));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: res.headers["content-type"].includes("application/json")
                ? JSON.parse(text)
                : text,
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(body === null ? "" : JSON.stringify(body));
    });
  }
  assert.equal((await http("/health")).body.ok, true);
  assert.equal((await http("/health")).body.login, "pin");
  assert.equal((await http("/health")).body.recipes, 0);
  assert.deepEqual((await http("/menu.json")).body, []);
  const bookDb = new DatabaseSync(join(dir, "db", "smalltalk.sqlite"));
  try {
    const drink = {
      id: "latte", group: "classic", name: "Латте",
      variants: [{label:"350 мл", items:[{name:"internal", amount:180}]},
        {label:"private", temp:"60 °C"}],
      steps:["private"], tip:"private", note:"private", aliases:"private",
    };
    bookDb.prepare("INSERT INTO recipe_book VALUES(1,?)").run(JSON.stringify({
      cards:[drink, {...drink, group:"prep"}, {...drink, group:"private"}],
      reference:{classic:"private"},
    }));
    const menu = await http("/menu.json", null, {public:true});
    assert.equal(menu.status, 200);
    assert.deepEqual(menu.body, [{id:"latte", group:"classic", name:"Латте", sizes:["350 мл"]}]);
    assert.equal((await http("/api/recipes", {})).status, 401);
    bookDb.exec("DELETE FROM recipe_book");
  } finally { bookDb.close(); }
  assert.equal((await http("/api/recipes", {})).status, 401);
  assert.equal((await http("/api/recipe-release", {secret:"x".repeat(43),payload:"bad"})).status, 403);
  const home = await http("/");
  assert.match(home.body, /name="robots" content="noindex,nofollow"/);
  assert.equal(home.headers["x-robots-tag"], "noindex, nofollow");
  for (const route of ["/api/invite", "/api/revoke"]) {
    assert.equal((await http(route, {})).status, 404);
  }
  assert.match((await http("/")).body, /Смены · Small Talk/);
  const js = (await http("/app.js")).body;
  assert.equal(js.includes("dec26-"), false);
  assert.doesNotMatch(
    js,
    /#join=|Подключить телефон|Код для подключения|Отключить устройства|\/api\/invite/,
  );
  assert.equal((await http("/server/domain.mjs")).status, 404);
  assert.equal((await http("/data/smalltalk.sqlite")).status, 404);
  const params = { pin: localCode };
  assert.equal(
    (await http("/api/login", params, {}, { origin: "https://other.invalid" }))
      .status,
    403,
  );
  const main = await http("/api/login", params);
  assert.equal(main.status, 200);
  assert.equal(main.body.view.admin, true);
  const cookie = (r) => r.headers["set-cookie"][0].split(";")[0];
  assert.equal(main.body.session, undefined);
  assert.match(
    main.headers["set-cookie"][0],
    /^st-shifts-local=.+; Path=\/api; HttpOnly; SameSite=Lax; Max-Age=34560000$/,
  );
  const owner = { cookie: cookie(main) };
  const staffCard = (auth, id) => http("/api/staff-code", { id }, auth);
  assert.equal((await staffCard({}, "p0")).status, 401);
  assert.equal((await staffCard(owner, "manager")).status, 404);
  assert.equal((await staffCard(owner, "missing")).status, 404);
  assert.equal((await staffCard(owner, ["p0", "p1"])).status, 404);
  assert.equal((await http("/api/staff-code")).status, 404);
  const card = await staffCard(owner, "p0");
  assert.equal(card.status, 200);
  assert.deepEqual(card.body, { code: staffCode });
  assert.match(card.headers["cache-control"], /no-store/);
  assert.ok(main.body.view.people.every((p) => p.code === ""));
  assert.equal((await http("/api/recipes", {}, owner)).status, 503);
  assert.equal((await http("/api/resume", {}, owner)).body.admin, true);
  assert.equal((await http("/api/resume", {})).body, null);
  assert.equal((await http("/api/view", {}, {})).status, 401);
  assert.equal(
    (await http("/api/view", {}, { ...owner, public: true })).status,
    401,
  );
  const mobile = { public: true };
  for (const pin of ["22", " 12", 123, "1234", null, ""]) {
    assert.equal((await http("/api/login", { pin }, mobile)).status, 400);
  }
  assert.equal((await http("/api/login", { pin: "192" }, mobile)).status, 403);
  const other = await http("/api/login", { pin: staffCode }, mobile);
  assert.equal(other.status, 200);
  assert.equal(other.body.view.profile, "p0");
  assert.equal(other.body.view.people[0].name, "Бариста1");
  assert.equal(other.body.view.admin, false);
  assert.equal((await staffCard({ ...mobile, cookie: cookie(other) }, "p0")).status, 403);
  assert.equal((await staffCard({ ...mobile, cookie: cookie(other) }, "p1")).status, 403);
  assert.equal(other.body.view.people[0].code, "");
  assert.equal((await http("/api/recipes", {}, { ...mobile, cookie: cookie(other) })).status, 503);
  assert.equal(
    (await http("/api/login", { pin: localCode }, mobile)).body.view.admin,
    true,
  );
  const staleBrowser = {
    public: true,
    cookie: "__Host-st-device=" + "X".repeat(43),
  };
  assert.equal(
    (await http("/api/login", { pin: staffCode }, staleBrowser)).body.view
      .profile,
    "p0",
  );
  const person = main.body.view.people.find(
    (p) => p.id !== "p0" && !p.archived,
  );
  assert.equal(person.hasPin, false);
  assert.deepEqual((await staffCard(owner, person.id)).body, { code: null });
  const modify = {
    change: { type: "person", person: { ...person, code: "094" } },
    version: main.body.view.version,
  };
  const updated = await http("/api/change", modify, owner);
  assert.equal(updated.status, 200);
  assert.deepEqual((await staffCard(owner, person.id)).body, { code: "094" });
  assert.equal(
    updated.body.people.find((p) => p.id === person.id).hasPin,
    true,
  );
  assert.equal(
    updated.body.people.every((p) => !p.code),
    true,
  );
  assert.equal((await http("/api/change", modify, owner)).status, 409);
  const first = await http("/api/login", { pin: "094" }, mobile);
  assert.equal(first.status, 200);
  assert.equal(first.body.view.admin, false);
  assert.equal(first.body.view.people.length, 1);
  assert.equal(first.body.view.profile, person.id);
  assert.equal(first.body.session, undefined);
  assert.match(
    first.headers["set-cookie"][0],
    /^__Host-st-shifts=.+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=34560000$/,
  );
  const employee = { public: true, cookie: cookie(first) };
  const again = await http("/api/resume", {}, employee);
  assert.equal(again.body.profile, person.id);
  assert.equal(cookie(again), employee.cookie);
  assert.equal(
    (
      await http("/api/resume", {}, employee, {
        origin: "https://other.invalid",
      })
    ).status,
    403,
  );
  const second = await http("/api/login", { pin: "094" }, mobile);
  assert.notEqual(cookie(first), cookie(second));
  assert.equal((await http("/api/change", modify, employee)).status, 403);
  assert.equal(
    (await http("/api/view", { admin: true }, employee)).status,
    400,
  );
  for (const code of [localCode, staffCode, "094"]) {
    const attempt = await http(
      "/api/change",
      {
        change: {
          type: "person",
          person: { id: "", name: "Тест", job: "Бариста", code },
        },
        version: updated.body.version,
      },
      owner,
    );
    assert.equal(attempt.status, 400);
    assert.match(attempt.body.error, /Код уже занят/);
  }
  assert.equal(
    (await http("/api/view", {}, owner)).body.version,
    updated.body.version,
  );
  const workday = nextWeek;
  const save = {
    type: "save",
    dates: [workday],
    week: workday,
    item: {
      day: workday,
      id: "",
      shop: 0,
      start: "07:30",
      end: "15:00",
      who: person.id,
      mark: "Э",
      note: "",
    },
  };
  const draft = await http(
    "/api/change",
    { version: updated.body.version, change: save },
    owner,
  );
  assert.equal(draft.status, 200);
  assert.deepEqual((await http("/api/view", {}, employee)).body.drafts, {});
  const published = await http(
    "/api/change",
    { version: draft.body.version, change: { type: "publish", week: workday } },
    owner,
  );
  assert.equal(published.status, 200);
  assert.equal(
    (await http("/api/view", {}, employee)).body.live.some(
      (s) => s.day === workday,
    ),
    true,
  );
  const loggedOut = await http("/api/logout", {}, employee);
  assert.equal(loggedOut.status, 200);
  assert.match(loggedOut.headers["set-cookie"][0], /Max-Age=0$/);
  assert.equal((await http("/api/resume", {}, employee)).status, 401);
  assert.equal((await http("/api/logout", {}, employee)).status, 200);
  assert.equal((await http("/api/view", {}, employee)).status, 401);
  assert.equal(
    (await http("/api/view", {}, { public: true, cookie: cookie(second) }))
      .status,
    200,
  );
  const updatedPin = await http(
    "/api/change",
    {
      change: { type: "person", person: { ...person, code: "004" } },
      version: published.body.version,
    },
    owner,
  );
  assert.equal(updatedPin.status, 200);
  assert.equal(
    (await http("/api/view", {}, { public: true, cookie: cookie(second) }))
      .status,
    401,
  );
  assert.equal((await http("/api/login", { pin: "094" }, mobile)).status, 403);
  assert.equal(
    (await http("/api/login", { pin: "004" }, mobile)).body.view.profile,
    person.id,
  );
  for (let i = 0; i < 8; i++) {
    const fail = await http("/api/login", { pin: "888" }, mobile, {
      "x-forwarded-for": "192.0.2.1",
    });
    assert.equal(fail.status, 403);
    assert.equal(fail.body.error, "Неверный код.");
  }
  const denied = await http("/api/login", { pin: "888" }, mobile, {
    "x-forwarded-for": "192.0.2.1",
  });
  assert.equal(denied.status, 429);
  assert.doesNotMatch(denied.body.error, /ссылк/);
  assert.equal(
    (
      await http("/api/login", { pin: localCode }, mobile, {
        "x-forwarded-for": "192.0.2.2",
      })
    ).status,
    200,
  );
});

test("Existing databases keep their PINs, draft edits and shifts and discard old browser credentials", (t) => {
  const dir = root(),
    path = join(dir, "smalltalk.sqlite"),
    copies = join(dir, "copies");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let db = store(dir, copies);
  db.init(base, localCode, staffCode);
  const prev = db.read();
  db.close();
  const file = new DatabaseSync(path);
  file.exec(
    "DROP TABLE login_index; DROP TABLE pin_sessions; CREATE TABLE grants(id TEXT PRIMARY KEY); CREATE TABLE sessions(id TEXT); INSERT INTO grants VALUES('legacy');",
  );
  file.close();
  db = store(dir, copies);
  assert.deepEqual(db.read(), prev);
  assert.equal(db.login({ pin: staffCode }, PUBLIC).view.profile, "p0");
  const admin = db.login({ pin: localCode }, PUBLIC);
  assert.equal(admin.view.admin, true);
  assert.throws(() => db.reset("manager", staffCode), /занят/);
  assert.equal(
    db.perform({ ...admin, origin: PUBLIC }, "view", {}).admin,
    true,
  );
  db.reset("manager", "000");
  assert.throws(
    () => db.perform({ ...admin, origin: PUBLIC }, "view", {}),
    /снова/,
  );
  assert.throws(() => db.login({ pin: localCode }, PUBLIC), /Неверный код/);
  assert.equal(db.login({ pin: "000" }, PUBLIC).view.admin, true);
  const snapshot = db.backup();
  db.close();
  const snapshotDB = new DatabaseSync(join(copies, snapshot), {
    readOnly: true,
  });
  assert.equal(
    snapshotDB
      .prepare(
        "SELECT count(*) n FROM sqlite_master WHERE name IN ('grants','sessions')",
      )
      .get().n,
    0,
  );
  snapshotDB.close();
  const fresh = store(join(dir, "other"), copies);
  fresh.restore(join(copies, snapshot));
  assert.equal(fresh.login({ pin: "000" }, LOCAL).view.admin, true);
  assert.equal(fresh.login({ pin: staffCode }, PUBLIC).view.profile, "p0");
  fresh.close();
});
test("A colliding legacy code cannot accidentally open a different role", (t) => {
  const dir = root();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let db = store(dir, join(dir, "copies"));
  db.init(base, localCode, staffCode);
  db.close();
  const file = new DatabaseSync(join(dir, "smalltalk.sqlite"));
  file.exec(
    "DELETE FROM login_index; INSERT INTO accounts SELECT 'p1',salt,verifier FROM accounts WHERE uid='p0'",
  );
  file.close();
  db = store(dir, join(dir, "copies"));
  assert.throws(() => db.login({ pin: staffCode }, PUBLIC), /Неверный код/);
  assert.equal(db.login({ pin: localCode }, PUBLIC).view.admin, true);
  db.reset("p1", "001");
  assert.equal(db.login({ pin: staffCode }, PUBLIC).view.profile, "p0");
  assert.equal(db.login({ pin: "001" }, PUBLIC).view.profile, "p1");
  db.close();
});

test("Phone and desktop reopen independently after restarts, renew past 8 hours, and logout is scoped", (t) => {
  const dir = root();
  const open = () => store(dir, join(dir, "copies"));
  let db = open();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.init(base, localCode, staffCode);
  const phone = {
    session: db.login({ pin: staffCode }, PUBLIC).session,
    origin: PUBLIC,
  };
  const pc = {
    session: db.login({ pin: staffCode }, PUBLIC).session,
    origin: PUBLIC,
  };
  const manager = {
    session: db.login({ pin: localCode }, LOCAL).session,
    origin: LOCAL,
  };
  db.close();
  db = open();
  const start = Date.now();
  const time = t.mock.method(Date, "now", () => start + 300 * 86400000);
  assert.equal(db.perform(phone, "resume", {}).profile, "p0");
  assert.equal(db.perform(pc, "resume", {}).profile, "p0");
  assert.equal(db.perform(manager, "resume", {}).admin, true);
  assert.throws(
    () => db.perform({ ...manager, origin: PUBLIC }, "resume", {}),
    /снова/,
  );
  time.mock.mockImplementation(() => start + 500 * 86400000);
  db.perform(phone, "logout", {});
  assert.throws(() => db.perform(phone, "resume", {}), /снова/);
  assert.equal(db.perform(pc, "resume", {}).profile, "p0");
  assert.equal(db.perform(manager, "resume", {}).admin, true);
  const next = db.login({ pin: localCode }, PUBLIC, pc.session);
  assert.throws(() => db.perform(pc, "resume", {}), /снова/);
  assert.equal(
    db.perform({ session: next.session, origin: PUBLIC }, "resume", {}).admin,
    true,
  );
});

test("Local enrollment links the right person once. Conflicts, archives and repeated runs preserve all existing PINs and shifts", (t) => {
  const dir = root();
  const db = store(dir, join(dir, "copies"));
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const original = structuredClone(base);
  original.data.people[3].archived = true;
  db.init(original, localCode, staffCode);
  const admin = { ...db.login({ pin: localCode }, LOCAL), origin: LOCAL };
  assert.throws(() => db.enroll("Бариста4", "476"), /профиль/);
  assert.throws(() => db.enroll("Бариста2", staffCode), /занят/);
  assert.throws(() => db.enroll("Бариста2", "23"), /трёх/);
  assert.throws(() => db.enroll("Новенький", localCode), /занят/);
  assert.equal(db.read().version, 1);
  assert.equal(db.enroll(" бариста2 ", "476"), "Бариста2");
  const first = db.login({ pin: "476" }, PUBLIC);
  assert.equal(first.view.profile, "p1");
  assert.equal(first.view.admin, false);
  assert.equal(db.enroll("Бариста2", "476"), "Бариста2");
  assert.throws(() => db.enroll("Бариста2", "003"), /другой код/);
  assert.equal(db.read().version, 2);
  const after = db.perform(admin, "view", {});
  assert.equal(after.people.length, 4);
  assert.equal(after.people[1].hasPin, true);
  assert.deepEqual(after.live, original.data.live);
  assert.equal(db.enroll("Новенький", "004"), "Новенький");
  assert.equal(
    db.login({ pin: "004" }, PUBLIC).view.people[0].name,
    "Новенький",
  );
  assert.equal(
    db.perform({ ...first, origin: PUBLIC }, "view", {}).profile,
    "p1",
  );
});

test("SQLite sessions can complete swaps and one-way transfers after restarts. Payroll information stays scoped to each account", (t) => {
  const dir = root();
  const data = structuredClone(base);
  const week = nextWeek;
  data.data.published = [week];
  data.data.live = data.data.live.map((s, i) => ({
    ...s,
    day: week,
    who: "p" + i,
  }));
  let db = store(dir);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.init(data, localCode, staffCode);
  const auth = (pin) => ({ ...db.login({ pin }, PUBLIC), origin: PUBLIC });
  const admin = auth(localCode),
    a = auth(staffCode);
  const change = (user, change) =>
    db.perform(user, "change", { change, version: db.read().version });
  const get = (user) => db.perform(user, "view", {});
  const choices = (user, give) =>
    db.perform(user, "options", { give, version: db.read().version });
  assert.deepEqual(choices(a, "test0"), []);
  const person = admin.view.people[1];
  const rate = { month: week.slice(0, 7) + "-01", amount: 21277 };
  assert.throws(
    () => change(a, { type: "person", person, rate }),
    (e) => e.status === 403,
  );
  change(admin, { type: "person", person, rate });
  change(admin, { type: "person", person: { ...person, code: "476" } });
  const b = auth("476");
  assert.equal(get(b).people[0].rates[rate.month], rate.amount);
  assert.equal(choices(a, "test0").length, 1);
  assert.throws(() => choices(b, "test0"), /свою/);
  const proposal = { type: "offer", give: "test0", take: "test1" };
  assert.throws(
    () => change(admin, proposal),
    (e) => e.status === 403,
  );
  const sent = change(a, proposal);
  assert.doesNotMatch(JSON.stringify(sent), /21277/);
  const id = sent.exchanges[0].id;
  const accept = { type: "answer", id, action: "accept" };
  assert.throws(() => change(a, accept), /недоступно/);
  db.close();
  db = store(dir);
  assert.equal(get(b).exchanges[0].incoming, true);
  assert.equal(get(admin).notices.length, 0);
  const updated = change(b, accept);
  assert.equal(updated.live[0].start, "07:30");
  assert.equal(get(a).live[0].start, "15:00");
  assert.doesNotMatch(JSON.stringify(get(a)), /21277/);
  assert.equal(get(admin).notices.length, 1);
  assert.ok(change(admin, { type: "seen" }).notices[0].seen);
  assert.equal(get(a).notices[0].seen, false);
  assert.throws(() => change(b, accept), /недоступно/);
  db.enroll("Бариста3", "543");
  const free = auth("543");
  const opts = { mode: "transfer", give: "test1", version: db.read().version };
  assert.deepEqual(db.perform(a, "options", opts), ["Бариста3"]);
  const transfer = { type: "transfer", give: "test1", recipient: "Бариста3" };
  assert.throws(
    () => change(admin, transfer),
    (e) => e.status === 403,
  );
  const pending = change(a, transfer).transfers[0];
  assert.equal(pending.incoming, false);
  assert.equal(get(free).live.length, 0);
  assert.equal(get(admin).notices.length, 1);
  db.close();
  db = store(dir);
  assert.equal(get(free).transfers[0].id, pending.id);
  const result = change(free, {
    type: "answer",
    id: pending.id,
    action: "accept",
  });
  assert.equal(result.live[0].id, "test1");
  assert.equal(get(a).live.length, 0);
  assert.equal(get(b).live[0].id, "test0");
  assert.equal(get(admin).notices[0].title, "Смена передана");
});

test("Only managers can save several rates. SQLite preserves sessions and exposes just the employee's own rate", (t) => {
  const dir = root(),
    month = "2026-12-01";
  let db = store(dir);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.init(structuredClone(base), localCode, staffCode);
  db.enroll("Бариста2", "476");
  const login = (pin) => ({ ...db.login({ pin }, PUBLIC), origin: PUBLIC });
  const a = login(staffCode),
    b = login("476"),
    manager = login(localCode);
  const version = db.read().version;
  const entries = [
    { id: "p0", amount: 22111, previous: null },
    { id: "p1", amount: 35678, previous: null },
  ];
  const change = { type: "rates", month, entries };
  assert.throws(
    () => db.perform(a, "change", { change, version }),
    (e) => e.status === 403,
  );
  assert.throws(() =>
    db.perform(manager, "change", {
      change: {
        ...change,
        entries: [entries[0], { ...entries[1], amount: 0 }],
      },
      version,
    }),
  );
  assert.equal(db.read().version, version);
  const v = db.perform(manager, "change", { change, version });
  assert.equal(v.people[0].rates[month], 22111);
  assert.equal(v.people[1].rates[month], 35678);
  assert.equal(v.version, version + 1);
  assert.throws(
    () => db.perform(manager, "change", { change, version }),
    (e) => e.status === 409,
  );
  const january = "2027-01-01";
  const update = {
    version: v.version,
    change: { type: "rates", month: january, entries: [{ id: "p0", previous: 22111, amount: 25000 }] },
  };
  assert.throws(() => db.perform(b, "change", update), (e) => e.status === 403);
  db.perform(manager, "change", update);
  db.close();
  db = store(dir);
  const self = db.perform(a, "view", {}),
    other = db.perform(b, "view", {});
  assert.equal(self.people[0].rates[month], 22111);
  assert.equal(self.people[0].rates[january], 25000);
  assert.equal(other.people[0].rates[month], 35678);
  assert.doesNotMatch(JSON.stringify(self), /35678/);
  assert.doesNotMatch(JSON.stringify(other), /22111|25000/);
  assert.equal(db.perform(manager, "view", {}).people[1].rates[month], 35678);
});

test("Only admins grant station access. Editing a legacy profile preserves PINs, rates and published identities after restart", (t) => {
  const dir = root();
  let db = store(dir);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const seed = structuredClone(base);
  const old = seed.data.people[1];
  delete old.skill;
  old.name = "Тест стажёр";
  seed.data.published = [nextWeek];
  seed.data.live = seed.data.live.map((s, i) => ({
    ...s, day: nextWeek, who: "p" + i, mark: i ? "К" : "Э",
  }));
  db.init(seed, localCode, staffCode);
  db.enroll(old.name, "476");
  const auth = (pin) => ({ ...db.login({ pin }, PUBLIC), origin: PUBLIC });
  const manager = auth(localCode), sender = auth(staffCode), employee = auth("476");
  const get = (user) => db.perform(user, "view", {});
  const change = (user, change) => db.perform(user, "change", { change, version: db.read().version });
  const opts = () => db.perform(sender, "options", { give: "test0", version: db.read().version });
  const p = get(manager).people[1];
  assert.equal(p.job, "Без статуса");
  assert.equal(p.name, "Тест");
  assert.equal(p.priorName, old.name);
  assert.equal(p.hasPin, true);
  assert.deepEqual(opts(), []);
  assert.throws(() => change(employee, { type: "person", person: { ...p, skill: "barista" } }),
    (e) => e.status === 403);
  const rate = { month: nextWeek.slice(0, 7) + "-01", amount: 23550 };
  const person = { ...p, name: "Альфа", skill: "cashier", sheetColor: "#490d60" };
  change(manager, { type: "person", person, rate });
  assert.equal(get(employee).people[0].job, "Кассир");
  assert.equal(get(employee).people[0].rates[rate.month], rate.amount);
  assert.deepEqual(get(manager).live, seed.data.live);
  assert.deepEqual(opts(), []);
  const swap = { type: "offer", give: "test0", take: "test1" };
  assert.throws(() => change(sender, swap), /допуски/);
  change(manager, { type: "person", person: { ...person, skill: "barista" } });
  assert.equal(opts()[0].status, "Бариста");
  const id = change(sender, swap).exchanges[0].id;
  change(manager, { type: "person", person });
  assert.throws(() => change(employee, { type: "answer", id, action: "accept" }));
  assert.deepEqual(get(manager).live, seed.data.live);
  db.close();
  db = store(dir);
  const saved = get(employee).people[0];
  assert.equal(saved.skill, "cashier");
  assert.equal(saved.name, "Альфа");
  assert.equal(saved.sheetColor, "#490D60");
  assert.equal(get(sender).board[1].sheetColor, saved.sheetColor);
  assert.equal(saved.rates[rate.month], rate.amount);
  assert.equal(auth("476").view.profile, old.id);
  assert.equal(get(sender).board[1].status, "Кассир");
  assert.doesNotMatch(JSON.stringify(get(sender)), /23550|стажёр|priorName/);
  assert.deepEqual(get(manager).live, seed.data.live);
});

test("Reconfirming a legacy staff code keeps sessions, rates and shifts. Only changing the code revokes access", (t) => {
  const dir = root();
  const seed = structuredClone(base);
  seed.data.people[0].rates = { "2026-12-01": 19300 };
  seed.data.people[3].archived = true;
  let db = store(dir);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.init(seed, localCode, staffCode);
  const auth = (pin) => ({ session: db.login({ pin }, PUBLIC).session, origin: PUBLIC });
  const staff = auth(staffCode);
  const manager = auth(localCode);
  db.close();
  const legacy = new DatabaseSync(join(dir, "smalltalk.sqlite"));
  legacy.exec("DROP TABLE staff_codes");
  legacy.close();
  db = store(dir);
  const card = (id = "p0") => db.perform(manager, "staff-code", { id }).code;
  const get = (user) => db.perform(user, "view", {});
  const update = (code, name = "Тест") => db.perform(manager, "change", {
    version: db.read().version,
    change: { type: "person", person: { ...get(manager).people[0], code, name } },
  });
  assert.equal(card(), null);
  assert.throws(() => card("p3"), (err) => err.status === 404);
  assert.equal(get(staff).profile, "p0");
  update(staffCode);
  assert.equal(card(), staffCode);
  assert.equal(get(staff).profile, "p0");
  update("", "Борис");
  assert.equal(card(), staffCode);
  assert.equal(get(staff).people[0].name, "Борис");
  assert.throws(() => update(localCode), /занят/);
  assert.equal(card(), staffCode);
  assert.equal(get(staff).profile, "p0");
  update("002", "Борис");
  assert.equal(card(), "002");
  assert.throws(() => get(staff), (err) => err.status === 401);
  assert.throws(() => auth(staffCode), /Неверный код/);
  const active = get(auth("002"));
  assert.equal(active.people[0].code, "");
  assert.deepEqual(active.people[0].rates, seed.data.people[0].rates);
  assert.deepEqual(active.live, seed.data.live);
  assert.equal(JSON.parse(db.read().content).people[0].code, "");
});

test("Staff code display survives local restores and never reveals another account's code", (t) => {
  const dir = root(), baseDir = join(dir, "db"), copies = join(dir, "copies");
  let db = store(baseDir, copies);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const card = (id) => {
    const { session } = db.login({ pin: localCode }, LOCAL);
    return db.perform({ session, origin: LOCAL }, "staff-code", { id }).code;
  };
  db.init(base, localCode, staffCode);
  db.enroll(base.data.people[1].name, "049");
  const file = join(copies, db.backup());
  db.reset("p0", "127");
  assert.equal(card("p0"), "127");
  db.restore(file);
  assert.equal(card("p0"), staffCode);
  assert.equal(card("p1"), "049");
  db.close();
  const sql = new DatabaseSync(join(baseDir, "smalltalk.sqlite"));
  assert.equal(sql.prepare("SELECT count(*) n FROM staff_codes WHERE uid='manager'").get().n, 0);
  sql.exec("UPDATE staff_codes SET sealed=(SELECT sealed FROM staff_codes WHERE uid='p1') WHERE uid='p0'");
  sql.close();
  db = store(baseDir, copies);
  assert.equal(card("p0"), null);
  assert.equal(card("p1"), "049");
  assert.equal(db.login({ pin: staffCode }, PUBLIC).view.profile, "p0");
  db.close();
  db = store(join(dir, "other"), copies);
  db.restore(file);
  assert.equal(card("p0"), null);
  assert.equal(db.login({ pin: staffCode }, PUBLIC).view.profile, "p0");
  db.enroll(base.data.people[0].name, staffCode);
  assert.equal(card("p0"), staffCode);
});
