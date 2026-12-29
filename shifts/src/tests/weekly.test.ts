import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "./fixture";
import { applyChange, project } from "../lib/roster";
import {
  type Data,
  type Change,
  type Shift,
  type Hours,
  add,
  monday,
  presetHours,
  planned,
  within,
  days,
} from "../lib/schedule";
import {
  hoursFor,
  patternChanges,
  assignments,
  openDates,
  candidates,
  namesForSlot,
  patternError,
} from "../lib/weekly";

const now = "2026-12-28T17:25",
  current = monday(now.slice(0, 10)),
  week = add(current, 21);
const early = [
  { start: "08:30", end: "15:30" },
  { start: "15:30", end: "22:00" },
];
const sample: Shift = { id: "", day: week, shop: 0, mark: "Э", who: "p0", note: "", ...presetHours(0)[0] };
const change = (d: Data, c: Change) => applyChange(d, c, "", true, now);
const assign = (d: Data, s: Shift, dates = [s.day]) =>
  change(d, { type: "save", item: s, week: monday(s.day), dates });
const adjust = (d: Data, hours: Hours[], w = week) =>
  change(d, { type: "pattern", shop: 0, week: w, hours });
test("Time changes apply to the selected shop only. Actual hours, started and custom shifts survive", () => {
  const d = seed(now);
  const old = structuredClone(within(d.live, current));
  const later = old.find((s) => s.shop === 0 && s.day === add(current, 1) && s.start === "07:30")!;
  assign(d, { ...later, start: "09:45" });
  adjust(d, early, current);
  const after = planned(d, current);
  for (const s of old) {
    const shift = after.find((b) => b.id === s.id)!;
    if (s.id === later.id) assert.equal(shift.start, "09:45");
    else if (s.shop !== 0 || s.day === current) assert.deepEqual(shift, s);
    else assert.deepEqual(shift, { ...s, ...early[+(s.start === "15:00")] });
  }
  assert.deepEqual(within(d.live, current), old);
  assert.deepEqual(patternChanges(d, current), [0]);
  assert.deepEqual(hoursFor(d, add(current, 7), 0), presetHours(0));
  const staff = project(d, true, "p0", false, 2, now);
  assert.equal(staff.draftPatterns, undefined);
  assert.deepEqual(staff.drafts, {});
  change(d, { type: "discard", week: current });
  assert.deepEqual(hoursFor(d, current, 0), presetHours(0));
  assert.deepEqual(planned(d, current), old);
});
test("Week draft, copied hours, multiple positions, and an independent draft in another week", () => {
  const d = seed(now),
    next = add(week, 7);
  adjust(d, early);
  assert.deepEqual(hoursFor(d, week, 0), early);
  assert.deepEqual(hoursFor(d, week, 0, true), presetHours(0));
  assign(d, { ...sample, ...early[0] }, [week, add(week, 2), add(week, 4)]);
  change(d, { type: "publish", week });
  assert.deepEqual(hoursFor(d, week, 0, true), early);
  change(d, { type: "copy", week: next });
  assert.deepEqual(hoursFor(d, next, 0), early);
  assert.equal(planned(d, next).length, 3);
  assert.ok(planned(d, next).every((s) => s.start === "08:30" && s.mark === "Э" && !s.actual));
  assert.throws(() => change(d, { type: "copy", week: next }));
  assert.deepEqual(within(d.live, next), []);
  adjust(d, presetHours(0));
  change(d, { type: "weeks", action: "publish", weeks: [week] });
  assert.deepEqual(hoursFor(d, week, 0), presetHours(0));
  assert.deepEqual(hoursFor(d, next, 0), early);
  change(d, { type: "weeks", action: "discard", weeks: [next] });
  assert.deepEqual(hoursFor(d, next, 0), presetHours(0));
  assert.deepEqual(planned(d, next), []);
});
test("A staff role cannot change the template. Conflicts and invalid settings leave no partial changes", () => {
  const d = seed(now);
  assign(d, sample);
  assign(d, { ...sample, shop: 1, start: "15:00", end: "19:00" });
  const before = structuredClone(d);
  assert.throws(() => adjust(d, early), /уже есть/);
  assert.throws(() => adjust(d, [{ ...early[0], end: "16:30" }, early[1]]), /пересекаются/);
  assert.throws(() => adjust(d, [early[0]]));
  assert.throws(() => adjust(d, [{ start: "25:00", end: "11:00" }, early[1]]));
  assert.throws(
    () => applyChange(d, { type: "pattern", week, shop: 0, hours: early }, "p0", false, now),
    /администратор/,
  );
  assert.deepEqual(before, d);
  assert.equal(patternError(presetHours(3)), "");
});
test("Only free dates are offered for a role and staff availability includes all locations", () => {
  const d = seed(now);
  assign(d, { ...sample, mark: "Э/К" });
  assign(d, { ...sample, day: add(week, 2), shop: 2, who: "p1" });
  assign(d, { ...sample, day: add(week, 3), who: "p2", mark: "К" });
  const rows = planned(d, week);
  const pair = assignments(rows, 0, week, 0);
  assert.equal(pair[0][0].id, pair[1][0].id);
  assert.deepEqual(openDates(rows, week, sample), days(week).slice(1));
  assert.ok(!openDates(rows, week, { ...sample, mark: "К" }).includes(add(week, 3)));
  const options = candidates(d.people, rows, sample, [add(week, 1), add(week, 2)]);
  assert.equal(options.at(-1)?.p.id, "p1");
  assert.equal(options.at(-1)?.conflict?.shop, 2);
  assert.equal(options.at(-1)?.total, 450);
  assert.equal(options[0].total, 0);
  assert.equal(options.filter((o) => o.conflict).length, 1);
});
test("A reset of the hours returns an otherwise untouched week to clean state", () => {
  const d = seed(now);
  adjust(d, early);
  adjust(d, presetHours(0));
  assert.equal(d.drafts[week], undefined);
  assert.equal(d.draftPatterns?.[week], undefined);
});

