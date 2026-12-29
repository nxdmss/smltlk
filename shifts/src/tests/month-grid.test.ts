import { test } from "node:test";
import assert from "node:assert/strict";
import { datesInMonth, monthGrid, editedDates } from "../lib/month-grid";
import { project, applyChange } from "../lib/roster";
import { type Data, type Shift, monday, presetHours } from "../lib/schedule";
import { testTeam } from "./people";

const now = "2026-12-01T10:00",
  dec = "2026-12-31",
  jan = "2027-01-01",
  week = monday(dec);
function shift(id: string, day: string, who: string, period = 0, mark = "К"): Shift {
  return { id, day, who, shop: 0, mark, note: "", ...presetHours(0)[period] };
}
function data(): Data {
  return {
    people: testTeam(),
    published: [week],
    drafts: {},
    notices: [],
    live: [
      shift("a", dec, "p0"),
      shift("b", dec, "p0", 1),
      shift("c", dec, "p1", 0, "Э"),
      shift("d", dec, "p2", 1, "Э"),
      shift("e", jan, "p3"),
    ],
  };
}
const view = (d: Data, admin = true) => project(d, admin, admin ? "" : "p0", admin, 3, now);
test("The table never includes dates from the adjacent month, including leap years", () => {
  for (const [month, length] of [
    ["2026-12", 31],
    ["2027-01", 31],
    ["2027-02", 28],
    ["2028-02", 29],
    ["2027-04", 30],
  ] as const) {
    const dates = datesInMonth(month + "-13");
    assert.equal(dates.length, length);
    assert.ok(dates.every((day) => day.startsWith(month)));
    assert.equal(dates[0], month + "-01");
    assert.equal(dates.at(-1), month + "-" + length);
  }
});
test("Four rows per shop, long shifts once, no unpublished data, same details and day-specific vacancies", () => {
  const d = data();
  const a = monthGrid(view(d), dec);
  assert.equal(a.groups.length, 4);
  const rows = a.groups[0].columns[30];
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((x) => x?.entry?.duty?.id),
    ["c", "a", undefined, "d"],
  );
  assert.equal(rows[1]?.span, 2);
  assert.deepEqual(
    rows[1]?.entry?.duty?.parts?.map((x) => x.id),
    ["a", "b"],
  );
  assert.deepEqual(
    a.groups[1].columns[1].map((x) => x?.entry?.duty?.mark),
    ["Э", "К", "Э", "К"],
  );
  assert.ok(a.groups[1].columns[1].every((x) => x?.entry?.duty?.day === "2026-12-02"));
  const shared = monthGrid(view(d, false), dec, 0).groups;
  assert.equal(shared.length, 1);
  assert.equal(shared[0].columns[0][0]?.span, 4);
  assert.equal(shared[0].columns[30][1]?.entry?.mine, true);
  assert.ok(shared[0].columns.flat().every((x) => !x?.entry?.duty && !x?.entry?.vacant));
});
test("Publishing December leaves January drafts untouched even during a shared week", () => {
  const d = data();
  d.drafts[week] = [...d.live.filter((x) => x.id !== "d"), shift("f", jan, "p4", 1)];
  assert.deepEqual([...editedDates(d, dec)], [dec]);
  assert.deepEqual([...editedDates(d, jan)], [jan]);
  applyChange(d, { type: "publishMonth", month: "2026-12-01" }, "", true, now);
  assert.deepEqual(d.live.map((x) => x.id).sort(), ["a", "b", "c", "e"]);
  assert.equal(editedDates(d, dec).size, 0);
  assert.equal(editedDates(d, jan).size, 1);
  assert.equal(d.notices.length, 1);
  assert.equal(d.drafts[week].at(-1)?.id, "f");
  assert.throws(() => applyChange(d, { type: "publishMonth", month: jan }, "p0", false, now));
  applyChange(d, { type: "publishMonth", month: jan }, "", true, now);
  assert.equal(d.live.length, 5);
  assert.deepEqual(d.drafts, {});
});
test("A week-wide adjustment spanning two months is never published silently", () => {
  const d = data();
  d.drafts[week] = d.live.slice(1);
  d.draftPatterns = {
    [week]: {
      0: [
        { start: "08:00", end: "15:00" },
        { start: "15:00", end: "23:00" },
      ],
    },
  };
  const before = structuredClone(d);
  assert.throws(() => applyChange(d, { type: "publishMonth", month: "2026-12-01" }, "", true, now), /неделю/);
  assert.deepEqual(d, before);
});
