import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, type Shift, type RateUpdate, monday } from "../lib/schedule";
import { applyChange, project } from "../lib/roster";
import { hourlyRate, employeeMonth, payrollHours, payrollPreview } from "../lib/pay";
import { testTeam } from "./people";

const now = "2026-12-29T16:00",
  month = "2026-12-01",
  week = monday(now.slice(0, 10));
function roster(): Data {
  const people = testTeam().slice(0, 4);
  people[0].rates = { "2026-10-01": 15000, "2027-02-01": 28000 };
  people[3].archived = true;
  const a: Shift = {
    id: "morning",
    who: "p0",
    day: "2026-12-29",
    shop: 0,
    start: "07:30",
    end: "15:00",
    note: "",
    mark: "Э",
  };
  const live = [
    a,
    { ...a, id: "ongoing", start: "15:00", end: "23:00" },
    { ...a, id: "confirmed", day: "2026-12-28", actual: { start: "07:50", end: "15:00" } },
    { ...a, id: "tomorrow", day: "2026-12-30" },
    { ...a, id: "unpublished", day: "2026-12-15" },
    { ...a, id: "previous-month", day: "2026-11-30" },
    { ...a, id: "other", who: "p1", shop: 3 },
  ];
  return {
    people,
    live,
    published: [week, "2026-11-30"],
    notices: [],
    drafts: { [week]: [{ ...a, who: "p2" }] },
  };
}
const edits: RateUpdate[] = [
  { id: "p0", previous: 15000, amount: 20000 },
  { id: "p1", previous: null, amount: 22050 },
];
const send = (d: Data, entries = edits, date = month) =>
  applyChange(d, { type: "rates", month: date, entries }, "", true, now);

test("Rate changes start in the selected month, preserve older and future rates and keep all other employee data intact", () => {
  const d = roster(),
    before = structuredClone(d);
  send(d);
  assert.equal(hourlyRate(d.people[0], "2026-11-30"), 15000);
  assert.equal(hourlyRate(d.people[0], "2027-01-03"), 20000);
  assert.equal(hourlyRate(d.people[0], "2027-02-15"), 28000);
  assert.equal(hourlyRate(d.people[1], month), 22050);
  assert.equal(hourlyRate(d.people[2], month), undefined);
  before.people[0].rates![month] = 20000;
  before.people[1].rates = { [month]: 22050 };
  assert.deepEqual(d, before);
});

test("Rates are admin-only and atomic when any row is invalid, repeated, stale or archived", () => {
  const d = roster(),
    untouched = structuredClone(d);
  assert.throws(() => applyChange(d, { type: "rates", month, entries: edits }, "p0", false, now));
  for (const bad of [
    { id: "p0" },
    { id: "missing" },
    { id: "p3" },
    { previous: 20000 },
    { amount: 0 },
    { amount: -4 },
    { amount: 1.55 },
    { amount: 1e9 },
  ]) {
    assert.throws(() => send(d, [edits[0], { ...edits[1], ...bad }]));
    assert.deepEqual(d, untouched);
  }
  assert.throws(() => send(d, edits, "2026-12-02"));
  assert.throws(() => send(d, []));
  assert.deepEqual(d, untouched);
});

