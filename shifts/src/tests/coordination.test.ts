import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, project } from "../lib/roster";
import { type Shift, type Data, monday, type Change } from "../lib/schedule";
import { hourlyRate, employeeMonth, readRate } from "../lib/pay";
import { replacements } from "../lib/weekly";
import { swapOptions, transferOptions } from "../lib/swaps";
import { testTeam } from "./people";

const now = "2026-12-29T04:30",
  week = "2026-12-28",
  month = "2026-12-01";
const a: Shift = {
  id: "a",
  who: "p0",
  day: "2026-12-30",
  shop: 0,
  start: "07:30",
  end: "15:00",
  mark: "Э",
  note: "private1",
};
const b: Shift = { ...a, id: "b", start: "15:00", end: "23:00", mark: "К" };
const c: Shift = { ...b, day: "2027-01-04", shop: 3, id: "c", who: "p1", note: "private2" };
const second = monday(c.day);
function sample(): Data {
  const people = testTeam().slice(0, 6);
  people[1].rates = { [month]: 43210 };
  return { people, live: structuredClone([a, b, c]), published: [week, second], drafts: {}, notices: [] };
}
const accounts = new Set(["p0", "p1", "p2", "p3"]);
const act = (d: Data, who: string, change: Change, time = now) =>
  applyChange(d, change, who, !who, time, accounts);
