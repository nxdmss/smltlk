import { useState } from "react";
import {
  ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Flag, LockKeyhole, NotebookPen, Trophy,
} from "lucide-react";
import { academyApi } from "../app/api";
import { courseMap, matches, type Academy, type Lesson, type Progress } from "./academy";
import { Practice } from "./practice";
import { CourseArt } from "./course-art";
import { KnowledgeCheck } from "./knowledge-check";
import type { Navigation } from "./handbook";
import { initialBook, Lookup } from "./library";
import { FurtherReading } from "./training-links";

type Props = Navigation & { data: Academy; update: (progress: Progress) => void };
type Level = ReturnType<typeof courseMap>[number];
type Open = (id: string, push?: boolean) => void;

const focusNames:Record<string,string> = {
  cash:"оплата и витрина", barista:"первые напитки", "station-pro":"доза и пролив",
  "espresso-pro":"баланс вкуса", "clean-pro":"мойка станции", "sensory-pro":"дегустация",
  "milk-pro":"от сердца до розетты", "brew-pro":"V60 и партия фильтра",
  "service-pro":"поток заказов", "lead-pro":"ведение смены",
};
function palette(index:number) {
  return ["classic","cold","classic","cold","new","sweet","new","cold","classic","new"][index] ?? "cold";
}

function Knowledge({data, state, change}: Props) {
  const sections = data.courses.map((course,index) => ({
    ...course, index,
    lessons:course.lessons.filter(lesson => matches(state.q, course.title, lesson.title, lesson.intro, lesson.practice,
      ...lesson.steps.map(step => step.title + " " + step.text))),
  })).filter(c => c.lessons.length && (!state.level || state.level === c.id));
  return <>
    <div className="school-search">
      <Lookup {...{state,change}} placeholder="Найти тему или инструкцию"/>
      <select aria-label="Раздел библиотеки" value={state.level ?? ""}
        onChange={e => change({...state, level:e.target.value || undefined})}>
        <option value="">Все темы</option>
        {data.courses.map(c => <option value={c.id} key={c.id}>{c.title}</option>)}
      </select>
    </div>
    {!sections.length && <div className="sheet-empty">
      <h2>Ничего не найдено</h2><button onClick={() => change(initialBook("knowledge"))}>Все материалы</button>
    </div>}
    {sections.map(c => <section className="menu-sheet" key={c.id} data-group={palette(c.index)}>
      <h2>{c.title}</h2>
      <div className="recipe-grid">{c.lessons.map(l =>
        <button className="menu-cell" key={l.id} onClick={() => change({...state,id:l.id},true)}>
          <span className="cell-caption"><span>{l.title}</span></span>
          <span className="cell-recipe">{l.intro}</span>
        </button>
      )}</div>
    </section>)}
  </>;
}

function Manual({lesson}: {lesson:Lesson}) {
  return <div className="learn-manual">
    <p>{lesson.intro}</p>
    <ol>{lesson.steps.map((step,i) => <li key={i}>
      <span aria-hidden="true">{i+1}</span><div><h3>{step.title}</h3><p>{step.text}</p></div>
    </li>)}</ol>
    <Practice id={lesson.id}/>
    <section className="learn-practice">
      <h3><NotebookPen/>На смене</h3><p>{lesson.practice}</p>
    </section>
    <FurtherReading id={lesson.id}/>
  </div>;
}

function Route({levels,open,library}: { levels:Level[]; open:Open; library:()=>void }) {
  const next = levels.find(l => l.current);
  const review = levels.find(l => !l.practiced);
  const focus = next ?? review;
  const level = focus ?? levels[levels.length-1];
  const lessons = levels.flatMap(l => l.nodes.filter(n => n.lesson));
  const tests = levels.filter(l => l.passed).length;
  const demos = levels.filter(l => l.practiced).length;
  return <>
    <div className="learn-cover" data-group={palette(level.index)}>
      <div className="learn-summary">
        <p>{next ? "Уровень " + (level.index + 1) + " из " + levels.length : review ? "Практика с наставником" : "Все уровни пройдены"}</p>
        <h1>{focus ? level.course.title : "Курс завершён"}</h1>
        {next?.current ? <button className="learn-start" onClick={() => open(next.current!.id)}>
          {!next.current.lesson ? "К экзамену" : !level.index && !level.nodes[0].done ? "Начать обучение" : "Продолжить"}<ArrowRight/>
        </button> : review ? <button className="learn-start" onClick={() => open("demo-"+review.course.id)}>К практике<ArrowRight/></button>
          : <button className="learn-start" onClick={library}><BookOpen/>К материалам</button>}
      </div>
      <CourseArt course={level.course.id}/>
    </div>
    <div className="school-stats">
      <span>Уроки <b>{lessons.filter(n => n.done).length}/{lessons.length}</b></span>
      <span>Экзамены <b>{tests}/{levels.length}</b></span>
      <span>Практика <b>{demos}/{levels.length}</b></span>
    </div>
    <div className="school-title"><h2>Карта обучения</h2><Trophy aria-hidden="true"/></div>
    <ol className="school-map">{levels.map(l => {
      const current = focus === l;
      const done = l.nodes.filter(n => n.lesson && n.done).length;
      return <li key={l.course.id} data-group={palette(l.index)}>
        <button className="school-row" onClick={() => open("level-" + l.course.id)}
          aria-current={current ? "step" : undefined} data-complete={l.practiced}>
          <span className="school-number">{l.practiced ? <Check/> : String(l.index+1).padStart(2,"0")}</span>
          <span className="school-name"><b>{l.course.title}</b><small>
            {l.practiced ? "Пройдено" : l.passed ? "Теория сдана · к практике"
              : l.current && !l.current.lesson ? "Можно сдавать экзамен"
              : l.unlocked ? "Уроки · "+done+" из "+l.course.lessons.length
              : l.course.lessons.length+" уроков · "+focusNames[l.course.id]}
          </small></span>
          {current ? <ArrowRight/> : <ChevronRight/>}
        </button>
      </li>;
    })}</ol>
  </>;
}

