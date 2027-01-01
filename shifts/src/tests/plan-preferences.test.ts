import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, Invalid, project } from "../lib/roster";
import { monday, presetHours, type Change, type Data, type PlanPreference, type PlanSlot } from "../lib/schedule";
import { testTeam } from "./people";

const now = "2026-12-30T12:00", month = "2027-01-01", day = "2027-01-09";
function roster(): Data {
  const people = testTeam().slice(0, 3);
  people[0].rates = { [month]: 15000 };
  people[0].sheetColor = "#002244";
  return { people, live: [], published: [], drafts: {}, notices: [] };
}
function save(d: Data, preference: PlanPreference) {
  applyChange(d, { type: "person", person: { ...d.people[0], planPreference: preference } }, "", true, now);
}
function plan(...slots: PlanSlot[]): Extract<Change, { type: "planDraft" }> {
  return { type: "planDraft", month, people: ["p0", "p1"], slots };
}
function reject(d: Data, c: Change, admin = true) {
  const before = structuredClone(d);
  assert.throws(() => applyChange(d, c, admin ? "" : "p0", admin, now), Invalid);
  assert.deepEqual(d, before);
}

test("Preferences belong to a profile and are invisible to employees and purchasing", () => {
  const d = roster();
  const preference = { shop: 0, priority: "only", onRequest: true } as const;
  reject(d, { type: "person", person: { ...d.people[0], planPreference: preference } }, false);
  reject(d, { type: "person" } as Change, false);
  reject(d, { type: "person" } as Change);
  const expected = structuredClone(d);
  expected.people[0].planPreference = preference;
  save(d, preference);
  assert.deepEqual(d, expected);
  const admin = project(d, true, "", true, 1, now);
  assert.deepEqual(admin.people[0].planPreference, preference);
  for (const id of ["p0", "p1", "buyer"]) {
    const view = project(d, false, id, false, 1, now);
    assert.ok(!JSON.stringify(view).includes("planPreference"));
  }
});

test("Editing just the location preserves legacy names, statuses, archive and existing rates", () => {
  const d = roster();
  d.people[0].name = "Бариста01 стажёр";
  d.people[0].job = "Стажёр";
  d.people[1].name = "Бариста01";
  d.people[2].archived = true;
  const before = structuredClone(d);
  const admin = project(d, true, "", true, 1, now);
  const preference = { shop: 3, priority: "only" } as const;
  const person = admin.people[0];
  assert.equal(person.name, "Бариста01");
  applyChange(d, { type: "person", person: { ...person, planPreference: preference } }, "", true, now);
  assert.deepEqual(d.people[0], { ...before.people[0], planPreference: preference });
  assert.equal(project(d, true, "", true, 2, now).people[0].priorName, "Бариста01 стажёр");
  reject(d, { type: "person", person: { ...admin.people[2], planPreference: preference } });
  applyChange(d, { type: "person", person: { ...person, planPreference: {} } }, "", true, now);
  assert.deepEqual(d, before);
});

test("An omitted preference survives a legacy edit, an explicit empty one clears it", () => {
  const d = roster();
  const old = { ...d.people[0], name: "Профиль01" };
  const preference = { shop: 1, priority: "primary" } as const;
  save(d, preference);
  applyChange(d, { type: "person", person: old }, "", true, now);
  assert.deepEqual(d.people[0], { ...old, planPreference: preference });
  save(d, {});
  assert.deepEqual(d.people[0], old);

  applyChange(d, { type: "person", person: { ...old, id: "", name: "Профиль04", planPreference: { onRequest: true } } }, "", true, now);
  assert.deepEqual(d.people.at(-1)?.planPreference, { onRequest: true });
});

test("A malformed preference or a conflicting rate never partially updates the profile", () => {
  const d = roster();
  save(d, { onRequest: true });
  for (const value of [
    null, [], "only", { shop: 0 }, { priority: "prefer" }, { priority: "only", shop: 4 },
    { priority: "primary", shop: -1 }, { shop: 0.1, priority: "only" }, { shop: "0", priority: "prefer" },
    { shop: 1, priority: "unknown" }, { onRequest: false }, { onRequest: 1 }, { privateNote: "x" },
  ]) {
    reject(d, {
      type: "person",
      person: { ...d.people[0], name: "Профиль", skill: "cashier", planPreference: value as PlanPreference },
      rate: { month, amount: 19000 },
    });
  }
  reject(d, {
    type: "person", person: { ...d.people[0], planPreference: { shop: 1, priority: "only" } },
    rate: { month, entries: [{ id: "p0", previous: 1000, amount: 21000 }] },
  });
});

test("Only a strict shop blocks an automatic assignment, including the last row of a batch", () => {
  const d = roster();
  save(d, { shop: 0, priority: "only" });
  reject(d, plan([1, 0, 0, "Э", 1], [9, 1, 0, "Э", 0]));
  applyChange(d, plan([9, 0, 0, "Э", 0]), "", true, now);
  const original = structuredClone(d.drafts);
  for (const priority of ["prefer", "primary"] as const) {
    save(d, { shop: 1, priority });
    assert.deepEqual(d.drafts, original);
    const copy = structuredClone(d);
    applyChange(copy, plan([16, 3, 0, "Э", 0]), "", true, now);
    assert.equal(copy.drafts["2027-01-11"][0].shop, 3);
  }
});

