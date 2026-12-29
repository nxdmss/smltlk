import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, type Shift, type RateUpdate, monday } from "../lib/schedule";
import { applyChange, project } from "../lib/roster";
import { hourlyRate, payFor, payrollHours, payrollPreview } from "../lib/pay";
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
  assert.deepEqual(hours.get("p0"), { actual: 430, pending: 450 });
  assert.deepEqual(hours.get("p1"), { actual: 0, pending: 450 });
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
  assert.deepEqual(preview.entries, edits);
  assert.deepEqual(preview.errors, []);
  assert.equal(hourlyRate(d.people[0], month), 15000);
  assert.equal(preview.rows.get("p2")!.pay, null);
  assert.deepEqual(preview.total, {
    confirmed: 143333,
    pending: 315375,
    earned: 458708,
    estimate: true,
    missing: 1,
  });
  send(d, preview.entries);
  for (const person of team) {
    const v = project(d, false, person.id, false, 1, now);
    assert.deepEqual(preview.rows.get(person.id)?.pay, payFor(v.people[0], v.live, month, now));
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
