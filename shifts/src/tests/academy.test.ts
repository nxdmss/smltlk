import test from "node:test";
import assert from "node:assert/strict";
import { courseMap, matches, type Course, type Progress } from "../recipes/academy";

function course(id: string, ids: string[]): Course {
  const check = { prompt:"?", options:["a","b","c"] };
  const lessons = ids.map(id => ({ id, title:id, intro:"", steps:[], practice:"", check }));
  return { id, title:id, lessons, exam:[check] };
}
const courses = [course("cash",["register","display"]),course("barista",["milk"])];
const current = (progress: Progress) => courseMap({courses,progress}).flatMap(l => l.current ? [l.current.id] : []);

test("The map highlights the next required step and keeps barista locked until cashier certification", () => {
  const completed = ["register","display"];
  assert.deepEqual(current({ completed:[], passed:[] }),["register"]);
  assert.deepEqual(current({ completed:["register"], passed:[] }),["display"]);
  assert.deepEqual(current({ completed, passed:[] }),["exam-cash"]);
  assert.deepEqual(current({ completed, passed:["cash"] }),["milk"]);
  assert.deepEqual(current({ completed:[...completed,"milk"], passed:["cash"] }),["exam-barista"]);
  assert.deepEqual(current({ completed:[...completed,"milk"], passed:["cash","barista"] }),[]);
});

test("Food and training search finds terms across fields, ignoring case, spelling of ё and dashes", () => {
  assert.ok(matches("латте арт","Латте-арт"));
  assert.ok(matches("СГУЩЕНКА печ","Печенье","Сгущёнка"));
  assert.ok(matches("V60","Воронка V60"));
  assert.equal(matches("латте малина","Латте-арт","Сердце"), false);
});
