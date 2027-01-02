import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { application } from "../server/app.mjs";
import { courses } from "../server/course.mjs";
import { loadSchedule } from "../server/import.mjs";
import { LOCAL, store } from "../server/store.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "st-academy-"));
  const open = () => store(join(root, "store"), join(root, "backups"));
  let db = open();
  t.after(() => { db.close(); rmSync(root, { recursive: true, force: true }); });
  db.init(loadSchedule(), "701", "702");
  const sign = pin => ({ session: db.login({ pin }, LOCAL).session, origin: LOCAL });
  let manager = sign("701"), staff = sign("702");
  return {
    get db() { return db; },
    get staff() { return staff; },
    employee: (action, data) => db.perform(staff, "academy", { account: "p0", action, ...data }),
    admin: (action, data) => db.perform(manager, "academy", { account: "manager", action, ...data }),
    supplies: (action, data) => db.perform(manager, "supplies", { action, ...data }),
    restart() { db.close(); db = open(); },
    backup: () => join(root, "backups", db.backup()),
    restore(file) { db.restore(file); manager = sign("701"); staff = sign("702"); },
  };
}
const [cash, barista] = courses;
const correctLesson = lesson => ({ id: lesson.id, answer: lesson.check.correct });
const wrong = q => (q.correct + 1) % q.options.length;
const attempt = (course, mistakes = 0) => ({
  id: course.id, answers: course.exam.map((q, i) => i < mistakes ? wrong(q) : q.correct),
});

test("Only staff can open the course, shelf guide and regulations. Answer keys stay private", async t => {
  const { db, staff } = fixture(t);
  const app = application(db);
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  function post(action, session = "") {
    return new Promise((resolve, reject) => {
      request({
        host: "127.0.0.1", port: app.address().port, path: "/api/academy", method: "POST",
        headers: { Host: new URL(LOCAL).host, Origin: LOCAL, "Content-Type": "application/json",
          Cookie: "st-shifts-local=" + session },
      }, async response => {
        let body = "";
        for await (const chunk of response) body += chunk;
        resolve({ status: response.statusCode, headers: response.headers, body });
      }).on("error", reject).end(JSON.stringify({ account: "p0", action }));
    });
  }
  const reads = ["load", "food", "regulations"];
  for (const action of reads) {
    assert.equal((await post(action)).status, 401);
    const response = await post(action, staff.session);
    assert.equal(response.status, 200);
    assert.match(response.headers["cache-control"], /no-store/);
    assert.doesNotMatch(response.body, /"(correct|why)"\s*:/);
    const data = JSON.parse(response.body);
    if (action === "load") {
      assert.deepEqual(data.courses.map(c => c.id), courses.map(c => c.id));
      assert.equal(data.courses.length, 10);
      assert.deepEqual(data.courses[0].lessons[0].check.options, cash.lessons[0].check.options);
    } else if (action === "food") assert.ok(data.cards.length);
    else assert.ok(data.documents.length);
  }
  const sign = async (pin, password) => ({
    session: (await db.passwordLogin({ pin, password }, LOCAL)).session, origin: LOCAL,
  });
  const owner = await sign("701", db.protect());
  const password = "training-fixture";
  await db.setPassword(owner, "buyer-password", { pin: "703", password });
  const buyer = await sign("703", password);
  for (const action of reads)
    assert.throws(() => db.perform(buyer, "academy", { action, account: "buyer" }), { status: 403 });
});

test("Each course opens with an ungraded shift situation and both choices explain the outcome", t => {
  const { employee } = fixture(t);
  const { courses: program, progress } = employee("load");
  for (const { lessons, exam } of program) {
    const scene = lessons[0].scenario;
    assert.ok(scene?.prompt);
    assert.ok(lessons.slice(1).every(l => !l.scenario));
    assert.ok([...lessons.map(l => l.check), ...exam].every(q => q.prompt !== scene.prompt));
    assert.equal(scene.options.length, 2);
    assert.equal(scene.options.filter(option => option.ok).length, 1);
    assert.ok(scene.options.every(option => option.label && option.feedback));
    assert.notEqual(scene.options[0].label, scene.options[1].label);
    assert.notEqual(scene.options[0].feedback, scene.options[1].feedback);
  }
  assert.throws(() => employee("lesson", { id:"case-opening", answer:0 }), { status:400 });
  assert.deepEqual(employee("load").progress, progress);
});

