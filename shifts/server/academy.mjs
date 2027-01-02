import { courses } from "./course.mjs";
import { lessonCases } from "./lesson-cases.mjs";
import { foodCards } from "./food.mjs";
import { regulations } from "./regulations.mjs";

// Reading is open to the team. Only the server sees the answer key and decides
// which lesson or exam can count towards a person's progress.
const question = ({ prompt, options }) => ({ prompt, options });
const library = courses.map(({ id, title, goal, demo, lessons, exam }) => ({
  id, title, goal, demo,
  // Practice scenarios have local feedback and never enter the graded route.
  lessons: lessons.map(lesson => ({ ...lesson, scenario: lessonCases[lesson.id], check: question(lesson.check) })),
  exam: exam.map(question),
}));
const route = courses.flatMap(course => [
  ...course.lessons.map(lesson => ({ action: "lesson", id: lesson.id, questions: [lesson.check] })),
  { action: "exam", id: course.id, questions: course.exam },
]);

export function academy(db, check, catalog) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_progress (
      uid TEXT NOT NULL REFERENCES accounts(uid) ON DELETE CASCADE,
      action TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(uid, action, id)
    );
    CREATE TABLE IF NOT EXISTS academy_food (
      id TEXT PRIMARY KEY, version INTEGER NOT NULL,
      description TEXT NOT NULL, ingredients TEXT NOT NULL, shelf TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_regulations (
      id TEXT PRIMARY KEY, version INTEGER NOT NULL, content TEXT NOT NULL
    );
  `);
  // Published documents stay current even when restoring an older staff backup.
  const publish = db.prepare(`
    INSERT INTO academy_regulations(id,version,content) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET version=excluded.version, content=excluded.content
      WHERE excluded.version > academy_regulations.version
  `);
  for (const { id, version, ...content } of regulations)
    publish.run(id, version, JSON.stringify(content));
  const documents = db.prepare("SELECT id,version,content FROM academy_regulations ORDER BY id");
  const rows = db.prepare("SELECT action,id FROM academy_progress WHERE uid=?");
  const mark = db.prepare("INSERT OR IGNORE INTO academy_progress(uid,action,id) VALUES(?,?,?)");
  function progress(uid) {
    const saved = rows.all(uid);
    const completed = [], passed = [];
    for (const { action, id } of route) {
      if (saved.some(item => item.action === action && item.id === id))
        (action === "lesson" ? completed : passed).push(id);
    }
    const practiced = passed.filter(id => saved.some(row => row.action === "practice" && row.id === id));
    return { completed, passed, practiced };
  }

  function grade(uid, body) {
    const { action, id } = body;
    const index = route.findIndex(step => step.action === action && step.id === id);
    check(index >= 0, 400, "Задание не найдено.");
    const { completed, passed } = progress(uid);
    check(route.slice(0, index).every(step =>
      (step.action === "lesson" ? completed : passed).includes(step.id)),
    409, "Сначала пройдите предыдущие этапы обучения.");
    const { questions } = route[index];
    const answers = action === "lesson" ? [body.answer] : body.answers;
    check(Array.isArray(answers) && answers.length === questions.length, 400, "Ответьте на все вопросы.");
    const feedback = questions.map(({ options, correct, why }, i) => {
      const answer = answers[i];
      check(Number.isInteger(answer) && answer >= 0 && answer < options.length, 400, "Выберите вариант ответа.");
      return { ok: answer === correct, why };
    });
    const score = feedback.filter(item => item.ok).length;
    const success = action === "lesson" ? score === 1 : score >= 5;
    if (success) mark.run(uid, action, id);
    return { progress: progress(uid), result: { passed: success, score, feedback } };
  }

  // A product rename gets a new catalogue ID. Never match administrator edits
  // by row number or the position of a product in a display group.
  function food() {
    const edits = new Map(db.prepare("SELECT * FROM academy_food").all().map(row => [row.id, row]));
    return { cards: foodCards(catalog().items).map(card => ({ ...card, version: 0, ...edits.get(card.id) })) };
  }
  function field(text, limit) {
    check(typeof text === "string" && text.length <= limit && text.isWellFormed() &&
      !/[\x00-\x08\x0B\x0C\x0E-\x1F]/u.test(text), 400, "Проверьте текст в карточке товара.");
    return text.trim();
  }
  function editFood(body) {
    const card = food().cards.find(item => item.id === body.id);
    check(card && card.version === body.version, 409, "Карточка изменилась. Обновите список товаров.");
    db.prepare(`
      INSERT INTO academy_food(id,version,description,ingredients,shelf) VALUES(?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET version=excluded.version,description=excluded.description,
        ingredients=excluded.ingredients,shelf=excluded.shelf
    `).run(card.id, card.version + 1, field(body.description, 1200), field(body.ingredients, 1200),
      field(body.shelf, 180));
    return food();
  }
  function handle(uid, body) {
    check(body.account === uid, 409, "Аккаунт изменился. Откройте приложение заново.");
    if (body.action === "load") return { courses: library, progress: progress(uid) };
    if (body.action === "regulations") {
      return { documents: documents.all().map(({ id, version, content }) => ({ id, version, ...JSON.parse(content) })) };
    }
    // Self-reported practical work is separate from tests and staffing permissions.
    if (body.action === "practice") {
      const course = courses.find(c => c.id === body.id);
      check(course, 400, "Уровень не найден.");
      check(progress(uid).passed.includes(course.id), 409, "Сначала сдай экзамен этого уровня.");
      check(Array.isArray(body.checks) && body.checks.length === course.demo.criteria.length &&
        body.checks.every(value => value === true), 400, "Проверь все пункты вместе с наставником.");
      mark.run(uid, "practice", course.id);
      return progress(uid);
    }
    if (body.action === "food") return food();
    if (body.action === "edit-food") {
      check(uid === "manager", 403, "Только для администратора.");
      return editFood(body);
    }
    return grade(uid, body);
  }

  function restore(copy) {
    // Account replacement has already cleared progress via ON DELETE CASCADE.
    const has = copy.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
    if (has.get("academy_progress")) {
      for (const row of copy.prepare("SELECT * FROM academy_progress").iterate())
        mark.run(row.uid, row.action, row.id);
    }
    if (has.get("academy_food")) {
      db.exec("DELETE FROM academy_food");
      const insert = db.prepare("INSERT INTO academy_food(id,version,description,ingredients,shelf) VALUES(?,?,?,?,?)");
      for (const row of copy.prepare("SELECT * FROM academy_food").iterate())
        insert.run(row.id, row.version, row.description, row.ingredients, row.shelf);
    }
  }

  return { handle, restore };
}
