import { test } from "node:test";
import assert from "node:assert/strict";
import { project, applyChange } from "../lib/roster";
import { type Shift, minutes, sum, monday, presetHours } from "../lib/schedule";
import { assignments, periodTiles, openDates } from "../lib/weekly";
import {
  duties,
  confirmedMinutes,
  fullyConfirmed,
  partsOf,
  roleChange,
  roleLabel,
} from "../lib/full-shifts";

import { testTeam } from "./people";
import { autoSheetColor } from "../lib/sheet-color";
import type { Data } from "../lib/schedule";
const now = "2026-12-28T19:00";
const am: Shift = {
  id: "morning",
  who: "p0",
  day: "2026-12-28",
  shop: 0,
  start: "07:30",
  end: "15:00",
  mark: "К",
  note: "",
};
const pm: Shift = { ...am, id: "evening", start: "15:00", end: "23:00" };

function seed(_now: string): Data {
  const people = testTeam();
  const live = [am, pm,
    {...am, id:"a", who:"p1", mark:"Э"},
    {...pm, id:"b", who:"p2", mark:"Э"},
    {...am, id:"c", who:"p3", day:"2026-12-29"},
    {...am, id:"d", who:"p4", day:"2026-12-29"},
  ];
  return {people,live,published:[monday(am.day)],drafts:{},notices:[]};
}

test("December full shifts are single cards of 930 minutes with the same team and individual hours", () => {
  const data = seed(now);
  const original = structuredClone(data);
  const cards = duties(data.live, data);
  assert.equal(cards.length, 5);
  assert.equal(cards.filter((s) => s.full).length, 1);
  assert.equal(sum(cards), sum(data.live));
  assert.deepEqual(
    cards
      .flatMap(partsOf)
      .map((s) => s.id)
      .sort(),
    data.live.map((s) => s.id).sort(),
  );
  assert.ok(cards.filter((s) => s.full).every((s) => minutes(s) === 930));
  for (const p of data.people.filter((p) => !p.archived)) {
    const view = project(data, true, p.id, false, 1, now);
    const own = duties(view.live, view);
    const board = view.board.filter((s) => s.mine);
    assert.equal(board.length, own.length);
    assert.equal(sum(board), sum(view.live));
    assert.deepEqual(
      board.map((s) => [s.day, s.shop, s.start, s.end, s.full]),
      own.map((s) => [s.day, s.shop, s.start, s.end, s.full]),
    );
  }
  assert.deepEqual(data, original);
});

test("Full shifts match by identity, date and shop, without bridging a break or midnight", () => {
  assert.equal(duties([pm, am], {}).length, 1);
  for (const change of [
    { day: "2026-12-29" },
    { shop: 1 },
    { who: "p2" },
    { start: "15:30" },
    { start: "14:30" },
  ]) {
    assert.equal(duties([am, { ...pm, ...change }], {}).length, 2);
  }
  assert.ok(!duties([am], {})[0].full);
  assert.ok(duties([{ ...am, end: "23:00" }], {})[0].full);
  assert.equal(
    duties(
      [
        { ...am, end: "00:00" },
        { ...pm, start: "00:00", end: "07:00" },
      ],
      {},
    ).length,
    2,
  );
});

test("A station change survives, with no private fields on the shared board", () => {
  const data = seed(now);
  const a = { ...am, note: "личная заметка", actual: { start: "08:00", end: "15:00" } };
  const b = { ...pm, mark: "Э" };
  data.live = [a, b];
  const view = project(data, true, "p1", false, 1, now);
  assert.deepEqual(view.board, [
    {
      day: a.day,
      shop: 0,
      name: "Бариста01",
      status: "Бариста",
      sheetColor: autoSheetColor(0),
      mine: false,
      mark: "К",
      start: "07:30",
      end: "23:00",
      full: true,
      switchAt: { start: "15:00", mark: "Э" },
    },
  ]);
  assert.equal(roleLabel(view.board[0]), "К → Э");
  const [whole] = duties([b, a], data);
  assert.deepEqual(roleChange(whole), view.board[0].switchAt);
  assert.equal(confirmedMinutes(whole, now), 420);
  assert.equal(fullyConfirmed(whole, now), false);
  assert.equal(whole.note, a.note);
  const [done] = duties([a, { ...b, actual: { start: "15:00", end: "22:30" } }], data);
  assert.ok(fullyConfirmed(done, am.day + "T23:00"));
  assert.equal(confirmedMinutes(done, am.day + "T23:00"), 870);
  assert.equal(minutes(done), 930);
});

