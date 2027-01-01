import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, Invalid } from "../lib/roster";
import { type Change, type Data, type PlanSlot, type Shift, monday, presetHours } from "../lib/schedule";
import { publicationVacancies } from "../lib/publication";
import { testTeam } from "./people";

type Plan = Extract<Change, { type: "planDraft" }>;
const month = "2027-01-01", week = monday(month), now = "2026-12-30T12:00";
function roster(...live: Shift[]): Data {
  return {
    people: testTeam(), live, published: [...new Set(live.map((s) => monday(s.day)))],
    drafts: {}, notices: [],
  };
}
function shift(day: string, period: 0 | 1 | 2 = 0, who = "p0"): Shift {
  const pair = presetHours(0);
  return {
    id: day + who, day, shop: 0, who, note: "Сохранить", mark: "Э",
    start: pair[period === 1 ? 1 : 0].start, end: pair[period === 0 ? 0 : 1].end,
  };
}
function plan(...slots: PlanSlot[]): Plan {
  return { type: "planDraft", month, people: ["p0", "p1"], slots };
}
function reject(d: Data, change: Plan, message: RegExp, owner = true, time = now) {
  const before = structuredClone(d);
  assert.throws(
    () => applyChange(d, change, "", owner, time),
    (e) => e instanceof Invalid && message.test(e.message),
  );
  assert.deepEqual(d, before);
}

test("A plan adds only draft rows, preserves manual changes, uses server times and never publishes", () => {
  const d = roster(shift("2026-12-31", 1, "p2"), shift(month, 0, "p3"), shift("2027-01-06"));
  d.drafts[week] = [{ ...d.live[0], note: "Сохранить правку" }]; // p3 removed in draft
  d.draftPatterns = { [week]: { 0: [{ start: "08:00", end: "14:00" }, { start: "14:00", end: "22:00" }] } };
  d.swaps = [{ id: "x", from: "p0", to: "p2", give: "y", take: null, signature: "", seen: false }];
  const before = structuredClone(d);
  const c = plan([4, 1, 0, "К", 1], [1, 0, 2, "Э", 0], [1, 0, 1, "К", 1]);
  assert.equal(applyChange(d, c, "", true, now), undefined);
  assert.deepEqual({ ...d, drafts: before.drafts }, before);
  const next = "2027-01-04";
  assert.deepEqual(Object.keys(d.drafts).sort(), [week, next]);
  assert.deepEqual(d.drafts[week][0], before.drafts[week][0]);
  assert.deepEqual(d.drafts[next][1], before.live[2]);
  const additions = [d.drafts[week][1], d.drafts[week][2], d.drafts[next][0]];
  assert.ok(additions.every(s => s.autoPlanned === true));
  assert.deepEqual(additions.map(({ id, autoPlanned, ...s }) => s), [
    { day: month, shop: 0, who: "p0", mark: "Э", start: "08:00", end: "22:00", note: "" },
    { day: month, shop: 0, who: "p1", mark: "К", start: "14:00", end: "22:00", note: "" },
    { day: next, shop: 1, who: "p1", mark: "К", start: "07:30", end: "15:00", note: "" },
  ]);
  assert.equal(d.drafts[week].length, 3);
  assert.equal(new Set(additions.map((s) => s.id)).size, 3);
  assert.ok(additions.every((s) => s.id && !before.live.some((p) => p.id === s.id)));
  reject(d, c, /занята/);
});

test("The server validates admin access, month, people, compact tuple shape and index", () => {
  const d = roster();
  const c = plan([1, 0, 0, "Э", 0]);
  reject(d, c, /администратор/, false);
  for (const month of ["2027-01", "2027-01-02", "2027-13-01", ""]) reject(d, { ...c, month }, /месяц/);
  reject(d, { ...plan([29, 0, 0, "Э", 0]), month: "2027-02-01" }, /даты/);
  for (const people of [[], ["p1", "p1"], ["unknown"]]) reject(d, { ...c, people }, /список/);
  reject(d, plan(), /количество/);
  for (const slot of [
    null, [], [1, 0, 0, "К", 0, "override"], ["1", 0, 0, "К", 0], [0, 0, 0, "К", 0],
    [1, 4, 0, "К", 0], [1, 0, 3, "К", 0], [1, 0, 0, "Э/К", 0], [1, 0, 0, "К", 2], [1, 0, 0, "К", 0.1],
  ]) reject(d, plan(slot as PlanSlot), /./);
  d.people[0].archived = true;
  reject(d, c, /список/);
});

