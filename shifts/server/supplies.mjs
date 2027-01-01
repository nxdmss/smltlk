import {
  changeProduct, makeContents, receiptItems, staffLabels, caption, moscowNow, validDay, shops,
} from "./domain.mjs";
import { purchasing } from "./purchasing.mjs";

// Only product names are seeded. A later deployment must not overwrite edits.
const defaults = [
  ["bases", "г", ["Джинджер-тоник", "Колд брю", "Малиновая", "Фреш апельсин", "Гранат", "Щавелевая"]],
  ["bottles", "шт", ["Фреш апельсин 0,33 л", "Фреш гранат 0,33 л"]],
  ["food", "шт", ["Кленовый пекан", "Круассан", "Сэндвич", "Чикен с курицей", "Чикен с индейкой"]],
  ["desserts", "шт", ["Милка", "Блинный", "Тарт", "Эклер «Сникерс»", "Финансье"]],
  ["cookies", "шт", ["Куки шоколад", "Куки урбеч", "Амаретти", "Банановое ПП", "Печенье овсяное",
    "Печенье со сгущёнкой", "Печенье Nutella", "Печенье «Кленовый пекан»", "Творожное печенье"]],
  ["fruit", "шт", ["Финики", "Манго", "Клубника", "Голубика"]],
].flatMap(([group, unit, list]) => list.map((name, i) => ({ id: group + i, group, unit, name })));

const fields = "id,shop,author,date,seen,summary";
const buyerSeen = "EXISTS(SELECT 1 FROM buyer_reads b WHERE b.report=supply_reports.id)";
const buyerFields = fields.replace("seen", buyerSeen + " AS seen");
const countsOf = contents => JSON.stringify({
  counts: { order: contents.order.length, stock: contents.stock.length, kamila: contents.kamila.length },
  needsCount: contents.needs.length,
});
const summary = ({ id, shop, author, date, seen, summary }) =>
  ({ id, shop, author, date, seen: !!seen, ...JSON.parse(summary) });
const receipt = row => ({ ...summary(row), contents: JSON.parse(row.contents) });

