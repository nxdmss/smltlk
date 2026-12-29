import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, days, presetHours } from "../lib/schedule";
import { roleChange } from "../lib/full-shifts";
import { weekGrid } from "../lib/week-grid";
import { testTeam } from "./people";

const week = "2026-12-28";
const data: Data = { people: testTeam(), live: [], published: [], drafts: {}, notices: [] };

test("A week across New Year has one row per day and four independently editable locations", () => {
  const hours = [{ start: "08:00", end: "16:00" }, { start: "16:00", end: "22:00" }];
  const view = { ...data, draftPatterns: { [week]: { 3: hours } } };
  const { locations, dates } = weekGrid(view, week, [], -1);
  assert.deepEqual(locations, [0, 1, 2, 3]);
  assert.deepEqual(dates.map((row) => row.day), days(week));
  assert.equal(dates[6].day, "2027-01-03");
  for (const { day, cells } of dates) {
    assert.deepEqual(cells.map((cell) => cell.shop), locations);
    for (const { shop, periods } of cells) {
      const pair = shop === 3 ? hours : presetHours(shop);
      assert.deepEqual(periods.map((p) => p.empty), pair.map((period) =>
        ["Э", "К"].map((mark) => ({ id: "", day, shop, ...period, who: "", mark, note: "" })),
      ));
    }
  }
});

test("Full shifts stay in their own column and mobile shows the same slots as desktop", () => {
  function shift(id: string, who: string, shop: number, period: number, mark: string) {
    return { id, who, shop, day: week, ...presetHours(shop)[period], mark, note: "" };
  }
  const rows = [
    shift("a", "p0", 0, 0, "К"), shift("b", "p0", 0, 1, "Э"),
    shift("c", "p1", 1, 0, "Э"), shift("d", "p1", 1, 1, "Э"),
    shift("e", "p2", 2, 0, "К"), shift("f", "p2", 3, 1, "К"),
  ];
  const { dates } = weekGrid(data, week, rows, -1);
  const [a, b, c, d] = dates[0].cells;
  assert.deepEqual(a.full[0].parts?.map((s) => s.id), ["a", "b"]);
  assert.equal(roleChange(a.full[0])?.mark, "Э");
  assert.deepEqual(a.periods.flatMap((p) => p.items), []);
  assert.deepEqual(a.periods.flatMap((p) => p.empty.map((s) => s.mark)), ["Э", "К"]);
  assert.deepEqual(b.full[0].parts?.map((s) => s.id), ["c", "d"]);
  assert.deepEqual([c.full, d.full], [[], []]);
  assert.equal(c.periods[0].items[0].id, "e");
  assert.equal(d.periods[1].items[0].id, "f");
  for (const { shop } of dates[0].cells) {
    const single = weekGrid(data, week, rows, shop);
    assert.deepEqual(single.dates, dates.map(({ day, cells }) => ({ day, cells: [cells[shop]] })));
  }
});