test("Morning opening is published once for both roles, independently of training progress", t => {
  const f = fixture(t);
  const response = f.employee("regulations");
  assert.deepEqual(f.admin("regulations"), response);
  assert.throws(() => f.employee("regulations", { account: "manager" }), { status: 409 });
  const opening = response.documents.filter(doc => doc.id === "morning-opening");
  assert.equal(opening.length, 1);
  const [{ zones, rule, timeline }] = opening;
  assert.deepEqual(timeline.map(step => step.time), ["7:30", "7:50", "8:00"]);
  assert.deepEqual(zones.map(zone => zone.id), ["cashier", "barista"]);
  assert.deepEqual(zones.map(zone => zone.sections.map(s => s.items.length)), [[7,9,1,4,8,3], [5,10,6,3,2]]);
  assert.match(zones[0].sections[4].note, /сообщить об этом управляющему/);
  assert.match(zones[1].sections[2].items[0], /до 7:50/);
  assert.equal(rule.paragraphs.length, 5);
  assert.match(rule.paragraphs[1], /в 8:00 обслуживание гостей начинается с 7:50/);
  f.restart();
  assert.deepEqual(f.employee("regulations"), response);
  assert.deepEqual(f.employee("load").progress, { completed: [], passed: [], practiced: [] });
});

test("Progress is ordered, private and durable. Passing five of six opens the next level. Retries never take credit away", t => {
  const f = fixture(t), run = f.employee;
  const version = f.db.read().version;
  const empty = { completed: [], passed: [], practiced: [] };
  assert.deepEqual(run("load").progress, empty);
  assert.throws(() => run("load", { account: "manager" }), { status: 409 });
  assert.throws(() => run("lesson", correctLesson(cash.lessons[1])), { status: 409 });
  assert.throws(() => run("exam", attempt(cash)), { status: 409 });
  assert.throws(() => run("lesson", { id: "unknown", answer: 0 }), { status: 400 });
  const first = cash.lessons[0];
  for (const answer of [null, 0.1, -1, "1", first.check.options.length])
    assert.throws(() => run("lesson", { id: first.id, answer }), { status: 400 });
  const failed = run("lesson", { id: first.id, answer: wrong(first.check), passed: true });
  assert.deepEqual(failed.progress, empty);
  assert.deepEqual(failed.result, { passed: false, score: 0, feedback: [{ ok: false, why: first.check.why }] });
  for (const course of courses) {
    assert.equal(course.exam.length, 6);
    for (const lesson of course.lessons) {
      const saved = run("lesson", correctLesson(lesson));
      assert.equal(saved.result.passed, true);
      assert.deepEqual(run("lesson", correctLesson(lesson)), saved);
    }
    assert.throws(() => run("exam", { id: course.id, answers: [1] }), { status: 400 });
    const result = run("exam", attempt(course, 2)).result;
    assert.equal(result.passed, false);
    assert.equal(result.score, 4);
    assert.deepEqual(result.feedback.map(item => item.ok), [false, false, true, true, true, true]);
    if (course === cash) assert.throws(() => run("lesson", correctLesson(barista.lessons[0])), { status: 409 });
    const passed = run("exam", attempt(course, 1));
    assert.equal(passed.result.score, 5);
    assert.equal(passed.result.passed, true);
    assert.deepEqual(run("exam", attempt(course, 1)), passed);
    assert.deepEqual(run("exam", attempt(course, 6)).progress, passed.progress);
  }
  f.restart();
  assert.deepEqual(run("load").progress, {
    completed: courses.flatMap(c => c.lessons.map(l => l.id)), passed: courses.map(c => c.id), practiced: [],
  });
  assert.deepEqual(f.admin("load").progress, empty);
  assert.equal(f.db.read().version, version);
});

