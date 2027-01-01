import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, Invalid, project } from "../lib/roster";
import { canStaff, staffLabels, staffStatus } from "../lib/skills";
import { monday, presetHours, type Change, type Data, type Person } from "../lib/schedule";
import { testTeam } from "./people";

const now = "2026-12-30T06:00", month = "2027-01-01", week = monday(month);
function roster(): Data {
  const people = testTeam().slice(0, 5);
  people[0].rates = { [month]: 15000 };
  people[0].planPreference = { onRequest: true };
  return { people, live: [], published: [], drafts: {}, notices: [] };
}
function edit(d: Data, patch: Partial<Person>, owner = true) {
  // A legacy edit does not send any badge unless the patch explicitly includes it.
  const person = { ...d.people[0] };
  delete person.badge;
  applyChange(d, { type: "person", person: { ...person, ...patch } }, owner ? "" : "p0", owner, now);
}

test("Badge labels number only indistinguishable people and grant no station access", () => {
  const d = roster();
  for (const p of d.people) p.name = "Профиль";
  d.people[0].badge = d.people[1].badge = "senior";
  d.people[2].badge = d.people[3].badge = "management";
  d.people[2].skill = "cashier";
  delete d.people[3].skill;
  const labels = staffLabels(d.people);
  assert.deepEqual([...labels.values()].map(l => l.status), [
    "Старший бариста · 1", "Старший бариста · 2", "УК · 1", "УК · 2", "Бариста",
  ]);
  assert.equal(staffStatus({}), "Без статуса");
  assert.equal(staffStatus({ skill: "cashier" }), "Кассир");
  assert.equal(canStaff(d.people[0], "Э/К"), true);
  assert.equal(canStaff(d.people[2], "К"), true);
  assert.equal(canStaff(d.people[2], "Э"), false);
  assert.equal(canStaff(d.people[3], "К"), false);
});

test("An admin can assign, preserve, demote or clear a badge without losing legacy profile data", () => {
  const d = roster();
  d.people[0].name += " стажёр";
  const before = structuredClone(d);
  assert.throws(() => edit(d, { badge: "management" }, false), Invalid);
  assert.deepEqual(d, before);
  edit(d, { badge: "senior" });
  edit(d, {});
  assert.deepEqual(d.people[0], { ...before.people[0], badge: "senior" });
  assert.equal(project(d, true, "", true, 1, now).people[0].job, "Старший бариста");
  edit(d, { badge: "" });
  assert.deepEqual(d, before);
  edit(d, { badge: "senior" });
  edit(d, { skill: "cashier" });
  assert.ok(!Object.hasOwn(d.people[0], "badge"));
  assert.equal(staffStatus(d.people[0]), "Кассир");
  edit(d, { badge: "management" });
  edit(d, { skill: "barista" });
  assert.equal(d.people[0].badge, "management");
  assert.deepEqual(d.people[0].planPreference, before.people[0].planPreference);
  assert.deepEqual(d.people[0].rates, before.people[0].rates);
});

test("Management is allowed without a role, but senior requires barista access", () => {
  const d = roster();
  delete d.people[0].skill;
  edit(d, { badge: "management" });
  assert.equal(staffStatus(d.people[0]), "УК");
  assert.equal(d.people[0].skill, undefined);
  const self = project(d, false, "p0", false, 1, now);
  assert.equal(self.admin, false);
  assert.equal(self.people[0].job, "УК");
  assert.throws(() => project(d, false, "p0", true, 1, now), Invalid);
  const before = structuredClone(d);
  for (const patch of [
    { badge: "senior" }, { badge: "senior", skill: "cashier" }, { badge: "manager" },
    { badge: null }, { badge: false }, { badge: [] },
  ]) {
    assert.throws(() => edit(d, patch as Partial<Person>), Invalid);
    assert.deepEqual(d, before);
  }
  edit(d, { skill: "barista", badge: "senior" });
  assert.equal(staffStatus(d.people[0]), "Старший бариста");
});

test("Management is always excluded from automatic plans, even by request, but manual duties remain", () => {
  const d = roster();
  const old = { id: "old", day: month, who: "p0", shop: 2, mark: "Э", note: "", ...presetHours(2)[0] };
  d.live.push(old);
  d.published.push(week);
  edit(d, { badge: "management" });
  assert.deepEqual(d.live, [old]);
  assert.equal(project(d, false, "p1", false, 1, now).board[0].status, "УК");
  const change: Change = {
    type: "planDraft", month, people: ["p0", "p1"], requestText: "Бариста01 вторая 9 ST-2",
    slots: [[5, 0, 0, "Э", 1], [9, 1, 1, "Э", 0]],
  };
  const before = structuredClone(d);
  assert.throws(() => applyChange(d, change, "", true, now), /УК/);
  assert.deepEqual(d, before);
  applyChange(d, { type: "save", week, item: { ...old, id: "" }, dates: ["2027-01-02"] }, "", true, now);
  assert.equal(d.drafts[week].length, 2);
  assert.deepEqual(d.live, [old]);
  edit(d, { badge: "senior" });
  applyChange(d, change, "", true, now);
  assert.ok(d.drafts["2027-01-04"].some(s => s.who === "p0" && s.day === "2027-01-09"));
  assert.deepEqual(d.notices, []);
});