test("Admin and employee earnings agree, including a partial full day. Totals exclude missing rates, future, draft and unpublished shifts", () => {
  const d = roster(),
    hours = payrollHours(d, month, now),
    team = d.people.slice(0, 3);
  assert.equal(hours.has("p2"), false);
  const preview = payrollPreview(
    team,
    hours,
    month,
    new Map([
      ["p0", { text: "200", previous: 15000 }],
      ["p1", { text: "220,50", previous: null }],
    ]),
  );
  assert.deepEqual(preview.rows.get("p0")!.time, { actual: 880, plan: 1830 });
  assert.deepEqual(preview.rows.get("p1")!.time, { actual: 450, plan: 450 });
  assert.deepEqual(preview.entries, edits);
  assert.deepEqual(preview.errors, []);
  assert.equal(hourlyRate(d.people[0], month), 15000);
  assert.equal(preview.rows.get("p2")!.pay, null);
  assert.deepEqual(preview.total, {
    actual: 1330,
    planPay: 775375,
    earned: 458708,
    missing: 1,
  });
  applyChange(d, { type: "rates", month, entries: preview.entries }, "", true, now);
  for (const person of team) {
    const v = project(d, false, person.id, false, 1, now);
    assert.deepEqual(preview.rows.get(person.id)?.pay, employeeMonth(v.people[0], v, month, now).pay);
  }
});
test("Invalid and concurrent edits are highlighted instead of saving over another rate", () => {
  const d = roster(),
    hours = payrollHours(d, month, now);
  const invalid = payrollPreview(
    d.people,
    hours,
    month,
    new Map([
      ["p0", { text: "", previous: 15000 }],
      ["p1", { text: "0", previous: null }],
      ["p2", { text: "2.111", previous: null }],
    ]),
  );
  assert.equal(invalid.errors.length, 3);
  assert.deepEqual(invalid.entries, []);
  const stale = payrollPreview(d.people, hours, month, new Map([["p0", { text: "200", previous: 16000 }]]));
  assert.equal(stale.errors.length, 1);
  assert.deepEqual(stale.entries, []);
});

test("Count every published shift from the first to last calendar day, separating adjacent months in the same week", () => {
  const d = roster(),
    p = d.people[0],
    after = "2027-01-05T00:00";
  const dates = [
    "2026-11-30",
    month,
    "2026-12-13",
    "2026-12-14",
    "2026-12-27",
    week,
    "2026-12-31",
    "2027-01-01",
    "2027-01-03",
    "2027-01-04",
  ];
  d.published = [...new Set(dates.map(monday))];
  d.live = dates.map((day, i) => ({ ...d.live[0], id: "d" + i, day }));
  d.live[1].actual = { start: "08:00", end: "15:00" };
  d.live[6].actual = { start: "07:30", end: "15:00" };
  p.rates = { [month]: 19000, "2027-01-01": 30000 };
  for (const day of dates.slice(1, 7)) {
    const mine = employeeMonth(p, d, day, after);
    assert.deepEqual(mine.time, { actual: 2670, plan: 2700 });
    assert.deepEqual(mine.pay, {
      rate: 19000,
      earned: 845500,
    });
    assert.equal(mine.planPay, 855000);
    const payroll = payrollPreview([p], payrollHours(d, day, after), day, new Map());
    assert.deepEqual(payroll.rows.get(p.id)?.pay, mine.pay);
    assert.equal(payroll.total.earned, 845500);
    assert.equal(payroll.total.actual, 2670);
  }
  assert.equal(employeeMonth(p, d, dates[0], after).pay, null);
  assert.equal(employeeMonth(p, d, dates[7], "2027-01-01T00:00").pay!.earned, 0);
  assert.equal(employeeMonth(p, d, dates[7], after).pay!.earned, 675000);
  d.published = d.published.filter((w) => w !== week);
  assert.equal(employeeMonth(p, d, month, after).pay!.earned, 560500);
  assert.equal(employeeMonth(p, d, dates[7], after).pay!.earned, 225000);
});

