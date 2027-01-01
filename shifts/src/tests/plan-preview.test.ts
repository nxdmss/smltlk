import { test } from "node:test";
import assert from "node:assert/strict";
import { monthOptions, planDifferences, previewPlan } from "../lib/plan-preview";
import { parseRules } from "../lib/plan-rules";
import { savedRules } from "../lib/plan-settings";
import { applyChange, Invalid, project } from "../lib/roster";
import { monday, presetHours, type Data } from "../lib/schedule";
import { testTeam } from "./people";

const month = "2027-01-01", now = month + "T06:00", from = "2027-01-04", ninth = "2027-01-09";
function roster(): Data {
  const people = testTeam();
  for (const [i, p] of people.entries()) {
    if (i >= 21) p.skill = "cashier";
    p.planPreference = { shop: i % 4, priority: i < 2 ? "only" : "primary" };
  }
  return { people, live: [], published: [], notices: [], drafts: {} };
}
const initial = (data: Data) => ({ ...monthOptions(data, month, month), from });

test("A new day off repairs a saved January, keeps the protected dates and avoids a full reshuffle", () => {
  const data = roster();
  const fixed = { id: "fixed", day: "2027-01-02", who: "p2", shop: 3, mark: "К", ...presetHours(3)[0], note: "" };
  data.live.push(fixed);
  data.published.push(monday(fixed.day));
  const first = previewPlan(data, now, { ...initial(data), allowFull: true });
  assert.equal(first.assignments.length, 448);
  applyChange(data, first.change, "", true, now);
  const options = monthOptions(data, month, month);
  assert.equal(options.mode, "auto");
  assert.equal(options.from, from);
  assert.deepEqual(planDifferences(data, previewPlan(data, now, options)), []);
  const who = first.assignments.find(s => s.day === ninth)!.who;
  const name = data.people.find(p => p.id === who)!.name;
  const before = structuredClone(data);
  const plan = previewPlan(data, now, { ...options, text: name + " отдых 9" });
  assert.deepEqual(data, before);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.vacancies, []);
  assert.ok(!plan.assignments.some(s => s.who === who && s.day === ninth));
  const changes = planDifferences(data, plan);
  assert.ok(changes.some(c => c.day === ninth && c.before === who && c.after));
  assert.ok(changes.length < 20, "a single request should not reshuffle the whole month in this team");
  applyChange(data, plan.change, "", true, now);
  assert.deepEqual(data.live, [fixed]);
  assert.deepEqual(data.notices, []);
  const old = Object.values(before.drafts).flat();
  assert.ok(Object.values(data.drafts).flat().filter(s => old.some(o => o.id === s.id)).length > 425);
  assert.equal(monthOptions(data, month, month).text, name + " вых 9");
});

test("A tight rotation can trade days off without redrawing hundreds of appointments", () => {
  const data = roster();
  const places = [1, 1, 3, 2, 1, 2, 2, 3, 0, 1, 3, 0, 3, 0, 3, 3, 0, 1, 1, 2, 1, 3];
  const flexible = new Set([4, 5, 6, 8, 9, 12, 15, 19, 21]);
  data.people = data.people.slice(0, places.length);
  for (const [i, p] of data.people.entries()) {
    p.planPreference = { shop: places[i], priority: i < 3 ? "only" : flexible.has(i) ? "prefer" : "primary" };
    if (i >= 19) p.skill = "cashier";
  }
  const first = previewPlan(data, now, initial(data));
  assert.ok(first.assignments.some(s => s.day === ninth && s.who === "p8"));
  applyChange(data, first.change, "", true, now);
  const plan = previewPlan(data, now, { ...monthOptions(data, month, month), text: "Бариста09 вых 9" });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.assignments.length, 448);
  assert.ok(!plan.assignments.some(s => s.day === ninth && s.who === "p8"));
  assert.ok(planDifferences(data, plan).length < 50);
  applyChange(data, plan.change, "", true, now);
});

