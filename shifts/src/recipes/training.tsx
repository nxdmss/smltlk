import { useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { academyApi } from "../app/api";
import { courseMap, courseStops, matches, type Academy, type Progress } from "./academy";
import { LessonReader } from "./lesson-reader";
import { TrainingMap } from "./training-map";
import { KnowledgeCheck } from "./knowledge-check";
import type { Navigation } from "./handbook";
import { initialBook, Lookup } from "./library";

type Props = Navigation & { data: Academy; update: (progress: Progress) => void };
type Level = ReturnType<typeof courseMap>[number];
type Open = (id: string, push?: boolean) => void;

function Knowledge({data, state, change}: Props) {
  const sections = data.courses.map(course => ({
    ...course,
    lessons:course.lessons.filter(lesson => matches(state.q, course.title, lesson.title, lesson.intro, lesson.practice,
      ...lesson.steps.map(step => step.title + " " + step.text))),
  })).filter(c => c.lessons.length && (!state.level || state.level === c.id));
  return <>
    <div className="school-search">
      <Lookup {...{state,change}} placeholder="Найти тему или инструкцию"/>
      <select aria-label="Раздел программы" value={state.level ?? ""}
        onChange={e => change({...state, level:e.target.value || undefined})}>
        <option value="">Все темы</option>
        {data.courses.map(c => <option value={c.id} key={c.id}>{c.title}</option>)}
      </select>
    </div>
    {!sections.length && <div className="sheet-empty">
      <h2>Ничего не найдено</h2><button onClick={() => change(initialBook("knowledge"))}>Все материалы</button>
    </div>}
    {sections.map(c => <section className="material-section" key={c.id}>
      <h2>{c.title}</h2>
      <ul>{c.lessons.map(l => <li key={l.id}>
        <button className="material-row" onClick={() => change({...state,id:l.id},true)}>
          <span><b>{l.title}</b><small>{l.intro}</small></span>
          <ChevronRight aria-hidden="true"/>
        </button>
      </li>)}</ul>
    </section>)}
  </>;
}

function Demonstration({level,account,update,back,home}: Pick<Props,"account"|"update"|"back"> & {level:Level;home:()=>void}) {
  const {course,passed,practiced} = level;
  const { task, criteria } = course.demo;
  const [checks,tick] = useState<boolean[]>(() => criteria.map(() => practiced));
  const [busy,wait] = useState(false);
  const [error,fail] = useState("");
  async function save() {
    wait(true);fail("");
    try { update(await academyApi.practice(account,course.id,checks)); }
    catch (e) { fail(e instanceof Error && !(e instanceof TypeError) ? e.message : "Проверь соединение и повтори отправку."); }
    finally { wait(false); }
  }
  return <article className="learn-page">
    <div className="recipe-tools"><button onClick={back}><ChevronLeft/>Назад</button></div>
    <div className="learn-heading"><p>{course.title}</p><h1>Практика с наставником</h1></div>
    <p className="school-goal">{task}</p>
    <div className="school-checklist">
      {criteria.map((criterion,i) => <label key={criterion}>
        <input type="checkbox" checked={practiced || checks[i]} disabled={!passed || busy || practiced}
          onChange={() => tick(checks.map((v,j) => i===j ? !v : v))}/>
        {criterion}
      </label>)}
    </div>
    {!passed ? <p className="school-notice">Задание доступно для подготовки. Отметить результат можно после экзамена.</p> :
      practiced ? <><p className="school-notice" role="status">Практика отмечена. Должность и допуск к сменам определяет администратор.</p>
        <button className="primary" onClick={home}>К карте<ArrowRight/></button></> :
      <><p className="school-notice">Отметь, что показал наставнику. Это твоя личная отметка о практике.</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={!checks.every(Boolean) || busy} onClick={save}>
          {busy ? "Сохраняем…" : "Отметить практику"}
        </button></>}
  </article>;
}

export function Training(props: Props) {
  const {data,state,change,back,account,update} = props;
  const reading = state.area === "knowledge";
  const home = () => change(initialBook("training"));
  const open:Open = (id,push=true) => change({...state,id},push);
  const id = state.id;
  if (!id) return reading ? <Knowledge {...props}/> :
    <TrainingMap data={data} selected={state.level} select={level => change({...state,level})} open={open}/>;
  const levels = courseMap(data);
  const level = levels.find(l => id === "demo-"+l.course.id || l.nodes.some(n => n.id===id));
  if (!level) return <button className="secondary" onClick={back}>К карте</button>;
  const {course,index} = level;
  if (id === "demo-"+course.id) return <Demonstration key={id} {...{level,account,update,back,home}}/>;
  const node = level.nodes.find(n => n.id === id);
  const preview = reading || (!node?.done && level.current !== node);
  if (!node || (preview && !node.lesson))
    return <div className="book-status">Этап пока закрыт.<button className="secondary" onClick={back}>Назад</button></div>;
  const {lesson} = node;
  const stop = lesson && !reading ? courseStops(level).find(s => s.nodes.includes(node)) : undefined;
  const lessons = stop?.nodes.flatMap(n => n.lesson ? [n.lesson] : []) ?? course.lessons;
  const check = (previous?: ReactNode) => <KnowledgeCheck {...{account,course,lesson,update,previous}}
    next={progress => {
      if (!lesson) return open("demo-"+course.id,false);
      const next = courseMap({...data,progress})[index].current;
      if (!next) return back();
      open(next.id,false);
    }}/>;
  return <article className="learn-page" data-lesson={lesson && !reading}>
    <div className="recipe-tools">
      <button onClick={back}><ChevronLeft/>{reading ? "К материалам" : "Назад"}</button>
      <button onClick={home}>К карте<ArrowRight/></button>
    </div>
    <div className="learn-heading">
      <p>{stop?.title ?? course.title}{lesson && " · Урок " + (lessons.indexOf(lesson)+1) + " из " + lessons.length}</p>
      <h1>{lesson?.title ?? "Экзамен"}</h1>
    </div>
    {preview && !reading && <p className="school-notice">Предпросмотр. Для зачёта пройди предыдущие этапы.</p>}
    <div className="learn-body" key={node.id}>
      {lesson ? <LessonReader {...{lesson,reading,back}} check={preview ? undefined : check}/> : check()}
    </div>
  </article>;
}
