import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, project } from "../lib/roster";
import { type Change, type Data, type Shift, type Skill } from "../lib/schedule";
import { canStaff, caption } from "../lib/skills";
import { swapOptions, transferCandidates, transferOptions } from "../lib/swaps";
import { namesForSlot, replacements } from "../lib/weekly";
import { monthGrid } from "../lib/month-grid";
import { testTeam } from "./people";

const now = "2026-12-29T05:30";
const week = "2026-12-28";
const a: Shift = {
  id: "a", who: "p0", mark: "К", start: "07:30", end: "15:00",
  day: "2026-12-30", shop: 0, note: "",
};
const b = { ...a, id: "b", who: "p1", day: "2026-12-31" };
const accounts = new Set(["p0", "p1", "p2", "p3"]);
function fixture(): Data {
  const people = testTeam().slice(0, 4);
  people[1].skill = "cashier";
  people[2].skill = "cashier";
  delete people[3].skill;
  return { people, live: [{ ...a }, { ...b }], published: [week], drafts: {}, notices: [] };
}
const act = (d: Data, who: string, c: Change) => applyChange(d, c, who, !who, now, accounts);
const grant = (d: Data, i: number, skill: Skill) =>
  act(d, "", { type: "person", person: { ...d.people[i], skill } });
const offer = { type: "offer", give: a.id, take: b.id } as const;

test("Legacy names, jobs and shifts cannot grant status. Only admin can grant it. Existing shifts survive", () => {
  const d = fixture();
  d.people[3].name = "Тёзка стажер";
  d.people[3].rates = { "2026-12-01": 21000 };
  d.live.push({ ...a, who: "p3", id: "old", mark: "Э" });
  const before = structuredClone(d.live);
  assert.equal(canStaff(d.people[3], "К"), false);
  assert.equal(canStaff(d.people[3], "Э"), false);
  const admin = project(d, true, "", true, 1, now);
  const self = project(d, false, "p3", false, 1, now);
  assert.equal(admin.people[3].name, "Тёзка");
  assert.equal(admin.people[3].priorName, "Тёзка стажер");
  assert.equal(self.people[0].priorName, undefined);
  assert.equal(self.board.find((s) => s.mine)?.status, "Без статуса");
  const person = admin.people[3];
  assert.throws(() => act(d, "p3", { type: "person", person: { ...person, skill: "barista" } }));
  assert.throws(() => grant(d, 3, "supervisor" as Skill));
  grant(d, 3, "cashier");
  assert.deepEqual(d.live, before);
  assert.deepEqual(d.people[3].rates, { "2026-12-01": 21000 });
  assert.equal(d.people[3].name, "Тёзка");
  assert.equal(canStaff(d.people[3], "К"), true);
  assert.equal(canStaff(d.people[3], "Э"), false);
  const updated = project(d, true, "", true, 2, now);
  const events = monthGrid(updated, week).groups[0].sections[29].am;
  assert.ok(events.some((e) => e.name === "Тёзка" && e.status === "Кассир"));
  const board = project(d, false, "p1", false, 2, now).board;
  assert.ok(board.some((s) => s.name === "Тёзка" && s.status === "Кассир"));
  assert.doesNotMatch(JSON.stringify(board), /стажер|21000|rates|p3/);
});

test("Both swap directions, one-way transfers, replacements and every half of a full day require access", () => {
  for (const mark of ["Э", "Э/К", "", undefined]) {
    const d = fixture();
    d.live[0].mark = mark;
    assert.deepEqual(swapOptions(d, "p0", "a", now, accounts), []);
    assert.deepEqual(swapOptions(d, "p1", "b", now, accounts), []);
    assert.throws(() => act(d, "p0", offer));
    assert.throws(() => act(d, "p1", { type: "offer", give: "b", take: "a" }));
    assert.throws(() => act(d, "p0", { type: "transfer", give: "a", recipient: d.people[2].name }));
    assert.deepEqual(transferOptions(d, "p0", "a", now, accounts), []);
    assert.deepEqual(replacements(d, [d.live[0]], week), []);
    assert.throws(() => act(d, "", { type: "replace", week, ids: ["a"], who: "p2" }));
  }
  const d = fixture();
  const second = { ...a, id: "pm", start: "15:00", end: "23:00", mark: "Э" };
  d.live.push(second);
  assert.deepEqual(swapOptions(d, "p0", "a", now, accounts), []);
  assert.deepEqual(transferCandidates(d, "p0", "a", now, accounts), []);
  assert.throws(() => act(d, "", { type: "replace", week, ids: ["a", "pm"], who: "p2" }));
  grant(d, 1, "barista");
  act(d, "p0", offer);
  act(d, "p1", { type: "answer", id: d.swaps![0].id, action: "accept" });
  assert.deepEqual(d.live.map((s) => s.who), ["p1", "p0", "p1"]);
});