test("A changed handover follows weekly hours. Reassigning the second half takes effect on publication", () => {
  const data = seed(now),
    week = monday(am.day);
  const a = { ...am, start: "06:30", end: "13:00" },
    b = { ...pm, start: "13:00", end: "21:30" };
  data.live = [a, b];
  data.patterns = {
    [week]: {
      0: [
        { start: a.start, end: a.end },
        { start: b.start, end: b.end },
      ],
    },
  };
  const board = () => project(data, true, "p0", false, 1, now).board;
  assert.equal(board().length, 1);
  assert.equal(minutes(board()[0]), 900);
  applyChange(data, { type: "save", week, item: { ...b, who: "p1" }, dates: [pm.day] }, "", true, now);
  assert.equal(duties(data.drafts[week], data).length, 2);
  assert.equal(board().length, 1);
  applyChange(data, { type: "publish", week }, "", true, now);
  assert.equal(board().length, 2);
  assert.equal(board().filter((s) => s.full).length, 0);
  assert.equal(board().find((s) => s.mine)?.end, "13:00");
});

test("The admin grid shows all December shifts once, including two cashiers and full days", () => {
  const data = seed(now);
  const full = duties(data.live, data).filter((s) => s.full);
  const fullIds = new Set(full.flatMap(partsOf).map((s) => s.id));
  const rendered = full.flatMap(partsOf);
  for (const shop of new Set(data.live.map((s) => s.shop))) {
    for (const day of new Set(data.live.map((s) => s.day))) {
      for (const k of [0, 1]) {
        const { items, vacancy } = periodTiles(
          assignments(data.live, shop, day, k, presetHours(shop)),
          fullIds,
        );
        rendered.push(...items);
        if (shop === 0 && day === am.day) {
          assert.equal(vacancy, null);
          assert.deepEqual(
            items.map((s) => data.people.find((p) => p.id === s.who)?.name),
            [k ? "Бариста03" : "Бариста02"],
          );
        }
        if (shop === 0 && day === "2026-12-29" && k === 0) {
          assert.equal(vacancy, null);
          assert.deepEqual(
            items.map((s) => s.mark),
            ["К", "К"],
          );
        }
      }
    }
  }
  assert.deepEqual(rendered.map((s) => s.id).sort(), data.live.map((s) => s.id).sort());
});

test("One add action per available period; full and combined shifts reserve their positions", () => {
  const layout = (rows: Shift[], k: number) => {
    const ids = new Set(
      duties(rows, {})
        .filter((s) => s.full)
        .flatMap(partsOf)
        .map((p) => p.id),
    );
    return periodTiles(assignments(rows, am.shop, am.day, k), ids);
  };
  assert.deepEqual(layout([], 0), { items: [], vacancy: "" });
  assert.deepEqual(layout([am], 0), { items: [am], vacancy: "Э" });
  const both = { ...am, mark: "Э/К" };
  assert.deepEqual(layout([both], 0), { items: [both], vacancy: null });
  const single = { ...am, end: pm.end };
  for (const k of [0, 1]) {
    assert.deepEqual(layout([single], k), { items: [], vacancy: "Э" });
    assert.deepEqual(layout([am, { ...pm, mark: "Э" }], k), { items: [], vacancy: k ? "К" : "Э" });
  }
  assert.ok(!openDates([single], am.day, pm).includes(am.day));
  assert.ok(openDates([single], am.day, { ...pm, mark: "Э" }).includes(am.day));
});
