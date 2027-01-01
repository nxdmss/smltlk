import { test } from "node:test";
import assert from "node:assert/strict";
import { propose, type Options, type Proposal } from "../lib/auto-plan";
import { applyChange, Invalid } from "../lib/roster";
import { add, days, monday, presetHours, shops, type Data, type Shift } from "../lib/schedule";
import { testTeam } from "./people";

const month = "2027-01-01", from = "2027-01-04", last = "2027-01-31", now = from + "T06:00";
function roster(size = 22): Data {
  const people = testTeam().slice(0, size);
  if (size) people[0].name = "Анна";
  for (const p of people.slice(12)) {
    p.job = "Кассир";
    p.skill = "cashier";
  }
  return { people, live: [], published: [], notices: [], drafts: {} };
}
function shift(day: string, who: string, period: 0 | 1): Shift {
  return {
    id: day + who, day, shop: 0, who, note: "Вручную", mark: "Э", ...presetHours(0)[period],
  };
}
function preview(d: Data, options: Partial<Options>, time = now) {
  const before = structuredClone(d);
  const result = propose(d, time, { month, from, text: "", excluded: [], allowFull: false, ...options });
  assert.deepEqual(d, before, "Preview must be read-only");
  return result;
}
function save(d: Data, p: Proposal, time = now) {
  assert.deepEqual(p.errors, []);
  const before = structuredClone(d);
  assert.equal(applyChange(d, p.change, "", true, time), undefined);
  assert.deepEqual({ ...d, drafts: before.drafts }, before);
  for (const [week, rows] of Object.entries(before.drafts)) {
    for (const s of rows) assert.deepEqual(d.drafts[week].find(r => r.id === s.id), s);
  }
  // Check that every proposed row really made the round trip through the compact wire format.
  for (const { day, start, end, shop, who, mark } of p.assignments) {
    const rows = d.drafts[monday(day)].filter(s => s.day === day && s.who === who);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], { id: rows[0].id, note: "", day, start, end, shop, who, mark });
  }
}

test("Jan 4–31: 12 baristas and 10 cashiers fill all 448 slots with a protected day off", () => {
  const d = roster(), options = { text: "Анна вых 9" };
  const proposal = preview(d, options);
  assert.deepEqual(proposal.vacancies, []);
  assert.equal(proposal.assignments.length, 448);
  save(d, proposal);
  const rows = Object.values(d.drafts).flat();
  assert.equal(rows.length, 448);
  assert.ok(rows.some(s => s.who === "p0"));
  assert.ok(!rows.some(s => s.day === "2027-01-09" && s.who === "p0"));

  // Check the schedule independently of the optimizer and the vacancy finder.
  const positions = new Set(rows.map(s => [s.day, s.shop, s.start, s.end, s.mark].join("/")));
  for (const day of days(from, 28)) {
    for (const [shop] of shops.entries()) {
      for (const { start, end } of presetHours(shop)) {
        for (const mark of ["Э", "К"]) assert.ok(positions.has([day, shop, start, end, mark].join("/")));
      }
    }
  }
  for (const person of d.people) {
    const byDay = rows.filter(s => s.who === person.id).sort((a, b) => a.day.localeCompare(b.day));
    let run = 0;
    for (const [i, s] of byDay.entries()) {
      if (person.skill === "cashier") assert.equal(s.mark, "К");
      const prev = byDay[i - 1];
      assert.notEqual(prev?.day, s.day);
      if (prev && add(prev.day, 1) === s.day) {
        assert.ok(!(prev.end === "23:00" && s.start === "07:30"));
        run++;
      } else run = 1;
      assert.ok(run <= 3);
    }
  }
  const saved = structuredClone(d);
  assert.throws(() => applyChange(d, proposal.change, "", true, now), Invalid);
  assert.deepEqual(d, saved);
  const repeat = preview(d, options);
  assert.deepEqual(repeat.errors, []);
  assert.deepEqual(repeat.assignments, []);
  assert.deepEqual(repeat.vacancies, []);
  assert.deepEqual(repeat.change.slots, []);
});

test("Manual drafts override published cells, including removals, without rewriting adjacent months", () => {
  const d = roster();
  const removed = shift("2027-01-06", "p2", 0);
  const fixed = shift("2027-01-12", "p4", 1);
  const manual = shift("2027-01-05", "p3", 1);
  const previous = shift("2026-12-31", "p0", 1);
  const next = shift("2027-02-01", "p1", 0);
  d.live = [previous, ...days(month, 3).map(day => shift(day, "p0", 1)), removed, fixed];
  d.published = [...new Set(d.live.map(s => monday(s.day)))];
  d.drafts = { [from]: [manual], [next.day]: [next] };
  const p = preview(d, { text: "Анна первая 6 ST-1" });
  assert.ok(!p.assignments.some(a => a.who === "p0" && a.day === from));
  assert.ok(!p.assignments.some(a => a.who === "p1" && a.day === last && a.part !== 0));
  assert.ok(p.assignments.every(a => a.day >= from && a.day <= last));
  save(d, p);
  assert.ok(!d.drafts[from].some(s => s.id === removed.id));
  assert.ok(d.drafts[from].some(s => s.day === removed.day && s.shop === 0 && s.start === "07:30" && s.who === "p0"));
  assert.deepEqual(d.drafts[monday(fixed.day)].find(s => s.id === fixed.id), fixed);
  assert.ok(!d.drafts[monday(previous.day)]);
  assert.deepEqual(d.drafts[next.day], [next]);
});

