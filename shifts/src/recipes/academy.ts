export type FoodGroup = "food" | "desserts" | "cookies" | "fruit" | "bottles";
export type FoodCard = {
  id: string;
  name: string;
  group: FoodGroup;
  version: number;
  description: string;
  ingredients: string;
  shelf: string;
};
export type FoodBook = { cards: FoodCard[] };
export type FoodEdit = Pick<FoodCard, "id" | "version" | "description" | "ingredients" | "shelf">;

export type RegulationZone = {
  id: string;
  title: string;
  sections: { title: string; items: string[]; note?: string }[];
};
export type Regulation = {
  id: string;
  version: number;
  title: string;
  timeline?: { time: string; label: string }[];
  rule?: { title: string; paragraphs: string[] };
  zones: RegulationZone[];
};
export type RegulationBook = { documents: Regulation[] };

export type Question = { prompt: string; options: string[] };
export type LessonCase = {
  prompt: string;
  options: { label:string; feedback:string; ok:boolean }[];
};
export type Lesson = {
  id: string;
  title: string;
  intro: string;
  steps: { title: string; text: string }[];
  scenario?: LessonCase;
  practice: string;
  check: Question;
};
type LessonPage =
  | { kind: "step"; title: string; text: string }
  | { kind: "case" | "practice" | "check"; title: string };

export function lessonPages(lesson: Lesson, withCheck: boolean) {
  const pages: LessonPage[] = lesson.steps.map(step => ({ ...step, kind: "step" }));
  if (lesson.scenario) pages.splice(2, 0, { kind:"case", title:"На смене" });
  pages.push({ kind:"practice", title:"Задание на смену" });
  if (withCheck) pages.push({ kind:"check", title:"Проверка знаний" });
  return pages;
}
export type Course = {
  id: string; title: string; goal: string;
  demo: { task: string; criteria: string[] };
  lessons: Lesson[]; exam: Question[];
};
export type Progress = { completed: string[]; passed: string[]; practiced: string[] };
export type Academy = { courses: Course[]; progress: Progress };
export type Assessment = {
  progress: Progress;
  result: { passed: boolean; score: number; feedback: { ok: boolean; why: string }[] };
};
export type TrainingSubmission = { action: "lesson"; id: string; answer: number }
  | { action: "exam"; id: string; answers: number[] };

export function courseMap({courses, progress}: Academy) {
  let ready = true;
  return courses.map((course, index) => {
    const passed = progress.passed.includes(course.id);
    const unlocked = ready;
    const practiced = passed && progress.practiced.includes(course.id);
    ready = unlocked && passed;
    const stages = course.lessons.map(lesson => ({
      id:lesson.id, title:lesson.title, done:progress.completed.includes(lesson.id), lesson,
    }));
    const nodes = [...stages, {id:"exam-" + course.id, title:"Экзамен", done:passed, lesson:undefined}];
    return { course, index, nodes, passed, practiced, unlocked, current:unlocked && !passed ? nodes.find(node => !node.done) : undefined };
  });
}

// The register and display are separate stops but share one exam and practice.
// Keep the course and lesson IDs (and the server's grading order) intact.
export function courseStops(level: ReturnType<typeof courseMap>[number]) {
  const { course, nodes, current } = level;
  const split = course.id === "cash" ? nodes.findIndex(n => n.lesson?.id === "display") : -1;
  const stop = (id: string, title: string, goal: string, group: typeof nodes) => {
    const hasExam = group.some(n => !n.lesson);
    return {
      ...level, id, title, goal, nodes:group, hasExam,
      current:current && group.includes(current) ? current : undefined,
      complete:hasExam ? level.passed : group.every(n => n.done),
    };
  };
  if (split <= 0) return [stop(course.id, course.title, course.goal, nodes)];
  const register = stop("cash", "Касса", "Прими заказ, проверь оплату и разберись с возвратами.", nodes.slice(0,split));
  const display = stop("cash-display", "Витрина десертов",
    "Проверь маркировку, подготовь витрину и передай смену. В конце — общий экзамен по кассе и витрине.", nodes.slice(split));
  return [register, {...display, unlocked:level.unlocked && register.complete}];
}

// Previewing a stop never changes the next graded node.
export function trainingRoute(data: Academy, selected?: string) {
  const levels = courseMap(data);
  const stops = levels.flatMap(courseStops);
  const active = stops.find(s => s.current) ?? stops.find(s => s.hasExam && !s.practiced);
  const level = stops.find(s => s.id === selected) ?? active ?? stops[stops.length-1];
  const lessons = levels.flatMap(l => l.nodes.filter(n => n.lesson));
  return {
    levels, stops, active, level, lessonCount: lessons.length,
    finished: lessons.filter(l => l.done).length,
    passed: levels.filter(l => l.passed).length,
    practiced: levels.filter(l => l.practiced).length,
  };
}

// Keep searches local, including when a phone is offline after opening the library.
const normalize = (s: string) => s.toLowerCase().replaceAll("ё", "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
export function matches(query: string, ...parts: string[]) {
  const full = normalize(parts.join(" "));
  return normalize(query).split(" ").every(part => full.includes(part));
}
