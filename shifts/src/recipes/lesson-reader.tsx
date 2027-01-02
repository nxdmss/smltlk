import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, ArrowRight, Bean, Check, Coffee, Funnel, Gauge, List, ListOrdered, MessagesSquare,
  Milk, ReceiptText, Settings2, Sparkles, SquareStack, UsersRound, type LucideIcon,
} from "lucide-react";
import { lessonPages, type Lesson, type LessonCase } from "./academy";
import { Practice } from "./practice";
import { FurtherReading } from "./training-links";

const subjects: Record<string, LucideIcon> = {
  cash: ReceiptText, barista: Coffee, "station-pro": Settings2, "espresso-pro": Gauge,
  "clean-pro": Sparkles, "sensory-pro": Bean, "milk-pro": Milk, "brew-pro": Funnel,
  "service-pro": ListOrdered, "lead-pro": UsersRound,
};

export function SubjectIcon({course}: {course: string}) {
  const Icon = subjects[course] ?? Coffee;
  return <Icon aria-hidden="true"/>;
}

function ShiftCase({scenario}: {scenario: LessonCase}) {
  const [choice, select] = useState<number>();
  const outcome = choice === undefined ? undefined : scenario.options[choice];
  return <section className="lesson-case">
    <div className="case-scene">
      <h2><MessagesSquare aria-hidden="true"/>На смене</h2>
      <p id="case-question">{scenario.prompt}</p>
    </div>
    <div className="case-options" role="group" aria-labelledby="case-question">
      {scenario.options.map(({label,ok}, i) =>
        <button key={i} aria-pressed={choice === i} data-ok={choice === i ? ok : undefined} onClick={() => select(i)}>
          <span>{"АБ"[i]}</span>{label}
        </button>)}
    </div>
    <div role="status">
      {outcome && <p className="case-feedback" data-ok={outcome.ok}>
        <b>{outcome.ok ? "Верно" : "Попробуй иначе"}</b> {outcome.feedback}
      </p>}
    </div>
  </section>;
}

type Props = {
  lesson: Lesson;
  course: string;
  reading: boolean;
  back: () => void;
  check?: (previous?: ReactNode) => ReactNode;
};

export function LessonReader({lesson,course,reading,back,check}: Props) {
  const [position, move] = useState(0);
  const [expanded, expand] = useState(false);
  const pages = lessonPages(lesson, Boolean(check));
  const index = Math.min(position, pages.length - 1);
  const page = pages[index];
  const next = pages[index+1];
  const full = reading || expanded;
  const content = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const changed = useRef(false);

  useLayoutEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    content.current?.focus({preventScroll:true});
    const nav = navigation.current;
    if (nav && nav.getBoundingClientRect().top < 0) nav.scrollIntoView({block:"start"});
  }, [index]);

  function go(to: number) {
    if (to === index) return;
    changed.current = true;
    move(to);
  }

  const previous = !full && index > 0 && <button className="step-prev" aria-label="Предыдущий шаг" onClick={() => go(index-1)}>
    <ArrowLeft/>
  </button>;
  return <div className={reading ? undefined : "lesson-deck"}>
    {!reading && <div className="lesson-controls" ref={navigation}>
      <div className="lesson-mode-row">
        <b>{expanded ? "Весь урок" : "Шаг " + (index+1) + " из " + pages.length}</b>
        <button className="lesson-mode" onClick={() => expand(!expanded)}>
          {expanded ? <><SquareStack/>По шагам</> : <><List/>Весь урок</>}
        </button>
      </div>
      {!expanded && <div className="step-track" role="group" aria-label="Шаги урока">
        {pages.map(({title},i) =>
          <button key={i} aria-current={index === i ? "step" : undefined} data-behind={i < index}
            aria-label={"Шаг " + (i+1) + ". " + title} title={title} onClick={() => go(i)}/>)}
      </div>}
    </div>}
    <div className={full ? "learn-manual" : "lesson-panel"} ref={content} tabIndex={-1}
      role="group" aria-label={full ? lesson.title : "Шаг " + (index+1) + ". " + page.title}>
      {full ? <>
        <p>{lesson.intro}</p>
        <ol>{lesson.steps.map((step,i) => <li key={i}>
          <span className="list-index" aria-hidden="true">{i+1}.</span><div><h3>{step.title}</h3><p>{step.text}</p></div>
        </li>)}</ol>
      </> : page.kind === "step" && <section key={index} className="lesson-step">
        {index === 0 && <p className="step-intro">{lesson.intro}</p>}
        <div className="step-note">
          <h2><SubjectIcon course={course}/>{page.title}</h2>
          <p>{page.text}</p>
        </div>
      </section>}
      {/* Keep choices, trainer inputs and an in-flight check intact while looking back. */}
      {!reading && lesson.scenario && <div hidden={!full && page.kind !== "case"}>
        <ShiftCase scenario={lesson.scenario}/>
      </div>}
      <div hidden={!full && page.kind !== "practice"}>
        <Practice id={lesson.id}/>
        <section className="learn-practice">
          <h3>Задание на смену</h3><p>{lesson.practice}</p>
        </section>
        <FurtherReading id={lesson.id}/>
      </div>
      {check && <div hidden={!full && page.kind !== "check"}>{check(previous)}</div>}
    </div>
    {!full && page.kind !== "check" && <div className="step-actions">
      {previous}
      {next ? <button className="primary step-next" onClick={() => go(index+1)}>
        {next.kind === "check" ? "К проверке" : next.kind === "practice" ? "К заданию" : "Дальше"}<ArrowRight/>
      </button> : <button className="primary" onClick={back}>Вернуться<ArrowRight/></button>}
    </div>}
  </div>;
}