const view = (d: Data, who: string) => project(d, !who, who, !who, 1, now);
function offer(d: Data) {
  act(d, "p0", { type: "offer", give: a.id, take: c.id });
  return d.swaps![0].id;
}
test("Swap has two participants, preserves both halves, roles and unrelated drafts, only notifies manager after consent", () => {
  const d = sample();
  const extra = { ...b, who: "p2", id: "unused", shop: 1 };
  d.drafts[week] = [d.live[0], d.live[1], extra].map((s) => ({ ...s }));
  const choices = swapOptions(d, "p0", "a", now, accounts);
  assert.deepEqual(
    choices.map((s) => s.id),
    ["c"],
  );
  assert.doesNotMatch(JSON.stringify(choices), /private|43210|who|actual|rates/);
  const id = offer(d);
  assert.ok(!view(d, "").swaps);
  assert.equal(view(d, "").notices.length, 0);
  assert.equal(view(d, "p2").exchanges?.length, 0);
  assert.equal(view(d, "p1").exchanges![0].other.end, "23:00");
  assert.equal(view(d, "p1").exchanges![0].other.switchAt?.mark, "К");
  assert.equal(view(d, "p1").exchanges![0].seen, false);
  assert.doesNotMatch(JSON.stringify(view(d, "p0")), /private2|43210|rates/);
  act(d, "p1", { type: "seen" });
  assert.equal(view(d, "p1").exchanges![0].seen, true);
  assert.throws(() => offer(d));
  for (const who of ["p0", "p2", ""])
    assert.throws(() => act(d, who, { type: "answer", id, action: "accept" }));
  assert.deepEqual(
    d.live.map((s) => s.who),
    ["p0", "p0", "p1"],
  );
  act(d, "p1", { type: "answer", id, action: "accept" });
  assert.deepEqual(
    d.live.map((s) => s.who),
    ["p1", "p1", "p0"],
  );
  assert.deepEqual(
    d.drafts[week].map((s) => s.who),
    ["p1", "p1", "p2"],
  );
  assert.equal(view(d, "p0").exchanges!.length, 0);
  assert.equal(view(d, "p0").live[0].note, "");
  assert.equal(view(d, "p1").board.find((s) => s.mine)?.full, true);
  assert.equal(view(d, "").notices.length, 1);
  assert.match(view(d, "").notices[0].text, /Бариста01.*ST-4.*Бариста02.*ST-1/s);
  act(d, "", { type: "seen" });
  assert.ok(view(d, "").notices[0].seen);
  assert.equal(view(d, "p0").notices[0].seen, false);
  assert.throws(() => act(d, "p1", { type: "answer", id, action: "accept" }));
  act(d, "", { type: "publish", week });
  assert.equal(d.live.find((s) => s.id === "a")!.who, "p1");
  assert.equal(d.live.find((s) => s.id === "unused")!.who, "p2");
});
test("Only the recipient can decline, only sender can cancel, expired or changed duties cannot be accepted", () => {
  const d = sample();
  for (const action of ["cancel", "decline"] as const) {
    const id = offer(d);
    assert.throws(() => act(d, action === "cancel" ? "p1" : "p0", { type: "answer", id, action }));
    act(d, action === "cancel" ? "p0" : "p1", { type: "answer", id, action });
    assert.equal(d.swaps!.length, 0);
  }
  const id = offer(d);
  const approve = { type: "answer", id, action: "accept" } as const;
  assert.throws(() => act(d, "p1", approve, a.day + "T07:30"));
  act(d, "", { type: "save", item: { ...b, mark: "Э" }, week, dates: [b.day] });
  assert.throws(() => act(d, "p1", approve), /администратор/);
  act(d, "", { type: "publish", week });
  assert.equal(d.swaps!.length, 0);
  assert.throws(() => act(d, "p1", approve));
  assert.equal(view(d, "").notices.length, 0);
});
test("No offers for colleagues without access, inactive, already scheduled or already started", () => {
  const d = sample();
  assert.equal(swapOptions(d, "p0", a.id, now, new Set(["p0"])).length, 0);
  assert.throws(() => swapOptions(d, "p2", a.id, now, accounts));
  assert.throws(() => swapOptions(d, "p0", a.id, a.day + "T07:30", accounts));
  d.people[1].archived = true;
  assert.throws(() => offer(d));
  delete d.people[1].archived;
  const conflict = { ...b, id: "conflict", shop: 2, who: "p1" };
  d.live.push(conflict);
  assert.throws(() => offer(d));
  d.live.pop();
  d.drafts[week] = [a, b, conflict];
  assert.throws(() => offer(d));
  delete d.drafts[week];
  d.live.push({ ...c, id: "taken", who: "p0", shop: 2 });
  assert.throws(() => offer(d));
});
const handoff = { type: "transfer", give: a.id, recipient: "Бариста03" } as const;
test("A free employee can take a full day without returning a shift, only on their own consent", () => {
  const d = sample();
  const extra = { ...a, shop: 2, who: "p3", id: "extra" };
  d.drafts[week] = structuredClone([a, b, extra]);
  assert.deepEqual(transferOptions(d, "p0", "a", now, accounts), ["Бариста02", "Бариста03"]);
  act(d, "p0", handoff);
  assert.deepEqual(d.live, [a, b, c]);
  const pending = view(d, "p2").transfers![0];
  const approve = { type: "answer", id: pending.id, action: "accept" } as const;
  assert.equal(pending.incoming, true);
  assert.equal(pending.seen, false);
  assert.equal(pending.colleague, "Бариста01");
  assert.equal(pending.slot.end, "23:00");
  assert.equal(pending.slot.switchAt?.mark, "К");
  assert.doesNotMatch(JSON.stringify(pending), /private|rates|43210/);
  assert.equal(view(d, "p0").transfers![0].colleague, "Бариста03");
  assert.equal(view(d, "p1").transfers!.length, 0);
  assert.equal(view(d, "p2").exchanges!.length, 0);
  act(d, "p2", { type: "seen" });
  assert.equal(view(d, "p2").transfers![0].seen, true);
  assert.throws(() => offer(d));
  assert.throws(() => act(d, "p0", handoff));
  for (const who of ["p0", "p1", ""]) assert.throws(() => act(d, who, approve));
  assert.equal(view(d, "").notices.length, 0);
  act(d, "p2", approve);
  assert.deepEqual(d.live, [{ ...a, who: "p2", note: "" }, { ...b, who: "p2", note: "" }, c]);
  assert.equal(view(d, "p0").live.length, 0);
  assert.match(view(d, "p0").notices[0].text, /выходной/);
  assert.equal(view(d, "p2").board.find((s) => s.mine)?.full, true);
  assert.equal(view(d, "p2").transfers!.length, 0);
  assert.equal(view(d, "").notices.length, 1);
  assert.match(view(d, "").notices[0].text, /Бариста01 → Бариста03.*ST-1/s);
  assert.throws(() => act(d, "p2", approve));
  act(d, "", { type: "publish", week });
  assert.equal(d.live.find((s) => s.id === "a")?.who, "p2");
  assert.equal(d.live.find((s) => s.id === "b")?.who, "p2");
  assert.equal(d.live.find((s) => s.id === "extra")?.who, "p3");
});
test("A one-way offer can be refused or withdrawn without touching either schedule", () => {
  const d = sample();
  for (const action of ["cancel", "decline"] as const) {
    act(d, "p0", handoff);
    const id = d.swaps![0].id;
    assert.throws(() => act(d, action === "cancel" ? "p2" : "p0", { type: "answer", id, action }));
    act(d, action === "cancel" ? "p0" : "p2", { type: "answer", id, action });
    assert.equal(d.swaps!.length, 0);
    assert.deepEqual(d.live, [a, b, c]);
    assert.equal(view(d, "").notices.length, 0);
  }
});
test("Handing off requires a whole day off across all shops, checked again at acceptance", () => {
  const d = sample();
  d.live = [a, c];
  d.people[3].archived = true;
  const late = { ...b, who: "p2", id: "late", shop: 2 };
  for (const recipient of ["Бариста01", "Бариста04", "Бариста05", "Nobody"]) {
    assert.throws(() => act(d, "p0", { ...handoff, recipient }));
  }
  assert.throws(() => act(d, "p1", handoff));
  d.live.push(late);
  assert.deepEqual(transferOptions(d, "p0", a.id, now, accounts), ["Бариста02"]);
  assert.throws(() => act(d, "p0", handoff));
  d.live.pop();
  act(d, "p0", handoff);
  const accept = { type: "answer", id: d.swaps![0].id, action: "accept" } as const;
  assert.throws(() => act(d, "p2", accept, a.day + "T07:30"));
  d.drafts[week] = [a, late];
  assert.throws(() => act(d, "p2", accept), /администратор/);
  act(d, "", { type: "publish", week });
  assert.equal(d.swaps!.length, 0);
  assert.throws(() => act(d, "p2", accept));
  assert.equal(d.live.find((s) => s.id === "a")?.who, "p0");
  assert.equal(view(d, "").notices.length, 0);
});
test("Taking one of two offers for the same date automatically closes the other", () => {
  const d = sample();
  d.live = [a, { ...b, who: "p1", shop: 1 }, c];
  act(d, "p0", handoff);
  const first = d.swaps![0].id;
  act(d, "p1", { ...handoff, give: "b" });
  const secondId = d.swaps![0].id;
  act(d, "p2", { type: "answer", id: first, action: "accept" });
  assert.equal(d.swaps!.length, 0);
  assert.throws(() => act(d, "p2", { type: "answer", id: secondId, action: "accept" }));
  assert.deepEqual(
    d.live.map((s) => s.who),
    ["p2", "p1", "p1"],
  );
});
test("Replacement respects published, drafted and actual hours, prefers free days, preserves positions on a full day", () => {
  const d = sample();
  d.people[5].archived = true;
  d.live.push(
    { ...b, id: "outside", who: "p2", shop: 1 },
    { ...b, id: "late", who: "p4", shop: 2, actual: { start: "14:30", end: "22:00" } },
  );
  d.drafts[week] = [a, b, { ...a, id: "busy", who: "p3", shop: 3 }];
  assert.deepEqual(
    replacements(d, [a], week).map((x) => [x.p.id, x.clear]),
    [
      ["p1", true],
      ["p2", false],
    ],
  );
  assert.deepEqual(
    replacements(d, [a, b], week).map((x) => x.p.id),
    ["p1"],
  );
  assert.throws(() => act(d, "", { type: "replace", week, ids: ["a", "b"], who: "p2" }));
  assert.throws(() => act(d, "p0", { type: "replace", week, ids: ["a", "b"], who: "p1" }));
  act(d, "", { type: "replace", week, ids: ["a", "b"], who: "p1" });
  assert.deepEqual(
    d.drafts[week].filter((s) => s.who === "p1").map((s) => s.mark),
    ["Э", "К"],
  );
  assert.equal(d.live[0].who, "p0");
});
test("Individual rate is effective from selected month. Pay uses actual minutes, estimates only finished parts, excludes future shifts and other employees", () => {
  const d = sample();
  const p = d.people[0];
  const set = (month: string, amount: number) =>
    act(d, "", { type: "person", person: p, rate: { month, amount } });
  assert.equal(employeeMonth(p, d, month, now).pay, null);
  assert.equal(readRate("150,55"), 15055);
  for (const x of ["-10", "0", "0,501", "NaN", "1e4"]) assert.equal(readRate(x), null);
  for (const x of [0, -5, 1.35, NaN, Infinity, 1e13]) assert.throws(() => set(month, x));
  assert.throws(() => set(a.day, 12345));
  set(month, 20000);
  set("2027-02-01", 22550);
  act(d, "", { type: "person", person: p });
  const saved = d.people[0];
  assert.equal(hourlyRate(saved, "2026-11-30"), undefined);
  assert.equal(hourlyRate(saved, "2027-01-29"), 20000);
  assert.equal(hourlyRate(saved, "2027-02-20"), 22550);
  const rows = [...d.live, { ...c, who: "p0" }, { ...b, who: "p4" }];
  const payFor = (day: string, time: string) => employeeMonth(saved, { ...d, live: rows }, day, time).pay;
  assert.equal(payFor(a.day, now)!.earned, 0);
  assert.deepEqual(payFor(a.day, a.day + "T16:00"), {
    rate: 20000,
    earned: 150000,
    confirmed: 0,
    pending: 150000,
    estimate: true,
  });
  rows[0].actual = { start: "07:42", end: "15:00" };
  assert.deepEqual(payFor(a.day, "2027-01-29T00:00"), {
    rate: 20000,
    earned: 306000,
    confirmed: 146000,
    pending: 160000,
    estimate: true,
  });
  assert.equal(payFor(c.day, "2027-01-29T00:00")!.earned, 160000);
});