test("First rate entered on the 28th covers the full month without changing records on read. Editing saves the monthly rate", () => {
  const d = roster(),
    p = d.people[0],
    after = "2027-01-05T00:00";
  p.rates = { [week]: 19000, "2027-01-01": 23000 };
  d.live = [
    { ...d.live[0], day: month },
    { ...d.live[0], id: "end", day: "2026-12-31" },
  ];
  const before = structuredClone(d);
  assert.equal(hourlyRate(p, "2026-11-30"), undefined);
  assert.equal(hourlyRate(p, month), 19000);
  const worked = payrollHours(d, month, after);
  const row = employeeMonth(p, d, week, after);
  assert.equal(row.periods.length, 1);
  assert.equal(row.pay!.earned, 285000);
  assert.deepEqual(d, before);
  const preview = payrollPreview([p], worked, month, new Map([[p.id, { text: "220", previous: 19000 }]]));
  assert.equal(preview.total.earned, 330000);
  assert.deepEqual(preview.errors, []);
  send(d, preview.entries);
  assert.equal(hourlyRate(p, "2026-12-31"), 22000);
  assert.equal(hourlyRate(p, "2027-01-01"), 23000);
  assert.equal(employeeMonth(p, d, week, after).pay!.earned, 330000);
  assert.deepEqual(d.live, before.live);
});

test("Legacy changes are priced by day within a single month and edited atomically. No new mid-month boundaries", () => {
  const d = roster(),
    p = d.people[0],
    after = "2027-01-05T00:00";
  d.live = [
    { ...d.live[0], day: month },
    { ...d.live[0], id: "end", day: "2026-12-31" },
  ];
  p.rates![week] = 24000;
  const before = structuredClone(d);
  assert.equal(employeeMonth(p, d, month, after).pay!.earned, 292500);
  for (const from of ["2026-12-09", "2026-11-30", "2027-02-01", week]) {
    assert.throws(() => send(d, [edits[0], { ...edits[0], from }]));
  }
  assert.deepEqual(d, before);
  const preview = payrollPreview(
    [p],
    payrollHours(d, week, after),
    month,
    new Map([
      [p.id, { text: "200", previous: 15000 }],
      [p.id + "/" + week, { text: "255", previous: 24000 }],
    ]),
  );
  assert.deepEqual(preview.errors, []);
  assert.deepEqual(preview.entries, [edits[0], { id: p.id, from: week, amount: 25500, previous: 24000 }]);
  send(d, preview.entries);
  assert.equal(hourlyRate(p, "2026-11-30"), 15000);
  assert.equal(hourlyRate(p, "2026-12-27"), 20000);
  assert.equal(hourlyRate(p, "2026-12-31"), 25500);
  assert.equal(hourlyRate(p, "2027-02-01"), 28000);
  assert.deepEqual(employeeMonth(p, d, month, after).pay, preview.rows.get(p.id)?.pay);
});

test("A staff card edits only its own dated rates and rejects stale or cross-profile changes", () => {
  const d = roster();
  d.people[0].rates![week] = 24000;
  const original = structuredClone(d);
  const person = { ...d.people[0], name: "Ольга" };
  const update = (entries: RateUpdate[]) =>
    applyChange(d, { type: "person", person, rate: { month, entries } }, "", true, now);
  const second = { id: person.id, from: week, previous: 24000, amount: 26500 };
  assert.throws(() => update([edits[0], { ...second, previous: 17000 }]));
  assert.throws(() => update([edits[0], edits[1]]));
  assert.deepEqual(d, original);
  update([edits[0], second]);
  assert.equal(d.people[0].name, "Ольга");
  assert.equal(hourlyRate(d.people[0], month), 20000);
  assert.equal(hourlyRate(d.people[0], week), 26500);
  assert.deepEqual(d.people[1], original.people[1]);
  assert.deepEqual(d.live, original.live);
});

test("Leap day counts and rounding happens once per employee per month", () => {
  const d = roster(),
    p = d.people[0],
    now = "2028-03-02T00:00";
  const dates = ["2028-02-01", "2028-02-29", "2028-03-01"];
  d.published = [...new Set(dates.map(monday))];
  d.live = dates.map((day, i) => ({ ...d.live[0], day, id: "d" + i, start: "15:00", end: "15:01" }));
  p.rates = { "2028-02-01": 10000 };
  assert.equal(employeeMonth(p, d, dates[1], now).pay!.earned, 333);
  assert.equal(employeeMonth(p, d, dates[2], now).pay!.earned, 167);
});
