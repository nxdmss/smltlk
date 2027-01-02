import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw, X } from "lucide-react";
import { academyApi } from "../app/api";
import type { Assessment, Course, Lesson, Progress } from "./academy";

type Props = {
  account: string;
  course: Course;
  lesson?: Lesson;
  previous?: ReactNode;
  update: (progress: Progress) => void;
  next: (progress: Progress) => void;
};

export function KnowledgeCheck({account,course,lesson,update,next,previous}: Props) {
  const questions = lesson ? [lesson.check] : course.exam;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState("");
  const [graded,setGraded] = useState<Assessment>();
  const root = useRef<HTMLElement>(null);
  const touched = useRef(false);
  const question = questions[index];
  const last = index === questions.length - 1;
  useLayoutEffect(() => {
    if (!touched.current) return;
    root.current?.focus({preventScroll:true});
    root.current?.scrollIntoView({block:"nearest"});
  }, [index,graded]);
  async function check() {
    if (busy || answers[index] == null) return;
    touched.current = true;
    if (!last) return setIndex(index+1);
    setBusy(true);
    setError("");
    try {
      const result = await academyApi.submit(account, lesson ?
        {action:"lesson",id:lesson.id,answer:answers[0]} :
        {action:"exam",id:course.id,answers});
      update(result.progress);
      setGraded(result);
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Проверьте соединение и отправьте ответы ещё раз.");
    } finally { setBusy(false); }
  }
  function repeat() {
    setIndex(0);
    setGraded(undefined);
    setAnswers([]);
  }
  const result = graded?.result;
  return <section className="learn-check" ref={root} tabIndex={-1} aria-label={lesson ? "Проверка знаний" : "Экзамен"}>
    {result && graded ? <>
      <div className="check-result" data-passed={result.passed} role="status">
        <h2>{result.passed && <Check aria-hidden="true"/>}{lesson ? result.passed ? "Урок пройден" : "Ответ неверный" :
          result.passed ? "Экзамен сдан" : "Экзамен не сдан"}</h2>
        {lesson ? <p>{result.feedback[0].why}</p> : <>
          <p>Верных ответов — {result.score} из {questions.length}.</p>
          <p>{result.passed ? "Покажи навыки наставнику и отметь выполнение задания." : "Для зачёта нужно 5. Посмотри разбор и повтори попытку."}</p>
        </>}
      </div>
      <div className="check-actions">
        {previous}
        {result.passed ?
          <button className="primary learn-next" onClick={() => next(graded.progress)}>
            {lesson ? "Дальше" : "К практике"}<ArrowRight/>
          </button> :
          <button className="primary exam-repeat" onClick={repeat}><RotateCcw/>{lesson ? "Ответить снова" : "Пересдать экзамен"}</button>}
      </div>
      {!lesson && <div className="exam-review">
        <h3>Разбор ответов</h3>
        {result.feedback.map(({ok,why},i) =>
          <details key={i} open={!ok}>
            <summary>{ok ? <Check aria-label="Верно"/> : <X aria-label="Ошибка"/>}{questions[i].prompt}</summary>
            <p>Твой ответ — {questions[i].options[answers[i]]}</p>
            <p>{why}</p>
          </details>)}
      </div>}
    </> : <>
      {!lesson && <><div className="exam-head">
          <b>Вопрос {index + 1} из {questions.length}</b>
          <span>Для зачёта — 5 из {questions.length}</span>
      </div>
      <div className="exam-track" aria-hidden="true">
        {questions.map((_,i) => <span key={i} data-answered={answers[i] != null} data-current={i===index}/>)}
      </div></>}
      {lesson && <p className="check-caption">Проверка знаний</p>}
      <h2 aria-live="polite" id="learn-question">{question.prompt}</h2>
      <div className="answer-list" role="group" aria-labelledby="learn-question">
        {question.options.map((option,i) =>
          <button key={i} disabled={busy} aria-pressed={answers[index]===i} onClick={() => {
            const values = answers.slice();
            values[index] = i;
            setAnswers(values);
          }}><span>{"АБВГ"[i]}.</span>{option}{answers[index]===i && <Check aria-hidden="true"/>}</button>)}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="check-actions">
        {previous}
        {index > 0 && <button className="secondary" disabled={busy} onClick={() => setIndex(index-1)} aria-label="Предыдущий вопрос"><ArrowLeft/></button>}
        <button className="primary check-action" disabled={busy || answers[index] == null} onClick={check}>
          {busy ? "Проверяем…" : !last ? "Следующий вопрос" : lesson ? "Проверить" : "Завершить экзамен"}<ArrowRight/>
        </button>
      </div>
    </>}
  </section>;
}
