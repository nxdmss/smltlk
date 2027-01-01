import {
  ArrowRight, BadgeCheck, BookOpen, Check, ChevronLeft, Flag, LockKeyhole, NotebookPen,
} from "lucide-react";
import { courseMap, matches, type Academy, type Course, type Lesson, type Progress } from "./academy";
import { Practice } from "./practice";
import { CourseArt } from "./course-art";
import { KnowledgeCheck } from "./knowledge-check";
import type { Navigation } from "./handbook";
import { initialBook, Lookup } from "./library";

type Props = Navigation & { data: Academy; update: (progress: Progress) => void };

function Knowledge({data, state, change}: Props) {
  const sections = data.courses.map(course => ({
    ...course,
    lessons:course.lessons.filter(lesson => matches(state.q, course.title, lesson.title, lesson.intro, lesson.practice,
      ...lesson.steps.map(step => step.title + " " + step.text))),
  })).filter(c => c.lessons.length);
  return <>
    <Lookup {...{state,change}} placeholder="Найти тему или инструкцию"/>
    {!sections.length && <div className="sheet-empty">
      <h2>Ничего не найдено</h2><button onClick={() => change(initialBook("knowledge"))}>Все материалы</button>
    </div>}
    {sections.map(c => <section className="menu-sheet" key={c.id} data-group={c.id === "cash" ? "classic" : "cold"}>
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
  </div>;
}

function Route({data,state,change}: Props) {
  const levels = courseMap(data);
  const next = levels.find(level => level.current);
  const level = next ?? levels[levels.length-1];
  const {course,nodes,current,index} = level;
  const count = nodes.filter(node => node.done).length;
  function open(id:string) { change({...state,id},true); }
  return <>
    <div className="learn-cover" data-group={index ? "cold" : "classic"}>
      <div className="learn-summary">
        <p>{next ? "Уровень " + (index + 1) + " из " + levels.length : "Все уровни пройдены"}</p>
        <h1>{next ? course.title : "Курс завершён"}</h1>
        {current ? <button className="learn-start" onClick={() => open(current.id)}>
          {!current.lesson ? "К экзамену" : !index && !count ? "Начать обучение" : "Продолжить"}<ArrowRight/>
        </button> : <button className="learn-start" onClick={() => change(initialBook("knowledge"))}><BookOpen/>К материалам</button>}
      </div>
      <CourseArt cash={index === 0}/>
    </div>
    <div className="learn-route">
      {levels.map(({course, nodes, current, index, passed}) => {
        const done = nodes.filter(node => node.done).length;
        return <section key={course.id} data-group={index ? "cold" : "classic"}>
          <div className="level-head">
            <h2>{course.title}</h2>
            <span>{passed ? <><BadgeCheck/>Пройдено</> : current ? done + " из " + nodes.length : <><LockKeyhole/>После экзамена</>}</span>
          </div>
          <div className="level-track" aria-hidden="true">{nodes.map(n => <i key={n.id} data-done={n.done}/>)}</div>
          <ol className="learn-stops">
            {nodes.map(({id, title, done, lesson}, i) => {
              const here = current?.id === id;
              return <li key={id}>
                <button className="learn-node" disabled={!done && !here}
                  onClick={() => open(id)} data-done={done} aria-current={here ? "step" : undefined}
                  aria-label={title + (lesson ? "" : " · " + course.title) + (done ? ", пройдено" : "")}>
                  <span>{done ? <Check/> : lesson ? String(i+1).padStart(2,"0") : <Flag/>}</span>
                  <b>{title}</b>
                  {here ? <ArrowRight/> : !done ? <LockKeyhole/> : null}
                </button>
              </li>;
            })}
          </ol>
        </section>;
      })}
    </div>
  </>;
}

function LessonHeading({course,lesson,reading}:{course:Course;lesson?:Lesson;reading:boolean}) {
  return <div className="recipe-heading">
    <p>{course.title}{lesson && !reading && " · Урок " + (course.lessons.indexOf(lesson)+1) + " из " + course.lessons.length}</p>
    <h1>{lesson?.title ?? "Экзамен"}</h1>
  </div>;
}

export function Training(props: Props) {
  const {data,state,change,back,account,update} = props;
  const reading = state.area === "knowledge";
  if (!state.id) return reading ? <Knowledge {...props}/> : <Route {...props}/>;
  const levels = courseMap(data);
  const level = levels.find(l => l.nodes.some(node => node.id === state.id));
  const node = level?.nodes.find(n => n.id === state.id);
  if (!level || !node || (reading ? !node.lesson : !node.done && level.current !== node))
    return <div className="book-status">Этап пока закрыт.<button className="secondary" onClick={back}>Назад</button></div>;
  const {lesson} = node;
  const {course} = level;
  return <article className={"learn-page" + (!reading && lesson ? " with-check" : "")} data-group={level.index ? "cold" : "classic"}>
    <div className="recipe-tools">
      <button onClick={back}><ChevronLeft/>{reading ? "К библиотеке" : "К карте"}</button>
      {reading && <button onClick={() => change(initialBook("training"))}>Карта обучения<ArrowRight/></button>}
    </div>
    <LessonHeading {...{course,lesson,reading}}/>
    <div className="learn-body">
      {lesson && <Manual lesson={lesson}/>}
      {!reading && <KnowledgeCheck key={node.id} {...{account,course,lesson,update,back}}
        final={level.index === levels.length - 1}
        next={progress => {
          const next = courseMap({...data,progress}).find(l => l.current)?.current;
          if (!next) return back();
          change({...state,id:next.id});
        }}/>}
    </div>
  </article>;
}