test("An early handover stays in the second column before and after publication", () => {
  const d = seed(now);
  const pattern = [
    { start: "06:00", end: "13:00" },
    { start: "13:00", end: "21:30" },
  ];
  adjust(d, pattern);
  assign(d, { ...sample, ...pattern[1], mark: "К" });
  const staffBefore = project(d, true, "p0", false, 2, now);
  assert.equal(staffBefore.patterns?.[week], undefined);
  assert.equal(assignments(planned(d, week), 0, week, 1, hoursFor(d, week, 0))[1].length, 1);
  change(d, { type: "publish", week });
  const staff = project(d, true, "p0", false, 3, now);
  assert.equal(assignments(staff.live, 0, week, 0, staff.patterns?.[week][0])[1].length, 0);
  assert.equal(assignments(staff.live, 0, week, 1, staff.patterns?.[week][0])[1].length, 1);
});

test("Name tiles stay in alphabetical order and check only the chosen slot across shops", () => {
  const d = seed(now);
  const slot = { ...sample, who: "", mark: "К" };
  const staff = [...d.people, { ...d.people[0], id: "former", archived: true as const }];
  const taken = { ...sample, id: "taken", shop: 1 };
  const rows = [
    taken,
    { ...sample, id: "evening", who: "p1", ...presetHours(0)[1] },
    { ...sample, id: "next", who: "p2", day: add(week, 1) },
  ];
  const options = namesForSlot(staff, rows, slot);
  const expected = staff
    .filter((p) => !p.archived)
    .map((p) => p.name)
    .sort((a, b) => a.localeCompare(b, "ru"));
  assert.deepEqual(
    options.map((o) => o.p.name),
    expected,
  );
  assert.deepEqual(
    options.filter((o) => o.conflict).map((o) => o.p.id),
    ["p0"],
  );
  assert.deepEqual(
    namesForSlot(staff, rows, { ...slot, ...presetHours(0)[1] }).map((o) => o.p.name),
    expected,
  );
  assert.equal(
    namesForSlot(staff, rows, taken).some((o) => o.conflict),
    false,
  );
  assert.ok(namesForSlot(staff, rows, { ...slot, who: "former" }).some((o) => o.p.id === "former"));
});