function LevelPage({level,previous,open,back}: {level:Level; previous?:Level; open:Open; back:()=>void}) {
  const {course,index,nodes,current,passed,practiced,unlocked} = level;
  return <article className="learn-page" data-group={palette(index)}>
    <div className="recipe-tools"><button onClick={back}><ChevronLeft/>К карте</button></div>
    <div className="recipe-heading">
      <p>Уровень {index+1}</p><h1>{course.title}</h1>
    </div>
    <p className="school-goal">{course.goal}</p>
    {!unlocked && previous && <p className="school-notice">Уроки можно читать уже сейчас. Для зачёта сначала сдай экзамен «{previous.course.title}».</p>}
    <div className="level-track" aria-hidden="true">{nodes.map(n => <i key={n.id} data-done={n.done}/>)}
      <i data-done={practiced}/></div>
    <ol className="learn-stops">
      {nodes.map(({id, title, done, lesson}, i) => {
        const here = current?.id === id;
        const preview = !done && !here;
        return <li key={id}>
          <button className="learn-node" disabled={preview && !lesson}
            onClick={() => open(id)} data-done={done} aria-current={here ? "step" : undefined}>
            <span>{done ? <Check/> : lesson ? String(i+1).padStart(2,"0") : <Flag/>}</span>
            <b>{title}</b>
            {preview ? lesson ? <BookOpen aria-label="Для чтения"/> : <LockKeyhole aria-label="Закрыто"/> : <ArrowRight/>}
          </button>
        </li>;
      })}
      <li><button className="learn-node" data-done={practiced} aria-current={passed && !practiced ? "step" : undefined}
        onClick={() => open("demo-"+course.id)}>
        <span>{practiced ? <Check/> : <NotebookPen/>}</span><b>Практика с наставником</b><ArrowRight/>
      </button></li>
    </ol>
  </article>;
}

function Demonstration({level,account,update,back,home}: Pick<Props,"account"|"update"|"back"> & {level:Level;home:()=>void}) {
  const {course,passed,practiced,index} = level;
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
  return <article className="learn-page" data-group={palette(index)}>
    <div className="recipe-tools"><button onClick={back}><ChevronLeft/>Назад</button></div>
    <div className="recipe-heading"><p>{course.title}</p><h1>Практика с наставником</h1></div>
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
    <Route levels={levels} open={open} library={() => change(initialBook("knowledge"))}/>;
  const level = levels.find(l => id === "level-"+l.course.id || id === "demo-"+l.course.id || l.nodes.some(n => n.id===id));
  if (!level) return <button className="secondary" onClick={back}>К карте</button>;
  const {course,index} = level;
  if (id === "level-"+course.id) return <LevelPage {...{level,back,open}} previous={levels[index-1]}/>;
  if (id === "demo-"+course.id) return <Demonstration key={id} {...{level,account,update,back,home}}/>;
  const node = level.nodes.find(n => n.id === id);
  const preview = reading || (!node?.done && level.current !== node);
  if (!node || (preview && !node.lesson))
    return <div className="book-status">Этап пока закрыт.<button className="secondary" onClick={back}>Назад</button></div>;
  const {lesson} = node;
  return <article className={"learn-page" + (!preview && lesson ? " with-check" : "")} data-group={palette(index)}>
    <div className="recipe-tools">
      <button onClick={back}><ChevronLeft/>{reading ? "К библиотеке" : "Назад"}</button>
      <button onClick={home}>{reading ? "Карта обучения" : "К карте"}<ArrowRight/></button>
    </div>
    <div className="recipe-heading">
      <p>{course.title}{lesson && " · Урок " + (course.lessons.indexOf(lesson)+1) + " из " + course.lessons.length}</p>
      <h1>{lesson?.title ?? "Экзамен"}</h1>
    </div>
    {preview && !reading && <p className="school-notice">Предпросмотр. Для зачёта пройди предыдущие этапы.</p>}
    <div className="learn-body">
      {lesson && <Manual key={lesson.id} lesson={lesson}/>}
      {!preview && <KnowledgeCheck key={node.id} {...{account,course,lesson,update}}
        next={progress => {
          if (!lesson) return open("demo-"+course.id,false);
          const next = courseMap({...data,progress})[index].current;
          if (!next) return back();
          open(next.id,false);
        }}/>}
    </div>
  </article>;
}