test("Only the manager can correct food cards, with version checks and no edits carried over to a renamed product", t => {
  const f = fixture(t);
  const version = f.db.read().version;
  const item = { name: "Пирог с яблоками", group: "desserts", unit: "шт" };
  const catalog = f.supplies("edit", { version: f.supplies("catalog").version, change: { id: "", item } });
  const card = f.employee("food").cards.find(c => c.name === item.name);
  assert.equal(card.version, 0);
  const edit = { id: card.id, version: 0, description: "Пробная позиция", ingredients: "Яблоки", shelf: "По маркировке" };
  assert.throws(() => f.employee("edit-food", edit), { status: 403 });
  for (const patch of [{ ingredients: 5 }, { shelf: "x".repeat(181) }, { description: "\u0000" }])
    assert.throws(() => f.admin("edit-food", { ...edit, ...patch }), { status: 400 });
  const result = f.admin("edit-food", edit);
  assert.deepEqual(result.cards.find(c => c.id === card.id), { ...card, ...edit, version: 1 });
  assert.throws(() => f.admin("edit-food", { ...edit, shelf: "" }), { status: 409 });
  f.restart();
  assert.deepEqual(f.employee("food"), result);
  const id = catalog.items.find(i => i.name === item.name).id;
  const name = "Пирог с грушами";
  f.supplies("edit", { version: catalog.version, change: { id, item: { ...item, name } } });
  const fresh = f.employee("food").cards.find(c => c.name === name);
  assert.notEqual(fresh.id, card.id);
  assert.equal(fresh.version, 0);
  assert.notEqual(fresh.ingredients, edit.ingredients);
  assert.throws(() => f.admin("edit-food", { ...edit, version: 1 }), { status: 409 });
  assert.equal(f.db.read().version, version);
});

test("Backup restores food edits and personal progress, including upgrade from a pre-training database", t => {
  const f = fixture(t);
  const regulations = f.admin("regulations");
  const before = f.backup();
  const legacy = new DatabaseSync(before);
  try {
    legacy.exec("DROP TABLE academy_progress; DROP TABLE academy_food; DROP TABLE academy_regulations;");
  } finally { legacy.close(); }
  const card = f.admin("food").cards[0];
  const edits = f.admin("edit-food", { ...card, description: "Уточнённая карточка" });
  const { progress } = f.employee("lesson", correctLesson(cash.lessons[0]));
  const file = f.backup();
  f.admin("edit-food", { ...card, version: 1, description: "Ещё правка" });
  f.employee("lesson", correctLesson(cash.lessons[1]));
  f.restore(file);
  assert.deepEqual(f.admin("food"), edits);
  assert.deepEqual(f.employee("load").progress, progress);
  f.restore(before);
  assert.deepEqual(f.employee("load").progress, { completed: [], passed: [], practiced: [] });
  assert.ok(f.employee("food").cards.length);
  assert.deepEqual(f.employee("regulations"), regulations);
});

test("Each level has original questions, an observable demo and stable, distinct step IDs", () => {
  const ids = new Set(), prompts = new Set();
  for (const c of courses) {
    for (const id of ["level-" + c.id, "exam-" + c.id, "demo-" + c.id, ...c.lessons.map(l => l.id)]) {
      assert(!ids.has(id), id);
      ids.add(id);
    }
    assert.ok(c.title && c.goal && c.demo.task);
    assert.equal(c.demo.criteria.length, 3);
    assert.ok(c.demo.criteria.every(Boolean));
    assert.ok(c.lessons.length >= 5);
    for (const l of c.lessons) {
      assert.ok(l.title && l.intro && l.steps.length >= 3 && l.practice, l.id);
      assert.ok(l.steps.every(s => s.title && s.text));
    }
    for (const q of [...c.lessons.map(l => l.check), ...c.exam]) {
      assert.ok(q.prompt && q.why && !prompts.has(q.prompt), q.prompt);
      prompts.add(q.prompt);
      assert.ok(q.options.length >= 3 && new Set(q.options).size === q.options.length);
      assert.ok(Number.isInteger(q.correct) && q.options[q.correct]);
    }
  }
});

test("Old exams still count. Practice requires the exam and all criteria, is personal and survives restore", t => {
  const f = fixture(t), run = f.employee;
  const demo = { id:"cash", checks:[true,true,true] };
  assert.throws(() => run("practice", demo), {status:409});
  assert.throws(() => run("practice", {...demo, id:"not-a-level"}), {status:400});
  for (const c of [cash,barista]) {
    for (const l of c.lessons) run("lesson",correctLesson(l));
    run("exam",attempt(c));
  }
  assert.equal(run("lesson",correctLesson(courses[2].lessons[0])).result.passed,true);
  for (const checks of [null, [], [true,true], [true,false,true], [1,true,true], [true,true,true,true]]) {
    assert.throws(() => run("practice",{...demo, checks}),{status:400});
  }
  const done = run("practice",demo);
  assert.deepEqual(done.practiced,["cash"]);
  assert.deepEqual(run("practice",demo),done);
  assert.deepEqual(f.admin("load").progress.practiced,[]);
  const copy = f.backup();
  run("practice",{...demo,id:"barista"});
  f.restore(copy);
  assert.deepEqual(f.employee("load").progress,done);
});
