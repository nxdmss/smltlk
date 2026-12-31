import {
  changeSupplier, ordersFor, validateTargets, validDay, shops, moscowNow,
} from "./domain.mjs";

export function purchasing(db, requireValue, catalog) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS supply_day ON supply_reports(date);
    CREATE TABLE IF NOT EXISTS supply_suppliers(
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, entries TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS supply_plans(
      day TEXT PRIMARY KEY, version INTEGER NOT NULL, targets TEXT NOT NULL, sent TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS supply_changes(
      id INTEGER PRIMARY KEY, report INTEGER NOT NULL REFERENCES supply_reports(id) ON DELETE CASCADE,
      previous TEXT NOT NULL, editor TEXT NOT NULL, editedAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS supply_report_edits ON supply_changes(report,id);
    CREATE TABLE IF NOT EXISTS buyer_reads(
      report INTEGER PRIMARY KEY REFERENCES supply_reports(id) ON DELETE CASCADE
    );
  `);
  function seedDirectory() {
    const { items } = catalog();
    const group = (group, names) => items.filter(p => p.group === group &&
      names.includes(p.name.toLowerCase().replace(/ в шоколаде$/, ""))).map(p => p.id);
    db.prepare("INSERT OR IGNORE INTO supply_suppliers VALUES (1,1,?)").run(JSON.stringify([
      { id: "fruit", name: "Поставщик 1", phone: "", products: group("fruit", ["манго","клубника","голубика","финики"]) },
      { id: "cake", name: "Поставщик 2", phone: "", products: group("desserts", ["блинный","блинный торт","милка"]) },
    ]));
  }
  if (!db.prepare("SELECT 1 FROM supply_suppliers").get()) seedDirectory();
  const last = db.prepare(`SELECT
    (SELECT max(id) FROM supply_reports) AS received, (SELECT max(id) FROM supply_changes) AS corrected,
    (SELECT version FROM supply_suppliers) AS directory, (SELECT sum(version) FROM supply_plans) AS plans`);
  const activity = () => Object.values(last.get()).join("-");
  function directory() {
    const row = db.prepare("SELECT version,entries FROM supply_suppliers").get();
    const { items, version } = catalog();
    const products = new Set(items.map(p => p.id));
    const suppliers = JSON.parse(row.entries).map(s => ({ ...s, products: s.products.filter(id => products.has(id)) }));
    return { version: row.version, catalog: version, suppliers };
  }
  const byDay = db.prepare(`SELECT r.id, r.author, r.date, r.shop, r.contents,
    (SELECT max(id) FROM supply_changes WHERE report=r.id) AS revision
    FROM supply_reports r WHERE r.date>=? AND r.date<? ORDER BY r.id DESC`);
  function daily(day) {
    requireValue(validDay(day), 400, "Проверьте дату.");
    const points = shops.map(() => ({}));
    // Staff may submit the kitchen order, inventory and shop counts separately.
    // The latest non-empty section for each point wins. Counts are never added.
    for (const row of byDay.iterate(day, day + "T24")) {
      const point = points[row.shop];
      const source = { id: row.id, author: row.author, date: row.date, revision: row.revision ?? 0 };
      point.latest ??= source;
      const body = JSON.parse(row.contents);
      for (const part of ["order","stock","kamila"]) {
        if (body[part].length) point[part] ??= { ...source, lines: body[part] };
      }
      if (body.needs.length) point.needs ??= { ...source, values: body.needs };
    }
    const suppliers = directory();
    const saved = db.prepare("SELECT * FROM supply_plans WHERE day=?").get(day);
    const previous = saved ? JSON.parse(saved.targets) : [];
    const targets = points.map((point, i) => Object.fromEntries((point.kamila?.lines ?? [])
      .filter(p => Object.hasOwn(previous[i] ?? {}, p.id)).map(p => [p.id, previous[i][p.id]])));
    const token = [day, suppliers.catalog, suppliers.version, saved?.version ?? 0,
      ...points.flatMap(p => [p.kamila?.id, p.kamila?.revision])].join("/");
    return { day, points, directory: suppliers, targets, sent: saved ? JSON.parse(saved.sent) : {}, token };
  }
  function handle(body, author) {
    const { action, day } = body;
    if (action === "directory") return directory();
    if (action === "supplier") {
      const current = directory();
      requireValue(body.entry && typeof body.entry.id === "string", 400, "Проверьте поставщика.");
      requireValue(current.version === body.version && current.catalog === body.catalog, 409,
        "Список изменился. Откройте поставщика заново.");
      const next = changeSupplier(current, catalog().items, body.entry, body.remove === true);
      db.prepare("UPDATE supply_suppliers SET version=version+1,entries=?").run(JSON.stringify(next));
      return directory();
    }
    const data = daily(day);
    if (action === "daily") return data;
    requireValue(body.token === data.token, 409, "Изменились остатки, заказ или поставщики. Обновите отчёт.");
    if (action === "plan") {
      validateTargets(data.points, body.targets);
      data.targets = body.targets;
    } else {
      requireValue(action === "confirm-order" && typeof body.id === "string", 400, "Проверьте поставщика.");
      if (body.undo === true) {
        requireValue(Object.hasOwn(data.sent, body.id), 409, "Заказ уже открыт.");
        delete data.sent[body.id];
      } else {
        const order = ordersFor(data.points, data.targets, data.directory.suppliers).find(o => o.supplier?.id === body.id);
        requireValue(order && !Object.hasOwn(data.sent, body.id), 409, "Проверьте заказ ещё раз.");
        data.sent[body.id] = { name: order.supplier.name, message: order.message, at: moscowNow(), by: author };
      }
    }
    db.prepare(`INSERT INTO supply_plans VALUES(?,1,?,?) ON CONFLICT(day)
      DO UPDATE SET version=version+1,targets=excluded.targets,sent=excluded.sent`)
      .run(day, JSON.stringify(data.targets), JSON.stringify(data.sent));
    return daily(day);
  }
  function restore(copy) {
    for (const table of ["supply_changes","buyer_reads","supply_plans","supply_suppliers"]) {
      db.exec("DELETE FROM " + table);
      if (!copy.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) {
        if (table === "supply_suppliers") seedDirectory();
        continue;
      }
      const query = copy.prepare("SELECT * FROM " + table);
      query.setReturnArrays(true);
      const insert = db.prepare("INSERT INTO " + table + " VALUES(" + query.columns().map(() => "?").join(",") + ")");
      for (const row of query.iterate()) insert.run(...row);
    }
  }
  return { handle, activity, restore };
}
