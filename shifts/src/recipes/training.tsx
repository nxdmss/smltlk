import { useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { academyApi } from "../app/api";
import { courseMap, matches, type Academy, type Lesson, type Progress } from "./academy";
import { Practice } from "./practice";
import { KnowledgeCheck } from "./knowledge-check";
import type { Navigation } from "./handbook";
import { initialBook, Lookup } from "./library";
import { FurtherReading } from "./training-links";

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

function Manual({lesson}: {lesson:Lesson}) {
  return <div className="learn-manual">
    <p>{lesson.intro}</p>
    <ol>{lesson.steps.map((step,i) => <li key={i}>
      <span className="list-index" aria-hidden="true">{i+1}.</span><div><h3>{step.title}</h3><p>{step.text}</p></div>
    </li>)}</ol>
    <Practice id={lesson.id}/>
    <section className="learn-practice">
      <h3>Задание на смену</h3><p>{lesson.practice}</p>
    </section>
    <FurtherReading id={lesson.id}/>
  </div>;
}

function Program({levels,open,library}: { levels:Level[]; open:Open; library:()=>void }) {
  const next = levels.find(l => l.current)?.current;
  const practice = levels.find(l => !l.practiced);
  const lessons = levels.flatMap(l => l.nodes.filter(n => n.lesson));
  const finished = lessons.filter(n => n.done).length;
  return <section className="school-program">
    <div className="school-title">
      <h1>Программа обучения</h1>
      {next ? <button className="primary" onClick={() => open(next.id)}>
        {!next.lesson ? "К экзамену" : finished ? "Продолжить" : "Начать обучение"}<ArrowRight/>
      </button> : practice ? <button className="primary" onClick={() => open("demo-"+practice.course.id)}>
        К практике<ArrowRight/>
      </button> : <button className="primary" onClick={library}>К материалам<ArrowRight/></button>}
    </div>
    <div className="school-stats">
      <span>Уроки <b>{finished}/{lessons.length}</b></span>
      <span>Экзамены <b>{levels.filter(l => l.passed).length}/{levels.length}</b></span>
      <span>Практика <b>{levels.filter(l => l.practiced).length}/{levels.length}</b></span>
    </div>
    <ol className="school-list">{levels.map(l => {
      const current = next ? l.current === next : l === practice;
      const done = l.nodes.filter(n => n.lesson && n.done).length;
      return <li key={l.course.id}>
        <button className="school-row" onClick={() => open("level-" + l.course.id)}
          aria-current={current ? "step" : undefined} data-complete={l.practiced}>
          <span className="list-index">{l.index+1}.</span>
          <b className="school-name">{l.course.title}</b>
          <small>{l.practiced ? "Пройдено" : l.passed ? "Осталась практика"
            : l.current && !l.current.lesson ? "К экзамену"
            : done ? done+" из "+l.course.lessons.length : l.course.lessons.length+" уроков"}</small>
          <ChevronRight aria-hidden="true"/>
        </button>
      </li>;
    })}</ol>
  </section>;
}

function LevelPage({level,previous,open,back}: {level:Level; previous?:Level; open:Open; back:()=>void}) {
  const {course,index,nodes,current,passed,practiced,unlocked} = level;
  return <article className="learn-page">
    <div className="recipe-tools"><button onClick={back}><ChevronLeft/>К программе</button></div>
    <div className="learn-heading">
      <p>Раздел {index+1}</p><h1>{course.title}</h1>
    </div>
    <p className="school-goal">{course.goal}</p>
    {!unlocked && previous && <p className="school-notice">Уроки доступны для чтения. Для зачёта сначала сдай экзамен «{previous.course.title}».</p>}
    <ol className="learn-stops">
      {nodes.map(({id, title, done, lesson}, i) => {
        const here = current?.id === id;
        const locked = !done && !here && !lesson;
        return <li key={id}>
          <button className="learn-node" disabled={locked}
            onClick={() => open(id)} aria-current={here ? "step" : undefined}>
            <span className="list-index">{i+1}.</span>
            <b>{title}</b>
            {done ? <small>{lesson ? "Пройдено" : "Сдан"}</small> :
              here ? <small>{lesson ? "Текущий урок" : "Сдать"}</small> :
              locked && <small>После уроков</small>}
            {!locked && <ChevronRight aria-hidden="true"/>}
          </button>
        </li>;
      })}
      <li><button className="learn-node" aria-current={passed && !practiced ? "step" : undefined}
        onClick={() => open("demo-"+course.id)}>
        <span className="list-index">{nodes.length+1}.</span>
        <b>Практика с наставником</b>
        {practiced && <small>Пройдено</small>}<ChevronRight aria-hidden="true"/>
      </button></li>
    </ol>
  </article>;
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
        <button className="primary" onClick={home}>К программе<ArrowRight/></button></> :
      <><p className="school-notice">Отметь, что показал наставнику. Это твоя личная отметка о практике.</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={!checks.every(Boolean) || busy} onClick={save}>
          {busy ? "Сохраняем…" : "Отметить практику"}<Check/>
        </button></>}
  </article>;
}

export function Training(props: Props) {
  const {data,state,change,back,account,update} = props;
  const reading = state.area === "knowledge";
  const levels = courseMap(data);
  const home = () => change(initialBook("training"));
  const open:Open = (id,push=true) => change({...state,id},push);
  const id = state.id;
  if (!id) return reading ? <Knowledge {...props}/> :
    <Program levels={levels} open={open} library={() => change(initialBook("knowledge"))}/>;
  const level = levels.find(l => id === "level-"+l.course.id || id === "demo-"+l.course.id || l.nodes.some(n => n.id===id));
  if (!level) return <button className="secondary" onClick={back}>К программе</button>;
  const {course,index} = level;
  if (id === "level-"+course.id) return <LevelPage {...{level,back,open}} previous={levels[index-1]}/>;
  if (id === "demo-"+course.id) return <Demonstration key={id} {...{level,account,update,back,home}}/>;
  const node = level.nodes.find(n => n.id === id);
  const preview = reading || (!node?.done && level.current !== node);
  if (!node || (preview && !node.lesson))
    return <div className="book-status">Этап пока закрыт.<button className="secondary" onClick={back}>Назад</button></div>;
  const {lesson} = node;
  return <article className="learn-page">
    <div className="recipe-tools">
      <button onClick={back}><ChevronLeft/>{reading ? "К материалам" : "Назад"}</button>
      <button onClick={home}>К программе<ArrowRight/></button>
    </div>
    <div className="learn-heading">
      <p>{course.title}{lesson && " · Урок " + (course.lessons.indexOf(lesson)+1) + " из " + course.lessons.length}</p>
      <h1>{lesson?.title ?? "Экзамен"}</h1>
    </div>
    {preview && !reading && <p className="school-notice">Предпросмотр. Для зачёта пройди предыдущие этапы.</p>}
    <div className="learn-body" key={node.id}>
      {lesson && <Manual lesson={lesson}/>}
      {!preview && <KnowledgeCheck {...{account,course,lesson,update}}
        next={progress => {
          if (!lesson) return open("demo-"+course.id,false);
          const next = courseMap({...data,progress})[index].current;
          if (!next) return back();
          open(next.id,false);
        }}/>}
    </div>
  </article>;
}
