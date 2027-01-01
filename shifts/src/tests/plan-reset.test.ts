import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, Invalid } from "../lib/roster";
import { preparePlan } from "../lib/plan-reset";
import { add, monday, presetHours, type Change, type Data, type PlanReset, type PlanSlot, type Shift } from "../lib/schedule";
import { testTeam } from "./people";

const now = "2026-12-30T12:00", month = "2027-01-01", week = monday(month);
const auto: PlanReset = { from: month, scope: "auto", count: 1 };
function shift(day = month, extra: Partial<Shift> = {}): Shift {
  return { id: day, day, shop: 0, who: "p0", mark: "Э", ...presetHours(0)[0], note: "", autoPlanned: true, ...extra };
}
function roster(...live: Shift[]): Data {
  return { people: testTeam().slice(0, 4), live, published: [...new Set(live.map(s => monday(s.day)))], drafts: {}, notices: [] };
}
function clear(reset = auto): Change {
  return { type: "clearPlan", month, reset };
}
function replace(...slots: PlanSlot[]): Extract<Change, { type: "planDraft" }> {
  return { type: "planDraft", month, reset: auto, slots, people: ["p0", "p1"] };
}
function send(d: Data, c: Change, time = now) {
  return applyChange(d, c, "", true, time);
}
function reject(d: Data, change: Change, time = now, admin = true) {
  const before = structuredClone(d);
  assert.throws(() => applyChange(d, change, admin ? "" : "p0", admin, time), Invalid);
  assert.deepEqual(d, before);
}

test("Preview uses effective drafts, respects both month edges and never changes the source", () => {
  const first = "2027-04-01", from = "2027-04-02", last = "2027-04-30";
  const prior = shift("2027-03-31"), earlier = shift(first), next = shift("2027-05-01");
  const manual = shift(from, { id: "manual", who: "p1" });
  delete manual.autoPlanned;
  const d = roster(prior, earlier, shift(from), shift("2027-04-03"), shift(last), next);
  d.drafts[monday(first)] = [prior, earlier, shift(from), manual]; // April 3 already removed.
  d.drafts["2027-05-03"] = [shift("2027-05-03")];
  const before = structuredClone(d);
  const a = preparePlan(d, first, from, now, "auto");
  assert.deepEqual(a.removed.map(s => s.id), [from, last]);
  assert.deepEqual(a.data.drafts[monday(first)], [prior, earlier, manual]);
  assert.deepEqual(a.data.drafts[monday(last)], [next]);
  assert.equal(a.data.drafts["2027-05-03"], d.drafts["2027-05-03"]);
  assert.equal(a.data.live, d.live);
  const all = preparePlan(d, first, from, now, "all");
  assert.deepEqual(all.removed.map(s => s.id), [from, "manual", last]);
  assert.deepEqual(d, before);
});

test("Even a full reset excludes started, corrected and absent rows, including a moved live shift", () => {
  const current = "2027-01-01T07:30";
  const started = shift(), corrected = shift("2027-01-02", { actual: presetHours(0)[0] });
  const absent = shift("2027-01-03", { absent: true });
  const d = roster(started, corrected, absent);
  const moved = { ...started, ...presetHours(0)[1] };
  const evening = shift(month, { id: "later", who: "p2", ...presetHours(0)[1] });
  d.drafts[week] = [moved, evening, corrected, absent];
  const p = preparePlan(d, month, month, current, "all");
  assert.deepEqual(p.removed, [evening]);
  send(d, clear({ ...auto, scope: "all" }), current);
  assert.deepEqual(d.drafts[week], [moved, corrected, absent]);
  assert.deepEqual(d.live, [started, corrected, absent]);
});

test("Clearing is admin-only and validates range, scope and the exact still-removable count", () => {
  const d = roster(shift(), shift("2027-01-02"));
  reject(d, clear({ ...auto, count: 2 }), now, false);
  reject(d, clear({ ...auto, count: 2 }), "2027-01-01T07:30");
  reject(d, clear({ ...auto, count: 1 }), "2027-01-02T06:00");
  reject(d, { type: "clearPlan", month: "2027-01-02", reset: { ...auto, from: "2027-01-02" } });
  for (const reset of [
    null, {}, { ...auto, from: "2027-02-01" }, { ...auto, from: "2027-01-32" },
    { ...auto, scope: "other", count: 2 }, { ...auto, count: "2" }, { ...auto, count: -1 }, auto,
  ]) reject(d, clear(reset as PlanReset));
  reject(roster(), clear({ ...auto, count: 0 }));
  reject(d, { ...replace([1, 0, 0, "Э", 1]), reset: null } as unknown as Change);
  reject(d, replace([1, 0, 0, "Э", 1]));
  reject(d, { ...replace([1, 3, 0, "Э", 1]), reset: { ...auto, from: "2027-01-02" } });
});