// Separate tables keep submissions from invalidating a manager's schedule edits.
export function supplies(db, requireValue, notifyReport) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS supply_catalog (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, items TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS supply_reports (
      id INTEGER PRIMARY KEY, uid TEXT NOT NULL, token TEXT NOT NULL, shop INTEGER NOT NULL,
      author TEXT NOT NULL, date TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL, contents TEXT NOT NULL, UNIQUE(uid,token)
    );
    CREATE INDEX IF NOT EXISTS supply_sender ON supply_reports(uid,id);
    CREATE INDEX IF NOT EXISTS supply_unread ON supply_reports(seen,id);
  `);
  db.prepare("INSERT OR IGNORE INTO supply_catalog VALUES (1,1,?)").run(JSON.stringify(defaults));
  const purchase = purchasing(db, requireValue, catalog);
  const getVersion = db.prepare("SELECT version FROM supply_catalog WHERE id=1");
  const unread = db.prepare("SELECT " + fields + " FROM supply_reports WHERE seen=0 ORDER BY id DESC LIMIT 20");
  const forBuyer = db.prepare("SELECT " + buyerFields + " FROM supply_reports WHERE NOT " + buyerSeen + " ORDER BY id DESC LIMIT 20");
  const report = db.prepare("SELECT * FROM supply_reports WHERE id=?");
  const lastChange = db.prepare("SELECT id AS revision,editor,editedAt FROM supply_changes WHERE report=? ORDER BY id DESC LIMIT 1");
  function state(uid) {
    const inbox = uid === "manager" ? unread : uid === "buyer" ? forBuyer : null;
    return { version: getVersion.get().version, unread: inbox ? inbox.all().map(summary) : [],
      ...(inbox && { activity: purchase.activity() }) };
  }
  function catalog() {
    const row = db.prepare("SELECT version,items FROM supply_catalog WHERE id=1").get();
    return { version: row.version, items: JSON.parse(row.items) };
  }
  function history(manager, uid, { shop, day, before }) {
    const parts = [], args = [];
    function add(condition, value) {
      parts.push(condition);
      args.push(value);
    }
    if (!manager) add("uid=?", uid);
    if (shop !== undefined) {
      requireValue(Number.isInteger(shop) && !!shops[shop], 400, "Выберите точку.");
      add("shop=?", shop);
    }
    if (day !== undefined) {
      requireValue(validDay(day), 400, "Проверьте дату.");
      add("substr(date,1,10)=?", day);
    }
    if (before !== undefined) {
      requireValue(Number.isSafeInteger(before) && before > 0, 400, "Проверьте номер.");
      add("id<?", before);
    }
    const where = parts.length ? " WHERE " + parts.join(" AND ") : "";
    const rows = db.prepare("SELECT " + (uid === "buyer" ? buyerFields : fields) + " FROM supply_reports" + where + " ORDER BY id DESC LIMIT 31").all(...args);
    return { entries: rows.slice(0, 30).map(summary), more: rows.length > 30 };
  }
  function handle(uid, people, body) {
    const manager = uid === "manager";
    const buyer = uid === "buyer";
    const canManage = manager || buyer;
    const editor = manager ? "Администратор" : "Камилла";
    const { action, id, token } = body;
    if (action === "catalog") return catalog();
    if (action === "list") return history(canManage, uid, body);
    if (action === "read-day") {
      requireValue(buyer, 403, "Нет доступа к уведомлениям.");
      requireValue(validDay(body.day) && Number.isSafeInteger(id), 400, "Проверьте дату отчёта.");
      db.prepare(`INSERT OR IGNORE INTO buyer_reads(report)
        SELECT id FROM supply_reports WHERE date>=? AND date<? AND id<=?`).run(body.day, body.day+"T24", id);
      return { ok: true };
    }
    if (["daily","plan","supplier","directory","confirm-order"].includes(action)) {
      requireValue(canManage, 403, "Нет доступа к закупкам.");
      return purchase.handle(body, editor);
    }
    if (action === "correct") {
      requireValue(canManage, 403, "Нет доступа к исправлениям.");
      const row = Number.isSafeInteger(id) && report.get(id);
      requireValue(row, 404, "Заявка не найдена.");
      const current = catalog();
      requireValue(current.version === body.version && (lastChange.get(id)?.revision ?? 0) === body.revision,
        409, "Данные изменились. Откройте заявку заново.");
      const prior = JSON.parse(row.contents);
      const legacy = prior.order.some(p => p.unit !== "шт");
      const contents = makeContents(receiptItems(current.items, prior), {
        ...body, shop: row.shop, orderUnit: "шт",
        ...(legacy && { order: Object.fromEntries(prior.order.map(p => [p.id,1])) }),
      });
      if (legacy) contents.order = prior.order;
      db.prepare("INSERT INTO supply_changes(report,previous,editor,editedAt) VALUES(?,?,?,?)")
        .run(id, row.contents, editor, moscowNow());
      db.prepare("UPDATE supply_reports SET contents=?,summary=?,seen=? WHERE id=?")
        .run(JSON.stringify(contents), countsOf(contents), Number(manager), id);
      db.prepare("DELETE FROM buyer_reads WHERE report=?").run(id);
      notifyReport(id, row.shop, uid);
      return handle(uid, people, { action: "open", id });
    }
    if (action === "open") {
      const row = Number.isSafeInteger(id) && report.get(id);
      requireValue(row && (canManage || row.uid === uid), 404, "Заявка не найдена.");
      if (buyer) {
        db.prepare("INSERT OR IGNORE INTO buyer_reads VALUES(?)").run(id);
        row.seen = 1;
      }
      if (manager && !row.seen) {
        db.prepare("UPDATE supply_reports SET seen=1 WHERE id=?").run(id);
        row.seen = 1;
      }
      const change = lastChange.get(id);
      if (!change) return receipt(row);
      const first = db.prepare("SELECT previous FROM supply_changes WHERE report=? ORDER BY id LIMIT 1").get(id);
      return { ...receipt(row), ...change, original: JSON.parse(first.previous) };
    }
    if (action === "submit") {
      requireValue(!buyer, 403, "Заявки от точек могут создавать сотрудники и администратор.");
      requireValue(body.account === undefined || body.account === uid, 403, "Профиль изменился. Откройте заявку заново.");
      requireValue(typeof token === "string" && /^[\da-f-]{36}$/i.test(token), 400, "Неверный номер заявки.");
      const prior = db.prepare("SELECT * FROM supply_reports WHERE uid=? AND token=?").get(uid, token);
      if (prior) return receipt(prior);
    } else {
      requireValue(action === "edit", 400, "Неизвестная операция.");
      requireValue(canManage, 403, "Нет доступа к списку товаров.");
    }
    const { version, items } = catalog();
    requireValue(version === body.version, 409, "Список товаров изменился. Проверьте позиции ещё раз.");
    if (action === "edit") {
      const next = changeProduct(items, body.change);
      db.prepare("UPDATE supply_catalog SET version=version+1,items=? WHERE id=1").run(JSON.stringify(next));
      return catalog();
    }
    const contents = makeContents(items, body);
    const author = manager ? editor : caption(staffLabels(people).get(uid));
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO supply_reports(uid,token,shop,author,date,summary,contents) VALUES(?,?,?,?,?,?,?)
    `).run(uid, token, body.shop, author, moscowNow(),
      countsOf(contents), JSON.stringify(contents));
    notifyReport(lastInsertRowid, body.shop);
    return receipt(report.get(lastInsertRowid));
  }
  function restore(copy) {
    // Older schedule-only backups have no supply tables.
    if (!copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='supply_catalog'").get()) return;
    const saved = copy.prepare("SELECT version,items FROM supply_catalog WHERE id=1").get();
    db.prepare("UPDATE supply_catalog SET items=?,version=max(version,?)+1 WHERE id=1").run(saved.items, saved.version);
    db.exec("DELETE FROM supply_reports");
    const insert = db.prepare("INSERT INTO supply_reports(id,uid,token,shop,author,date,seen,summary,contents) VALUES(?,?,?,?,?,?,?,?,?)");
    for (const r of copy.prepare("SELECT * FROM supply_reports").iterate())
      insert.run(r.id, r.uid, r.token, r.shop, r.author, r.date, r.seen, r.summary, r.contents);
    purchase.restore(copy);
  }
  return { handle, state, restore, catalog };
}
