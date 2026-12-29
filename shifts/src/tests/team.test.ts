import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, type Shift, monday, presetHours } from "../lib/schedule";
import { teamMonth, visibleTeam } from "../lib/team";
import { testTeam } from "./people";

const day = "2026-12-31",
  week = monday(day),
  now = day + "T17:00";
const morning: Shift = {
  id: "a",
  day,
  shop: 0,
  who: "p0",
  mark: "К",
  note: "",
  ...presetHours(0)[0],
  actual: { start: "07:35", end: "15:00" },
};
function roster(): Data {
  const people = testTeam().slice(0, 5);
  people[0].name = "Умар";
  people[1].name = "Ислам стажёр";
  people[2].name = "Ислам";
  people[3].name = "Адам";
  people[4].archived = true;
  return {
    people,
    drafts: {},
    published: [week],
    notices: [],
    live: [
      morning,
      { ...morning, id: "b", mark: "Э", ...presetHours(0)[1], actual: undefined },
      { ...morning, id: "c", who: "p1", day: "2027-01-01", actual: undefined },
      { ...morning, id: "d", who: "p1", shop: 1, actual: { start: "08:00", end: "16:00" } },
      { ...morning, id: "e", who: "p2", shop: 2, actual: undefined },
    ],
  };
}
test("The team overview counts a full day once, keeps exact confirmed minutes and respects month boundaries", () => {
  const d = roster();
  const dec = teamMonth(d, day, now);
  assert.deepEqual(
    dec.map((r) => [r.person.id, r.count, r.plan, r.actual]),
    [
      ["p0", 1, 930, 445],
      ["p1", 1, 450, 480],
      ["p2", 1, 450, 450],
      ["p3", 0, 0, 0],
    ],
  );
  assert.equal(dec[0].list[0].full, true);
  assert.equal(teamMonth(d, "2027-01-15", now)[1].list[0].id, "c");
  d.drafts[week] = d.live.filter((s) => s.id !== "b");
  assert.equal(teamMonth(d, day, now)[0].plan, 450);
  assert.equal(d.live.length, 5);
});
test("Team search retains job and trainee matches, with numeric sorts and alphabetic ties", () => {
  const rows = teamMonth(roster(), day, now);
  const names = (term: string, key: "name" | "count" | "plan" | "actual", descending = false) =>
    visibleTeam(rows, term, { key, descending }).map((r) => r.person.name);
  assert.deepEqual(names(" ИсЛаМ ", "name"), ["Ислам", "Ислам стажёр"]);
  assert.deepEqual(names("стажер", "name"), ["Ислам стажёр"]);
  assert.deepEqual(names("бариста", "plan", true), ["Умар", "Ислам", "Ислам стажёр", "Адам"]);
  assert.deepEqual(names("", "count"), ["Адам", "Ислам", "Ислам стажёр", "Умар"]);
  assert.deepEqual(names("", "actual", true), ["Ислам стажёр", "Ислам", "Умар", "Адам"]);
  assert.deepEqual(names("декабрь", "name"), []);
  assert.equal(rows[0].person.name, "Умар");
});
