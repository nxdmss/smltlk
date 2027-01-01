import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRules, planNames } from "../lib/plan-rules";
import type { Person } from "../lib/schedule";

function person(id: string, name: string, extra?: Partial<Person>): Person {
  return { id, name, job: "", code: "", email: "", ...extra };
}
const people = [person("a", "Алёна"), person("b", "Роман")];
const january = "2027-01-01";
const parse = (input: string) => parseRules(input, people, january);

test("Multiple lines, semicolons, dates on either side of the request and zero-based shop IDs", () => {
  const input = "АЛЕНА 9 января выходной; Роман первая 7\nАлёна полная 12 ST-2\nРоман 13 вторая ст-1";
  assert.deepEqual(parse(input), {
    rules: [
      { who: "a", day: "2027-01-09", kind: "off" },
      { who: "b", day: "2027-01-07", kind: "first" },
      { who: "a", day: "2027-01-12", kind: "full", shop: 1 },
      { who: "b", day: "2027-01-13", kind: "second", shop: 0 },
    ],
    errors: [],
  });
});

test("Colloquial dates like «вых 9 числа» work in either order", () => {
  const expected = parse("Алёна выходной 9");
  assert.deepEqual(parse("алена вых 9 числа"), expected);
  assert.deepEqual(parse("Алёна 9 числа выходной"), expected);
});

test("Ranges, synonyms and repeated requests collapse into unique days, keeping the more specific shop", () => {
  const result = parse("Алёна вых 9, 12-14; Алёна 09.01 вых.\nРоман вечер 2–3; Роман 2 вторая смена ST-4; Роман вторая 2");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rules.slice(0, 4).map(r => r.day), ["2027-01-09", "2027-01-12", "2027-01-13", "2027-01-14"]);
  assert.deepEqual(result.rules.slice(4), [
    { who: "b", day: "2027-01-02", kind: "second", shop: 3 },
    { who: "b", day: "2027-01-03", kind: "second" },
  ]);
});

test("Only active names take a number. The old trainee label or a prior full name can disambiguate", () => {
  const team = [
    person("z", "Алёна"), person("x", "Алёна", { archived: true }),
    person("b", "Роман", { priorName: "Роман Лесной" }), person("a", "Алена", { priorName: "Алена стажер" }),
    person("y", "Света", { archived: true }),
  ];
  assert.deepEqual([...planNames(team)], [["z", "Алёна №1"], ["b", "Роман"], ["a", "Алена №2"]]);
  const result = parseRules("Алёна вых 2; Света утро 11; Алёна № 1 вых 9; Алена №2 утро 8; Алёна стажёр вечер 12; Роман Лесной вых 7", team, january);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /Алёна №1 \/ Алена №2/);
  assert.deepEqual(result.rules.map(r => r.who), ["z", "a", "a", "b"]);
});

test("Dates respect month and leap years. A bad range never applies partially", () => {
  assert.deepEqual(parseRules("Алёна утро 29.02.2028", people, "2028-02-01").rules, [
    { who: "a", day: "2028-02-29", kind: "first" },
  ]);
  assert.equal(parseRules("Алёна утро 29 февраля", people, "2027-02-01").errors.length, 1);
  assert.equal(parseRules("", people, "2027-02-30").errors.length, 1);
  for (const dates of ["32", "1, 0", "11—9", "8,", "12-13-14", "9 декабря", "09.02", "09.01.2026", "1, 7–32", ""]) {
    const result = parse("Алёна вых " + dates);
    assert.deepEqual(result.rules, []);
    assert.equal(result.errors.length, 1);
  }
});

test("Conflicting shifts and shops, missing employees and extra words must be reported", () => {
  const result = parse("Роман 5 вых; Роман 5 полная; Алёна утро 7 st-1; Алёна первая 7 ST-3");
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /5 января/);
  assert.match(result.errors[1], /7 января/);
  for (const row of ["Неизвестный вых 1", "Алёна 2", "Алёна вечер 12 ST-5", "Алёна вых 1 ST-1",
    "Роман 15 утро вечер", "Роман 1 вечер кроме среды", "Роман 1 полная ST-1 ST-2"]) {
    assert.equal(parse(row).errors.length, 1, row);
    assert.deepEqual(parse(row).rules, []);
  }
  assert.deepEqual(parse(" \n; "), { rules: [], errors: [] });
});