test("Till swaps work across statuses. Loss of access cancels requests and blocks a stale accept", () => {
  const d = fixture();
  act(d, "p0", offer);
  act(d, "p1", { type: "answer", id: d.swaps![0].id, action: "accept" });
  assert.equal(d.live[0].who, "p1");
  for (const method of ["offer", "transfer"]) {
    const roster = fixture();
    roster.live[0].mark = "Э";
    grant(roster, 1, "barista");
    act(roster, "p0", method === "offer" ? offer :
      { type: "transfer", give: "a", recipient: roster.people[1].name });
    const answer = { type: "answer", id: roster.swaps![0].id, action: "accept" } as const;
    const stale = structuredClone(roster);
    stale.people[1].skill = "cashier";
    assert.throws(() => act(stale, "p1", answer));
    grant(roster, 1, "cashier");
    assert.equal(roster.swaps?.length, 0);
    assert.throws(() => act(roster, "p1", answer));
    assert.equal(roster.live[0].who, "p0");
    assert.deepEqual(roster.notices.map((n) => n.who).sort(), ["p0", "p1"]);
  }
});

test("Identical names are separate accounts even after promotion. Only the exact recipient can accept", () => {
  const d = fixture();
  d.people[1].name = "Тест";
  d.people[2].name = "Тест стажёр";
  const list = transferCandidates(d, "p0", "a", now, accounts);
  assert.deepEqual(list.map(caption), ["Тест · Кассир · 1", "Тест · Кассир · 2"]);
  const send = (recipient: string) => act(d, "p0", { type: "transfer", give: "a", recipient });
  assert.throws(() => send("Тест"));
  send(caption(list[1]));
  const answer = { type: "answer", id: d.swaps![0].id, action: "accept" } as const;
  assert.throws(() => act(d, "p1", answer));
  act(d, "p2", answer);
  assert.equal(d.live[0].who, "p2");
  grant(d, 2, "barista");
  assert.equal(d.people[2].id, "p2");
  assert.equal(d.people[2].name, "Тест");
  assert.deepEqual(project(d, false, "p0", false, 3, now).board.map((s) => s.status), ["Бариста", "Кассир"]);
});

test("Editor, week copy and monthly publish enforce roles without blocking unrelated published rows", () => {
  const d = fixture();
  const item = { ...a, id: "", who: "p1", mark: "Э" };
  const save: Change = { type: "save", item, dates: [a.day], week };
  assert.deepEqual(namesForSlot(d.people, d.live, { ...item, who: "" }).map(({ p }) => p.id), ["p0"]);
  assert.throws(() => act(d, "", save), /Кассиру/);
  grant(d, 1, "barista");
  act(d, "", save);
  grant(d, 1, "cashier");
  assert.throws(() => act(d, "", { type: "publish", week }));
  assert.throws(() => act(d, "", { type: "publishMonth", month: "2026-12-01" }));
  act(d, "", { type: "discard", week });
  d.live[0].mark = "Э";
  grant(d, 0, "cashier");
  assert.throws(() => act(d, "", { type: "copy", week: "2027-01-04" }));
  act(d, "", { type: "save", item: { ...b, note: "ok" }, dates: [b.day], week });
  act(d, "", { type: "publish", week });
  assert.equal(d.live[0].mark, "Э");
  assert.equal(d.live[1].note, "ok");
});