test("On-request employees require an explicit matching employee, date, period and optional shop", () => {
  const d = roster();
  save(d, { shop: 1, priority: "only", onRequest: true });
  const c = plan([1, 0, 0, "К", 1], [9, 1, 1, "Э", 0]);
  for (const requestText of [
    undefined, "", "Бариста02 вторая 9", "Бариста01 вых 9", "Бариста01 вторая 8",
    "Бариста01 полная 9", "Бариста01 первая 9", "Бариста01 вторая 9 ST-3",
    "Бариста01 вторая 9; Бариста01 вых 9", "Бариста01 вторая 9; ошибка",
  ]) reject(d, { ...c, requestText });
  reject(d, { ...plan([9, 2, 1, "Э", 0]), requestText: "Бариста01 вторая 9 ST-3" });
  for (const [part, text] of [[0, "первая 9"], [1, "вторая 9 ST-2"], [2, "полная 9 ST-2"]] as const) {
    const copy = structuredClone(d);
    const requestText = "Бариста01 " + text;
    applyChange(copy, { ...plan([9, 1, part, "Э", 0]), requestText }, "", true, now);
    assert.equal(copy.drafts[monday(day)].length, 1);
    assert.ok(!JSON.stringify(copy).includes(requestText));
    assert.ok(!JSON.stringify(copy).includes("requestText"));
  }
});

test("Numbered admin labels and old full names resolve to the same person on the server", () => {
  const d = roster();
  d.people[0].name = "Профиль Первый";
  d.people[1].name = "Профиль Второй";
  d.people[1].planPreference = { onRequest: true };
  const c = plan([9, 1, 0, "Э", 1]);
  for (const name of ["Профиль", "Профиль №1"]) reject(d, { ...c, requestText: name + " первая 9" });
  for (const name of ["Профиль №2", "Профиль Второй"]) {
    const copy = structuredClone(d);
    applyChange(copy, { ...c, requestText: name + " первая 9" }, "", true, now);
    assert.equal(copy.drafts[monday(day)][0].who, "p1");
  }
});

test("Changing planner settings preserves published shifts and does not restrict manual edits", () => {
  const d = roster();
  const item = { id: "old", who: "p0", day, shop: 3, mark: "К", note: "Вручную", ...presetHours(3)[0] };
  d.live = [item];
  d.published = [monday(day)];
  save(d, { shop: 0, priority: "only", onRequest: true });
  assert.deepEqual(d.live, [item]);
  applyChange(d, {
    type: "save", item: { ...item, shop: 2, note: "Правка" }, week: monday(day), dates: [day],
  }, "", true, now);
  assert.equal(d.drafts[monday(day)][0].shop, 2);
  assert.equal(d.live[0].shop, 3);
  assert.deepEqual(d.notices, []);
});

test("The planner can change just one eligible person's saved priority by ID, preserving days and exchanges", () => {
  const d = roster();
  const week = monday(day);
  d.people[0].name = d.people[1].name;
  d.people[0].badge = "senior";
  d.people[1].skill = "cashier";
  d.people[0].planPreference = { shop: 0, priority: "prefer", onRequest: true };
  d.people[1].planPreference = { shop: 3, priority: "primary" };
  d.live = [{ id: "s1", day, who: "p0", shop: 2, mark: "Э", note: "Вручную", ...presetHours(2)[0] }];
  d.published = [week];
  d.drafts[week] = [{ ...d.live[0], note: "Черновик" }];
  d.swaps = [{ id: "s", from: "p0", to: "p1", give: "s1", take: null, signature: "", seen: false }];
  const expected = structuredClone(d);
  for (const [index, shop, priority] of [[0, 0, "only"], [1, 3, "prefer"], [0, 0, "primary"]] as const) {
    const who = d.people[index].id;
    const c: Change = { type: "planPriority", who, shop, priority };
    assert.equal(applyChange(d, c, "", true, now), undefined);
    expected.people[index].planPreference!.priority = priority;
    assert.deepEqual(d, expected);
  }
});

test("The priority action rejects non-admin, ineligible employees, mismatched shops and malformed priorities", () => {
  const d = roster();
  const c: Change = { type: "planPriority", who: "p0", shop: 0, priority: "only" };
  reject(d, c);
  d.people[0].planPreference = { onRequest: true };
  reject(d, c);
  d.people[0].planPreference = { shop: 0, priority: "primary" };
  reject(d, c, false);
  reject(d, { ...c, who: "missing" });
  reject(d, { ...c, shop: 1 });
  for (const patch of [{ shop: "0" }, { shop: undefined }, { priority: "" }, { priority: "other" },
    { priority: null }, { priority: undefined }]) {
    reject(d, { ...c, ...patch } as Change);
  }
  d.people[0].archived = true;
  reject(d, c);
  delete d.people[0].archived;
  d.people[0].badge = "management";
  reject(d, c);
  delete d.people[0].badge;
  delete d.people[0].skill;
  reject(d, c);
});
