import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, type Shift, type Change, type Hours, monday } from "../lib/schedule";
import { duties, confirmedMinutes, attendanceLabel } from "../lib/full-shifts";
import { applyChange, project } from "../lib/roster";
import { employeeMonth, payrollPreview, payrollHours } from "../lib/pay";
import { teamMonth } from "../lib/team";
import { testTeam } from "./people";

const day = "2026-12-31",
  week = monday(day);
const at = (t: string) => day + "T" + t;
const after = "2027-01-01T00:00";
function roster(): Data {
  const people = testTeam().slice(0, 2);
  people[0].rates = { "2026-12-01": 19000 };
  const am: Shift = { day, shop: 0, who: "p0", id: "am", start: "07:30", end: "15:00", note: "", mark: "Э" };
  const pm = { ...am, id: "pm", start: "15:00", end: "23:00" };
  return { people, live: [am, pm], drafts: {}, notices: [], published: [week] };
}
const change = (d: Data, id: string, hours: Hours | "absent" | null, now = after) =>
  applyChange(d, { type: "confirm", id, hours }, "", true, now);
function verify(d: Data, now: string, mins: number) {
  const personal = project(d, false, "p0", false, 1, now);
  const own = employeeMonth(personal.people[0], personal, day, now);
  const payroll = payrollPreview(d.people, payrollHours(d, day, now), day, new Map());
  assert.equal(own.time.actual, mins);
  assert.equal(own.pay?.earned, Math.round((mins * 19000) / 60));
  assert.equal(payroll.total.earned, own.pay?.earned);
  assert.equal(payroll.total.actual, mins);
  assert.equal(teamMonth(d, day, now)[0].actual, mins);
  assert.equal(
    duties(personal.live, personal).reduce((t, duty) => t + confirmedMinutes(duty, now), 0),
    mins,
  );
}

test("Credit completed parts exactly at the scheduled end, without DB writes or notices", () => {
  const d = roster(),
    before = structuredClone(d);
  verify(d, at("14:59"), 0);
  verify(d, at("15:00"), 450);
  verify(d, at("22:59"), 450);
  verify(d, at("23:00"), 930);
  verify(d, after, 930);
  assert.deepEqual(d, before);
  assert.equal(attendanceLabel(duties(d.live, d)[0]), "");
  d.live[1].end = "00:00";
  verify(d, at("23:59"), 450);
  verify(d, after, 990);
});
test("Time edits, absence and reset change only the selected half. The shared board stays private", () => {
  const d = roster();
  change(d, "am", { start: "08:00", end: "14:30" });
  verify(d, after, 870);
  change(d, "pm", "absent");
  verify(d, after, 390);
  assert.equal(employeeMonth(d.people[0], d, day, after).planPay, 294500);
  assert.equal(attendanceLabel(duties(d.live, d)[0]), "Невыход");
  assert.doesNotMatch(
    JSON.stringify(project(d, false, "p1", false, 1, after)),
    /absent|actual|Невыход|08:00/,
  );
  change(d, "am", "absent");
  verify(d, after, 0);
  change(d, "pm", null);
  verify(d, after, 480);
  change(d, "am", null);
  verify(d, after, 930);
  assert.deepEqual(d.live, roster().live);
  assert.equal(d.notices.length, 5);
  assert.ok(d.notices.every((n) => n.who === "p0"));
});

test("An unrelated pending draft cannot change credited hours or roll back an exception on publish", () => {
  const d = roster();
  d.drafts[week] = structuredClone(d.live);
  d.drafts[week][1].who = "p1";
  verify(d, after, 930);
  assert.throws(() => change(d, "pm", "absent"));
  change(d, "am", { start: "08:00", end: "15:00" });
  verify(d, after, 900);
  applyChange(d, { type: "publish", week }, "", true, after);
  assert.deepEqual(d.live[0].actual, { start: "08:00", end: "15:00" });
  assert.equal(teamMonth(d, day, after)[0].actual, 420);
  assert.equal(teamMonth(d, day, after)[1].actual, 480);
  assert.throws(() => applyChange(d, { type: "delete", week, id: "am" }, "", true, after));
  change(d, "pm", "absent");
  applyChange(d, { type: "copy", week: "2027-01-04" }, "", true, after);
  assert.ok(d.drafts["2027-01-04"].every((s) => !s.absent && !s.actual));
});

test("Only managers can override finished published shifts. Reject conflicts, invalid times, or early credit", () => {
  const d = roster(),
    before = structuredClone(d);
  const form: Change = { type: "confirm", id: "am", hours: "absent" };
  assert.throws(() => applyChange(d, form, "p0", false, after));
  assert.throws(() => change(d, "am", "absent", at("14:59")));
  assert.throws(() => change(d, "am", { start: "09:00", end: "08:00" }));
  assert.throws(() => change(d, "am", { start: "08:00", end: "15:30" }, at("15:00")));
  assert.throws(() => change(d, "am", { start: "08:00", end: "15:30" }));
  assert.deepEqual(d, before);
  d.published = [];
  assert.throws(() => change(d, "am", "absent"));
  verify(d, after, 0);
});