test("An invalid last slot rolls back earlier weeks, including existing drafts", () => {
  const d = roster();
  d.drafts[week] = [shift("2026-12-30", 0, "p2")];
  d.people[1].skill = "cashier";
  const c = plan([1, 0, 0, "Э", 0], [15, 2, 0, "К", 1], [31, 3, 0, "Э", 1]);
  reject(d, c, /допуска/);
  delete d.people[1].skill;
  reject(d, c, /допуска/);
});

test("Only vacant cells can be filled, including both halves of a full day", () => {
  for (const period of [0, 1, 2] as const) {
    reject(roster(shift(month, period, "p2")), plan([1, 0, 2, "Э", 0]), /занята/);
  }
  const combined = { ...shift(month, 0, "p2"), mark: "Э/К" };
  reject(roster(combined), plan([1, 0, 0, "К", 0]), /занята/);
  reject(roster(), plan([1, 0, 2, "Э", 0], [1, 0, 1, "Э", 1]), /занята/);
  reject(roster(), plan([1, 0, 0, "Э", 0], [1, 3, 1, "К", 0]), /уже есть/);
  reject(roster(shift(month)), plan([1, 0, 1, "Э", 0]), /уже есть/);
  const d = roster();
  d.patterns = { [week]: { 0: [{ start: "08:00", end: "14:00" }, { start: "15:00", end: "21:00" }] } };
  reject(d, plan([1, 0, 2, "Э", 0]), /перерыв/);
  reject(d, plan([1, 0, 0, "Э", 0]), /началась/, true, "2027-01-01T08:00");
  reject(d, plan([1, 0, 1, "Э", 0]), /началась/, true, "2027-01-02T00:00");
  applyChange(d, plan([1, 0, 1, "Э", 0]), "", true, "2027-01-01T14:59");
  assert.equal(d.drafts[week][0].start, "15:00");
});

test("Evening to morning is blocked in both directions across weeks, years and full shifts", () => {
  reject(roster(shift("2026-12-31", 2)), plan([1, 2, 0, "Э", 0]), /вечерней/);
  reject(roster(shift("2027-02-01")), plan([31, 2, 2, "К", 0]), /вечерней/);
  const d = roster();
  d.drafts["2027-02-01"] = [shift("2027-02-01", 2)];
  reject(d, plan([31, 0, 1, "Э", 0]), /вечерней/);
  reject(roster(), plan([4, 0, 0, "Э", 0], [3, 0, 1, "Э", 0]), /вечерней/);
  reject(roster(), plan([3, 0, 1, "Э", 0], [4, 0, 2, "Э", 0]), /вечерней/);
});

test("An insertion cannot connect workdays into a four-day streak, regardless of slot order", () => {
  const d = roster(shift("2026-12-30"), shift("2026-12-31"), shift("2027-01-02"));
  reject(d, plan([1, 0, 0, "Э", 0]), /трёх/);
  reject(roster(), plan(...[5, 2, 4, 3].map((date): PlanSlot => [date, 3, 0, "К", 0])), /трёх/);
  applyChange(d, plan([3, 0, 0, "Э", 0], [4, 1, 1, "Э", 0]), "", true, now);
  assert.equal(d.drafts[week].length, 4);
});

test("A full 31-day plan fits in one change request and fills every monthly slot", () => {
  const d = roster();
  const c = plan();
  c.people = d.people.map((p) => p.id);
  for (let day = 1; day <= 31; day++) {
    for (const period of [0, 1] as const) {
      for (let i = 0; i < 8; i++) {
        c.slots.push([day, Math.floor(i / 2), period, i % 2 ? "К" : "Э", ((day - period) % 3) * 8 + i]);
      }
    }
  }
  assert.ok(Buffer.byteLength(JSON.stringify({ version: 1, change: c })) < 32768);
  applyChange(d, c, "", true, now);
  assert.equal(Object.values(d.drafts).flat().length, 496);
  assert.deepEqual(publicationVacancies(d, month, true), []);
  assert.deepEqual(d.live, []);
});
