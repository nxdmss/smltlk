import { useRef } from "react";
import { ArrowRight } from "lucide-react";
import { trainingRoute, type Academy } from "./academy";
import { mapWidth, mapHeight, station, rail } from "./map-path";
import { MapObject, itemFor } from "./map-objects";

type Stop = ReturnType<typeof trainingRoute>["stops"][number];
type Props = {
  data: Academy;
  selected?: string;
  select: (id?: string) => void;
  open: (id: string) => void;
};

const twoDigits = (n: number) => String(n).padStart(2, "0");
function Board({stops,active,selected,choose}: {
  stops: Stop[]; active?: Stop; selected: Stop; choose: (stop: Stop) => void;
}) {
  const buttons = useRef<HTMLDivElement>(null);
  const height = mapHeight(stops.length);
  return <div className="town-board" role="group" aria-label="Карта этапов" ref={buttons}
    style={{aspectRatio:mapWidth+" / "+height}}>
    <svg className="map-rail" viewBox={`0 0 ${mapWidth} ${height}`} aria-hidden="true">
      {stops.slice(0,-1).map((s,i) => <path key={s.id} data-complete={s.complete} d={rail(i)}/>)}
    </svg>
    {stops.map((stop,i) => {
      const {x,y} = station(i);
      const item = itemFor(stop.id);
      const title = twoDigits(i+1)+" · "+stop.title;
      const status = !stop.complete ? "" : stop.hasExam && !stop.practiced ? ", осталась практика" : ", пройдено";
      return <button className="map-level" key={stop.id} style={{left:x/mapWidth*100+"%",top:y/height*100+"%"}}
        aria-label={title+status} title={title} aria-controls="level-panel" data-item={item}
        aria-current={stop===active ? "step" : undefined} aria-pressed={stop===selected} data-passed={stop.complete}
        onClick={() => choose(stop)}
        onKeyDown={event => {
          const delta=({ ArrowLeft:-1, ArrowDown:1, ArrowUp:-1, ArrowRight:1 } as Record<string,number>)[event.key];
          if (!delta) return;
          event.preventDefault();
          const target=stops[i+delta];
          if (!target) return;
          choose(target);
          buttons.current?.querySelectorAll<HTMLButtonElement>(".map-level")[i+delta]?.focus();
        }}>
        <svg viewBox="0 0 80 100" aria-hidden="true">
          <g transform="translate(8 0)"><MapObject item={item}/></g>
          <rect x="21" y="71" width="38" height="26" fill="var(--tile)"/>
          <text x="40" y="90" textAnchor="middle" fill="var(--number)">{twoDigits(i+1)}</text>
        </svg>
      </button>;
    })}
  </div>;
}

export function TrainingMap({data,selected,select,open}:Props) {
  const panel = useRef<HTMLElement>(null);
  const {levels,stops,active,level,lessonCount,finished,passed,practiced} = trainingRoute(data,selected);
  if (!level) return <p className="book-status">Уроков пока нет.</p>;
  const {course,index,nodes,current,unlocked,hasExam} = level;
  const step = stops.indexOf(level);
  const demo = "demo-"+course.id;
  const needsPractice = hasExam && level.passed && !level.practiced;
  const suggested = current?.id ?? (needsPractice ? demo : nodes[0].id);
  const action = needsPractice ? "К практике" : level.complete ? "Повторить" :
    !unlocked ? "Посмотреть урок" : !current?.lesson ? "К экзамену" :
    finished ? "Продолжить" : "Начать обучение";
  const home = active ?? stops[stops.length-1];
  const count = nodes.filter(node => node.lesson).length;
  const done = nodes.filter(node => node.done && node.lesson).length;
  return <section className="school-program">
    <div className="school-title">
      <h1>Карта обучения</h1>
      <span>{active ? <>Уроки <b>{finished} / {lessonCount}</b></> : "Курс пройден"}</span>
    </div>
    <div className="school-map">
      <div className="map-field">
        <Board stops={stops} active={active} selected={level}
          choose={choice => {
            if (level !== choice) return select(choice === home ? undefined : choice.id);
            panel.current?.querySelector<HTMLButtonElement>(".primary")?.focus({preventScroll:true});
            panel.current?.scrollIntoView({block:"nearest",
              behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
          }}/>
        <div className="map-totals">
          <span>Экзамены <b>{passed} / {levels.length}</b></span>
          <span>Практика <b>{practiced} / {levels.length}</b></span>
        </div>
      </div>
      <section id="level-panel" ref={panel} className="level-panel" aria-labelledby="level-title">
        <div className="level-meta">
          <span>Этап {twoDigits(step+1)} / {twoDigits(stops.length)}</span>
          {level !== home ? <button className="map-home" onClick={() => select()}>{active ? "К моему этапу" : "К финалу"}</button>
            : <span>{level.practiced ? "Пройдено" : "Ты здесь"}</span>}
        </div>
        <h2 id="level-title" aria-live="polite" aria-atomic="true">{level.title}</h2>
        <p className="level-goal">{level.goal}</p>
        <button className="primary" onClick={() => open(suggested)}>{action}<ArrowRight/></button>
        {!unlocked && <p className="school-notice">Уроки открыты для чтения. {index === 0
          ? "Для зачёта сначала пройди этап «Касса»."
          : <>Для зачёта сначала сдай экзамен «{levels[index-1].course.title}».</>}</p>}
        <div className="level-caption">Уроки <b>{done} / {count}</b></div>
        <ol className="learn-stops">
          {nodes.map(({id,title,lesson,done},i) => {
            const here=current?.id===id;
            const locked=!done && !here && !lesson;
            return <li key={id}>
              <button className="learn-node" aria-current={here ? "step" : undefined}
                disabled={locked} data-done={done} onClick={() => open(id)}>
                <span>{lesson ? twoDigits(i+1) : "Э"}</span>
                <b>{title}</b>
                {done ? <small>{lesson ? "Пройдено" : "Сдан"}</small> :
                  here ? <small>{lesson ? "Сейчас" : "Сдать"}</small> :
                  locked && <small>После уроков</small>}
              </button>
            </li>;
          })}
          {hasExam && <li><button className="learn-node" aria-current={needsPractice ? "step" : undefined}
            data-done={level.practiced} onClick={() => open(demo)}>
            <span>П</span><b>Практика с наставником</b>
            {level.practiced && <small>Пройдено</small>}
          </button></li>}
        </ol>
      </section>
    </div>
  </section>;
}
