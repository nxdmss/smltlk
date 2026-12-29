import { test } from "node:test";
import assert from "node:assert/strict";
import { type Data, days, presetHours, shops } from "../lib/schedule";
import { applyChange } from "../lib/roster";
import { publicationVacancies } from "../lib/publication";
import { testTeam } from "./people";

const week = "2026-12-28";
const december = "2026-12-31";
const january = "2027-01-01";
function staffed(start = week) {
  return days(start).flatMap((day) => shops.flatMap((_, shop) =>
    presetHours(shop).flatMap((hours, period) => ["Э", "К"].map((mark, position) => {
      const who = "p" + (shop * 4 + period * 2 + position);
      return { id: day + who, day, shop, who, mark, note: "", ...hours };
    })),
  ));
}
function data(): Data {
  const live = staffed();
  return {
    people: testTeam(), live, published: [week], notices: [],
    drafts: { [week]: structuredClone(live) },
  };
}

test("A week off is not a gap when all cells are filled, including combined and full duties", () => {
  const d = data();
  const rows = d.drafts[week];
  assert.ok(d.people.some((p) => !rows.some((s) => s.who === p.id)));
  assert.deepEqual(publicationVacancies(d, january, false), []);
  rows[0].end = rows[2].end;
  rows.splice(2, 1);
  rows[3].mark = "Э/К";
  rows.splice(4, 1);
  assert.deepEqual(publicationVacancies(d, december, false), []);
  assert.deepEqual(publicationVacancies(d, december, true), []);
});

test("A draft removal at another shop opens the exact cell and can be published anyway", () => {
  const d = data();
  const missing = d.drafts[week].pop()!;
  const before = structuredClone(d);
  assert.deepEqual(publicationVacancies(d, december, false), [
    { slot: { ...missing, id: "", who: "" }, period: 1 },
  ]);
  assert.deepEqual(d, before);
  applyChange(d, { type: "publish", week }, "", true, "2026-12-20T08:00");
  assert.equal(d.live.length, before.live.length - 1);
  assert.equal(d.drafts[week], undefined);
});

test("An empty draft shows both positions in each period with the actual draft hours", () => {
  const d = data();
  d.drafts[week] = [];
  const hours = [{ start: "08:00", end: "14:00" }, { start: "14:00", end: "22:00" }];
  d.draftPatterns = { [week]: { 0: hours } };
  const gaps = publicationVacancies(d, december, false);
  assert.equal(gaps.length, 7 * 4 * 4);
  assert.deepEqual(gaps.slice(0, 4).map(({ slot }) => [slot.mark, slot.start, slot.end]), [
    ["Э", "08:00", "14:00"], ["К", "08:00", "14:00"],
    ["Э", "14:00", "22:00"], ["К", "14:00", "22:00"],
  ]);
});

test("Monthly checks cover only edited weeks and respect both month boundaries", () => {
  const d = data();
  const earlier = "2026-12-14";
  d.drafts[earlier] = staffed(earlier).slice(1);
  d.drafts[week] = d.drafts[week].filter((s) => ![december + "p1", january + "p0"].includes(s.id));
  const dates = (focus: string) => publicationVacancies(d, focus, true).map(({slot}) => slot.day);
  assert.deepEqual(dates(december), [earlier, december]);
  assert.deepEqual(dates(january), [january]);
  applyChange(d, { type: "publishMonth", month: "2026-12-01" }, "", true, "2026-12-01T10:00");
  assert.deepEqual(dates(december), []);
  assert.deepEqual(dates(january), [january]);
});