test("A requested first, second or full duty is exact, even when automatic extensions are enabled", () => {
  for (const [kind, part, allowFull, start, end] of [
    ["первая", 0, true, "07:30", "15:00"],
    ["вторая", 1, true, "15:00", "23:00"],
    ["полная", 2, false, "07:30", "23:00"],
  ] as const) {
    const d = roster(1);
    d.people[0].skill = "cashier";
    const p = preview(d, { from: last, text: "Анна " + kind + " 31 ST-2", allowFull });
    assert.deepEqual(p.assignments, [{ day: last, who: "p0", part, shop: 1, start, end, mark: "К" }]);
    assert.equal(p.vacancies.length, part === 2 ? 14 : 15);
    save(d, p);
  }
});

test("With only eight baristas the full-day option can cover all sixteen positions on Jan 31", () => {
  for (const allowFull of [false, true]) {
    const d = roster(8);
    const p = preview(d, { from: last, allowFull });
    assert.equal(p.assignments.length, 8);
    assert.equal(p.vacancies.length, allowFull ? 0 : 8);
    assert.ok(p.assignments.every(a => (a.part === 2) === allowFull));
    save(d, p);
  }
});

test("An excluded, archived or unqualified employee cannot take a vacancy", () => {
  const d = roster(4);
  d.people[1].archived = true;
  delete d.people[2].skill;
  d.people[3].skill = "cashier";
  const p = preview(d, { from: last, excluded: ["p0"] });
  assert.deepEqual(p.change.people, ["p3"]);
  assert.equal(p.assignments.length, 1);
  assert.equal(p.assignments[0].mark, "К");
  assert.equal(p.vacancies.length, 15);
  assert.equal(p.vacancies.filter(s => s.mark === "Э").length, 8);
  save(d, p);

  for (const empty of [roster(0), roster(1), roster(2)]) {
    if (empty.people[1]) delete empty.people[1].skill;
    const none = preview(empty, { from: last, excluded: ["p0"] });
    assert.ok(none.errors.length);
    assert.deepEqual(none.change.slots, []);
  }
});

test("Conflicting requests and existing shifts are reported instead of silently overriding rules", () => {
  const d = roster(1);
  d.drafts[monday(last)] = [shift(last, "p0", 0)];
  for (const text of ["Анна вых 31", "Анна вторая 31", "Анна первая 31 ST-2"]) {
    const p = preview(d, { from: last, text });
    assert.ok(p.errors.length);
    assert.deepEqual(p.change.slots, []);
  }
  assert.deepEqual(preview(d, { from: last, text: "Анна первая 31 ST-1" }).errors, []);
  const conflict = preview(roster(), { text: "Анна вых 9; Анна первая 9" });
  assert.ok(conflict.errors.length);
  assert.deepEqual(conflict.change.slots, []);

  const adjacent = roster(1);
  adjacent.live = [shift("2027-02-01", "p0", 0)];
  adjacent.published = ["2027-02-01"];
  assert.ok(preview(adjacent, { from: last, text: "Анна вторая 31" }).errors.length);
  assert.ok(preview(roster(1), { from: last, excluded: ["p0"], text: "Анна полная 31" }).errors.length);
});

test("Custom hours, interrupted full days and the server clock are respected", () => {
  const d = roster(1);
  d.draftPatterns = { [monday(last)]: { 0: [
    { start: "08:00", end: "14:00" }, { start: "14:30", end: "22:30" },
  ] } };
  const options = { from: last, allowFull: true };
  const time = last + "T08:00";
  assert.ok(preview(d, { ...options, text: "Анна полная 31 ST-1" }).errors.length);
  assert.ok(preview(d, { ...options, text: "Анна первая 31 ST-1" }, time).errors.length);
  const p = preview(d, { ...options, text: "Анна вторая 31 ST-1" }, time);
  assert.equal(p.vacancies.length, 7);
  assert.equal(p.assignments[0].start, "14:30");
  assert.equal(p.assignments[0].end, "22:30");
  save(d, p, time);
});

test("A full-day request without a shop leaves room for two first shifts restricted to ST-1", () => {
  const d = roster(3);
  d.people[1].name = "Лена";
  d.people[2].name = "Света";
  const p = preview(d, { from: last, text: "Анна полная 31; Лена первая 31 ST-1; Света первая 31 ST-1" });
  save(d, p);
  const first = p.assignments.filter(a => a.part === 0 && a.shop === 0);
  assert.deepEqual(first.map(a => a.who).sort(), ["p1", "p2"]);
  assert.deepEqual(first.map(a => a.mark).sort(), ["К", "Э"]);
  assert.ok(p.assignments.some(a => a.who === "p0" && a.shop !== 0 && a.part === 2));
});

test("Existing halves count as one requested full day only at the same shop without a break", () => {
  const d = roster(1);
  const morning = shift(last, "p0", 0);
  const evening = { ...shift(last, "p0", 1), id: "evening" };
  d.published = [monday(last)];
  const options = { from: last, text: "Анна полная 31 ST-1" };
  for (const other of [{ ...evening, shop: 1 }, { ...evening, start: "15:30" }]) {
    d.live = [morning, other];
    assert.ok(preview(d, options).errors.length);
  }
  d.live = [morning, evening];
  const p = preview(d, options);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.assignments, []);
});
