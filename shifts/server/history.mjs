// One private, pre-approved historical batch. Names and work records are never
// checked in. The two independent fingerprints bind the operation AND all bytes
// of the batch to separate random credentials. The preview cannot authorize a write.
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { displayName, hourError, monday, validDay } from "./domain.mjs";

const fingerprints = new Map([
  ["check", "91a99f9c042518344fc5585ec4a8ddc5147f11f4ca252ba255da7ce1b3e8c11d"],
  ["install", "6e0a9ea37a464c74fe4320051dd7b0cadfe41ee0a786cae94e3a3cd3b9952812"],
]);
export function historyBatch({ secret, payload, mode }) {
  if (
    !fingerprints.has(mode) || Date.now() >= Date.parse("2027-01-02T00:00:00Z") ||
    typeof secret !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(secret) ||
    typeof payload !== "string" || payload.length > 24000 ||
    createHash("sha256").update(secret + "." + mode + "." + payload).digest("hex") !== fingerprints.get(mode)
  ) return null;
  return JSON.parse(gunzipSync(Buffer.from(payload, "base64"), { maxOutputLength: 180000 }));
}

const normalize = (s) => displayName(s).toLowerCase().replaceAll("ё", "е").split(/\s+/)[0];
const prefix = "hist26_";
function check(ok, reason) {
  if (!ok) throw new RangeError(reason);
}

// Match the same labels as the UI. For each namesake require independent
// corroboration from December, never the order of the user IDs.
function matchPeople(data, { names, reference }) {
  const people = data.people.filter((p) => !p.archived);
  check(people.length === 24 && names.length === 24, "Состав команды изменился.");
  const matched = names.map((name, i) => {
    const group = people.filter((p) => normalize(p.name) === normalize(name));
    check(group.length > 0, "Не совпали имена сотрудников.");
    if (group.length === 1) return group[0].id;
    const items = reference.filter((r) => r[3] === i);
    const scores = group.map((p) => {
      const shifts = data.live.filter((s) => s.who === p.id && s.day.startsWith("2026-12-"));
      const n = items.filter(([day, shop, period]) => shifts.some((s) =>
        +s.day.slice(-2) === day && s.shop === shop && (period ? s.end > "15:00" : s.start < "15:00")
      )).length;
      return { id: p.id, n };
    }).sort((a, b) => b.n - a.n);
    check(scores[0].n >= Math.max(4, items.length / 2, scores[1].n + 3),
      "Не удалось различить одноимённых сотрудников по декабрю.");
    return scores[0].id;
  });
  check(new Set(matched).size === 24, "Неоднозначное совпадение имён.");
  return matched;
}

export function prepareHistory(data, batch) {
  const ids = matchPeople(data, batch);
  const old = data.live.filter((s) => !s.id.startsWith(prefix));
  const existing = data.live.filter((s) => s.id.startsWith(prefix));
  const filled = new Set(old.map((s) => s.day));
  const weeks = new Set(data.published);
  const protectedWeeks = new Set([
    ...Object.keys(data.drafts), ...Object.keys(data.draftPatterns || {}),
    ...Object.keys(data.patterns || {}),
    ...old.map((s) => monday(s.day)).filter((w) => !weeks.has(w)),
  ]);
  const sameDay = new Map();
  const added = [];
  const days = new Set();
  const full = new Set();
  const headCount = new Set();
  let joined = 0;
  check(batch.rows.length === 3402, "Неполная история.");
  for (const [i, tuple] of batch.rows.entries()) {
    const [day, shop, index, mark, start, end, a, b] = tuple;
    const who = ids[index];
    check(validDay(day) && day >= "2026-01-01" && day < "2026-12-01" &&
      who && [0, 1, 2, 3].includes(shop) && ["Э", "К", "Э/К", ""].includes(mark) &&
      !hourError({ start, end }) && (!a || !hourError({ start: a, end: b })), "Проверьте смены.");
    const w = monday(day);
    // Skip an entire day with existing work. Never publish an unpublished
    // schedule, change a draft, replace a correction, or add days beyond November.
    if (filled.has(day) || protectedWeeks.has(w)) continue;
    const s = { id: prefix + i, who, day, shop, start, end, mark, note: "" };
    if (a) s.actual = { start: a, end: b };
    const bucket = day + ":" + who;
    const prior = sameDay.get(bucket) || [];
    const conflict = (x, y) => x.start < y.end && x.end > y.start;
    check(prior.every((r) => !conflict(s, r) && !conflict(s.actual || s, r.actual || r)),
      "Пересечение смен.");
    if (prior.some((r) => r.shop === shop && r.end === start)) {
      joined++;
      if (end === "23:00" && prior.some((r) => r.shop === shop && r.start === "07:30")) full.add(bucket);
    }
    if (start === "07:30" && end === "23:00") full.add(bucket);
    prior.push(s);
    sameDay.set(bucket, prior);
    added.push(s);
    headCount.add(who);
    weeks.add(w);
    days.add(day);
  }
  check(headCount.size === 24, "Проверьте охват команды.");
  const summary = {
    people: headCount.size, days: days.size, records: added.length, duties: added.length - joined,
    full: full.size, skipped: batch.rows.length - added.length, preserved: old.length,
    december: old.filter((r) => r.day.startsWith("2026-12-")).length,
    drafts: Object.keys(data.drafts).length, installed: existing.length > 0,
  };
  if (existing.length) {
    // Replay is read-only, including after a later manual adjustment.
    const expected = new Map(added.map((s) => [s.id, JSON.stringify(s)]));
    summary.verified = existing.length === added.length && existing.every((s) =>
      expected.get(s.id) === JSON.stringify(s) && data.published.includes(monday(s.day)));
    return { summary };
  }
  return {
    summary,
    updated: { ...data, live: [...added, ...old], published: [...weeks] },
  };
}