test("Clear keeps a deletion draft for live shifts, no empty draft for unsent rows and no exchange effects", () => {
  const d = roster(shift());
  d.drafts["2027-01-04"] = [shift("2027-01-05")];
  d.swaps = [{ id: "x", from: "p0", to: "p1", give: month, take: null, signature: "", seen: false }];
  const expected = structuredClone(d);
  expected.drafts = { [week]: [] };
  assert.equal(send(d, clear({ ...auto, count: 2 })), undefined);
  assert.deepEqual(d, expected);
  // A second calculation after clearing restores the existing ID without a new publication.
  send(d, { ...replace([1, 0, 0, "Э", 0]), reset: { ...auto, count: 0 } });
  assert.deepEqual(d.drafts, {});
  assert.deepEqual(d.live, expected.live);
  assert.deepEqual(d.swaps, expected.swaps);
});

test("A reset retains a draft that changes only the shift hours and drops an unchanged week", () => {
  const d = roster(shift());
  send(d, replace([1, 0, 0, "Э", 0]));
  assert.deepEqual(d.drafts, {});
  d.draftPatterns = { [week]: { 2: [{ start: "08:00", end: "14:00" }, { start: "14:00", end: "22:00" }] } };
  d.drafts[week] = structuredClone(d.live);
  send(d, replace([1, 0, 0, "Э", 0]));
  assert.deepEqual(d.drafts[week], d.live);
  assert.equal(d.draftPatterns[week][2][0].start, "08:00");
});

test("Recalculation reuses unchanged IDs and notes, notifying only the affected staff upon publication", () => {
  const old = shift(month, { note: "Сохранить" });
  const d = roster(old, shift("2027-01-02"));
  const extra = shift("2027-01-03", { id: "draft-only", who: "p1" });
  d.drafts[week] = [...d.live, extra];
  const plan = replace([1, 0, 0, "Э", 0], [2, 0, 0, "Э", 1], [3, 0, 0, "Э", 1]);
  plan.reset = { ...auto, count: 3 };
  assert.equal(send(d, plan), undefined);
  assert.deepEqual(d.drafts[week][0], old);
  assert.deepEqual(d.drafts[week][2], extra);
  assert.notEqual(d.drafts[week][1].id, d.live[1].id);
  assert.ok(d.drafts[week].every(s => s.autoPlanned));
  assert.equal(d.notices.length, 0);
  send(d, { type: "publish", week });
  assert.ok(!d.notices.some(n => n.shiftDay === month));
  assert.equal(d.notices.filter(n => n.shiftDay === "2027-01-02").length, 2);
});

test("A late invalid assignment rolls back removals, new weeks and the latest planner settings", () => {
  const d = roster(shift());
  d.planSettings = { [month]: { from: month, rules: [], allowFull: false, excluded: ["p3"] } };
  d.people[1].skill = "cashier";
  const settings = { from: month, allowFull: true, excluded: [] };
  reject(d, { ...replace([1, 1, 0, "Э", 0], [31, 2, 0, "Э", 1]), settings });
  send(d, { ...replace([1, 1, 0, "Э", 0]), settings });
  assert.equal(d.planSettings[month].allowFull, true);
  assert.equal(d.drafts[week][0].shop, 1);
  assert.equal(d.live[0].shop, 0);
});

test("Edits, substitutions, copied weeks and accepted transfers turn automatic rows into manual rows", () => {
  const old = shift();
  const edit = roster(old);
  send(edit, { type: "save", item: { ...old, note: "Правка" }, week, dates: [month] });
  const substitute = roster(old);
  send(substitute, { type: "replace", week, ids: [old.id], who: "p1" });
  const copy = roster(old);
  send(copy, { type: "copy", week: add(week, 7) });
  for (const d of [edit, substitute, copy]) {
    assert.ok(!Object.values(d.drafts).flat()[0].autoPlanned);
    assert.deepEqual(preparePlan(d, month, month, now, "auto").removed.map(s => s.id), d === copy ? [old.id] : []);
    assert.equal(d.live[0].autoPlanned, true);
  }
  const transfer = roster(old);
  transfer.drafts[week] = structuredClone(transfer.live);
  const accounts = new Set(["p0", "p1"]);
  applyChange(transfer, { type: "transfer", give: old.id, recipient: "Бариста02" }, "p0", false, now, accounts);
  applyChange(transfer, { type: "answer", id: transfer.swaps![0].id, action: "accept" }, "p1", false, now);
  assert.equal(transfer.live[0].who, "p1");
  assert.ok(!transfer.live[0].autoPlanned && !transfer.drafts[week][0].autoPlanned);
  assert.deepEqual(preparePlan(transfer, month, month, now, "auto").removed, []);
});
