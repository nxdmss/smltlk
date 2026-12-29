import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, project } from "../lib/roster";
import { monthGrid } from "../lib/month-grid";
import { autoSheetColor, fromHex, sheetStyle, toHex, validSheetColor } from "../lib/sheet-color";
import { type Data, presetHours } from "../lib/schedule";
import { testTeam } from "./people";

test("Automatic shades are distinct across the roster and round-trip through the picker", () => {
  const shades = Array.from({ length: 100 }, (_, i) => autoSheetColor(i));
  assert.equal(new Set(shades).size, 100);
  for (const hex of [...shades, "#FFFFFF", "#000000", "#777777", "#FA4713", "#00F0FF"]) {
    assert.ok(validSheetColor(hex));
    assert.equal(toHex(fromHex(hex)), hex);
    assert.equal(sheetStyle(hex).backgroundColor, hex);
  }
  assert.equal(sheetStyle("#FFFFFF").color, "#000000");
  assert.equal(sheetStyle("#301E68").color, "#FFFFFF");
});

test("Namesakes have independent colors on shared, full and draft shifts without exposing IDs", () => {
  const day = "2026-12-28", now = day + "T10:00";
  const people = testTeam().slice(0, 3);
  people[0].name = people[1].name = "Ислам";
  const live = [
    { id: "a", day, shop: 0, who: "p0", mark: "К", note: "", ...presetHours(0)[0] },
    { id: "b", day, shop: 0, who: "p0", mark: "К", note: "", ...presetHours(0)[1] },
    { id: "c", day, shop: 1, who: "p1", mark: "Э", note: "", ...presetHours(1)[0] },
  ];
  const drafts = { [day]: [...live, { ...live[2], id: "d", day: "2026-12-29", who: "p0" }] };
  const data: Data = { people, live, published: [day], drafts, notices: [] };
  const original = structuredClone(data);
  const staff = () => project(data, false, "p0", false, 1, now);
  const edit = (sheetColor?: string, name = "Ислам") =>
    applyChange(data, { type: "person", person: { ...people[0], name, sheetColor } }, "", true, now);
  const other = staff().board.find((item) => !item.mine)?.sheetColor;
  assert.notEqual(staff().board.find((item) => item.mine)?.sheetColor, other);
  for (const bad of ["#DDD", "blue", "#FFBBCC00", "#aaaaaa;", "url(example)"]) {
    assert.throws(() => edit(bad), /цвет/);
  }
  assert.throws(() => applyChange(data, {
    type: "person", person: { ...people[0], sheetColor: "#BABABA" },
  }, "p0", false, now), /администратор/);
  assert.deepEqual(data, original);
  edit("#3b2266");
  const admin = monthGrid(project(data, true, "", true, 1, now), day);
  assert.equal(admin.groups[0].sections[27].full[0].sheetColor, "#3B2266");
  assert.equal(admin.groups[1].sections[28].am[0].sheetColor, "#3B2266");
  assert.ok(admin.groups[2].sections[27].am.every((e) => e.vacant && !e.sheetColor));
  assert.equal(monthGrid(staff(), day, 0).groups[0].sections[27].full[0].sheetColor, "#3B2266");
  assert.equal(staff().board.find((item) => !item.mine)?.sheetColor, other);
  assert.equal(staff().board.length, 2);
  assert.doesNotMatch(JSON.stringify(staff().board), /"who"|"id"|"code"|"rates"/);
  edit(undefined, "Адам");
  assert.equal(staff().board.find((item) => item.mine)?.sheetColor, "#3B2266");
  edit("");
  assert.equal(staff().board.find((item) => item.mine)?.sheetColor, autoSheetColor(0));
  assert.deepEqual(data.live, original.live);
  assert.deepEqual(data.drafts, original.drafts);
});
