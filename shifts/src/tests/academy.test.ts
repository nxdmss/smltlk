import test from "node:test";
import assert from "node:assert/strict";
import { courseMap, trainingRoute, lessonPages, matches, type Course, type Progress } from "../recipes/academy";

function course(id: string, ids: string[]): Course {
  const check = { prompt:"?", options:["a","b","c"] };
  const lessons = ids.map(id => ({ id, title:id, intro:"", steps:[], practice:"", check }));
  return { id, title:id, goal:"", demo:{ task:"", criteria:[] }, lessons, exam:[check] };
}
const courses = [course("cash",["register","display"]),course("barista",["milk"])];

test("Register and display stops share the original cashier exam and practice", () => {
  const ids = ["opening","order","payment","refund","display","handover"];
  const progress:Progress = {completed:ids.slice(0,3),passed:[],practiced:[]};
  const program = [course("cash",ids), courses[1]];
  const route = (id?:string) => trainingRoute({courses:program,progress},id);
  const preview = route("cash-display");
  assert.equal(preview.lessonCount,7);
  assert.equal(preview.finished,3);
  assert.equal(preview.active?.id,"cash");
  assert.equal(preview.active?.current?.id,"refund");
  assert.equal(preview.level.unlocked,false);
  assert.equal(preview.level.current,undefined);
  assert.deepEqual(preview.level.nodes.map(n => n.id),["display","handover","exam-cash"]);
  assert.deepEqual(preview.stops.filter(s => s.hasExam).map(s => s.course.id),["cash","barista"]);
  assert.deepEqual(preview.stops.flatMap(s => s.nodes),preview.levels.flatMap(l => l.nodes));

  progress.completed.push("refund");
  assert.equal(route().level.id,"cash-display");
  assert.equal(route().level.current?.id,"display");
  assert.equal(route().level.unlocked,true);
  assert.equal(route("cash").level.complete,true);
  assert.equal(route().passed,0);
  progress.completed.push("display","handover");
  assert.equal(route().active?.current?.id,"exam-cash");
  assert.equal(route("barista").level.unlocked,false);
  progress.passed.push("cash");
  assert.equal(route().passed,1);
  assert.equal(route().active?.id,"barista");
  progress.completed.push("milk");
  progress.passed.push("barista");
  assert.equal(route().active?.id,"cash-display");
  progress.practiced.push("cash","barista");
  assert.equal(route().practiced,2);
  assert.equal(route().active,undefined);
});

test("The board previews a future level without changing the saved stop or unlocking its exam", () => {
  const progress = { completed:["register"], passed:[], practiced:[] };
  const preview = trainingRoute({courses,progress},"barista");
  assert.equal(preview.level.course.id,"barista");
  assert.equal(preview.level.unlocked,false);
  assert.equal(preview.active?.current?.id,"display");
  assert.equal(preview.finished,1);
  assert.equal(preview.lessonCount,3);
  assert.equal(trainingRoute({courses,progress},"old-level").level.course.id,"cash");
  assert.deepEqual(progress,{ completed:["register"], passed:[], practiced:[] });
});

test("The map advances to the exam, next chapter, outstanding practice, then the finish", () => {
  const progress:Progress = {completed:["register","display"],passed:[],practiced:[]};
  const board = () => trainingRoute({courses,progress});
  assert.equal(board().level.current?.id,"exam-cash");
  progress.passed.push("cash");
  assert.equal(board().level.current?.id,"milk");
  progress.completed.push("milk");
  progress.passed.push("barista");
  progress.practiced.push("barista");
  assert.equal(board().active?.course.id,"cash");
  progress.practiced.push("cash");
  assert.equal(board().active,undefined);
  assert.equal(board().level.course.id,"barista");
  assert.equal(board().practiced,2);
});

test("Lesson pages keep the instructions in order, place a scene after step two and omit grading in preview", () => {
  const steps = ["One","Two","Three","Four"].map(title => ({title, text:title}));
  const lesson = { ...courses[0].lessons[0], steps };
  const scenario = { prompt:"?", options:[{label:"A", feedback:"a", ok:true},{label:"B", feedback:"b", ok:false}] };
  const preview = lessonPages({ ...lesson, scenario }, false);
  assert.deepEqual(preview.map(p => p.kind), ["step","step","case","step","step","practice"]);
  assert.deepEqual(preview.filter(p => p.kind === "step").map(p => p.text), steps.map(s => s.text));
  assert.deepEqual(lessonPages({ ...lesson, scenario }, true).slice(0,-1), preview);
  assert.deepEqual(lessonPages(lesson,true).map(p => p.kind), ["step","step","step","step","practice","check"]);
});

const current = (progress: Omit<Progress, "practiced">) => courseMap({courses,progress:{ ...progress, practiced:[] }}).flatMap(l => l.current ? [l.current.id] : []);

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

test("Practical work is tracked separately and a gap in earlier exams cannot unlock a later module", () => {
  const extended = [...courses,course("espresso-pro",["dial"])];
  const levels = courseMap({courses:extended,progress:{
    completed:["register"],passed:["barista"],practiced:["cash"],
  }});
  assert.equal(levels[0].practiced,false);
  assert.equal(levels[0].current?.id,"display");
  assert.equal(levels[2].unlocked,false);
  assert.equal(levels[2].current,undefined);
  const updated = courseMap({courses:extended,progress:{
    completed:["register","display","milk"],passed:["cash","barista"],practiced:["cash"],
  }});
  assert.equal(updated[0].practiced,true);
  assert.equal(updated[1].practiced,false);
  assert.equal(updated[2].current?.id,"dial");
});