test("Changing a saved preference applies on the next preview, even to a previous away shift", () => {
  const data = roster();
  data.people[2].badge = "senior";
  const original = previewPlan(data, now, { ...initial(data), text: "Бариста03 первая 9 ST-4" });
  applyChange(data, original.change, "", true, now);
  const draft = structuredClone(data.drafts);
  applyChange(data, { type: "planPriority", who: "p2", shop: 2, priority: "only" }, "", true, now);
  const options = monthOptions(data, month, month);
  assert.match(previewPlan(data, now, options).errors[0], /только ST-3/);
  const plan = previewPlan(data, now, { ...options, text: "Бариста03 первая 9" });
  assert.deepEqual(data.drafts, draft);
  assert.deepEqual(plan.errors, []);
  assert.ok(plan.assignments.some(s => s.who === "p2" && s.day === ninth && s.shop === 2));
  assert.ok(!plan.assignments.some(s => s.who === "p2" && s.shop !== 2));
  applyChange(data, plan.change, "", true, now);
});

test("Manual and older appointments require explicit inclusion", () => {
  const data = roster();
  data.drafts[from] = [{ id: "manual", day: ninth, who: "p0", mark: "Э", shop: 0, ...presetHours(0)[0], note: "" }];
  const options = { ...initial(data), text: "Бариста01 вых 9" };
  const before = structuredClone(data);
  for (const mode of ["fill", "auto"] as const) {
    const plan = previewPlan(data, now, { ...options, mode });
    assert.ok(plan.errors.length);
    assert.deepEqual(plan.removed, []);
  }
  const all = previewPlan(data, now, { ...options, mode: "all" });
  assert.deepEqual(all.errors, []);
  assert.deepEqual(all.change.reset, { from, scope: "all", count: 1 });
  assert.deepEqual(data, before);
  applyChange(data, all.change, "", true, now);
  assert.ok(!data.drafts[from].some(s => s.day === ninth && s.who === "p0"));
});

test("Saved wishes use employee IDs, follow renames and do not leak to employees or another month", () => {
  const data = roster();
  data.people[2].name = data.people[3].name = "Алекс";
  const options = { ...initial(data), allowFull: true, excluded: ["p7"],
    text: "Алекс №2 вых 9, 12–14\nБариста01 первая 10 ST-1" };
  const plan = previewPlan(data, now, options);
  assert.deepEqual(plan.errors, []);
  applyChange(data, plan.change, "", true, now);
  assert.ok(!JSON.stringify(data).includes("Алекс №2 вых"));
  data.people[3].name = "Анна";
  const view = project(data, true, "", true, 1, now);
  const restored = monthOptions(view, month, month);
  assert.match(restored.text, /Анна вых 9, 12–14/);
  assert.deepEqual(parseRules(restored.text, view.people, month).rules, plan.rules);
  assert.deepEqual(restored.excluded, ["p7"]);
  assert.equal(restored.allowFull, true);
  assert.equal(savedRules(view, month, "2027-01-13"), "Анна вых 13–14");
  assert.equal(monthOptions(view, "2027-02-01", month).text, "");
  for (const id of ["buyer", "p3"]) assert.equal(project(data, false, id, false, 1, now).planSettings, undefined);
});

test("Invalid planner settings never remove old rows or overwrite saved wishes", () => {
  const data = roster();
  const options = { ...initial(data), text: "Бариста02 вых 9" };
  applyChange(data, previewPlan(data, now, options).change, "", true, now);
  const plan = previewPlan(data, now, { ...options, mode: "auto" });
  const saved = structuredClone(data);
  const assigned = plan.assignments[0];
  const requestText = data.people.find(p => p.id === assigned.who)!.name + " вых " + assigned.day.slice(-2);
  assert.throws(() => applyChange(data, { ...plan.change, requestText }, "", true, now), Invalid);
  assert.deepEqual(data, saved);
  for (const patch of [{ from: month }, { allowFull: 1 }, { excluded: ["p1", "p1"] }, { excluded: ["missing"] }]) {
    const settings = { ...plan.change.settings!, ...patch } as typeof plan.change.settings;
    assert.throws(() => applyChange(data, { ...plan.change, settings }, "", true, now), Invalid);
    assert.deepEqual(data, saved);
  }
});
