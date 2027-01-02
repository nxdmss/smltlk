import { useLayoutEffect, useRef, type RefObject } from "react";
import { ArrowRight } from "lucide-react";
import { courseMap, trainingRoute, type Academy } from "./academy";
import { CoffeeTown, Cup } from "./coffee-town";

type Level = ReturnType<typeof courseMap>[number];
type Props = {
  data: Academy;
  selected?: string;
  select: (id?: string) => void;
  open: (id: string) => void;
  markerPosition: RefObject<number | null>;
};

const twoDigits = (n: number) => String(n).padStart(2, "0");
const width = 444;
const height = 460;
const station = (i: number) => ({x: 98 + (3 - Math.abs(3 - i%6))*80, y: 415 - i*40});

function Board({levels,active,selected,choose,markerPosition}: Pick<Props,"markerPosition"> & {
  levels:Level[]; active?:Level; selected:Level; choose:(level:Level)=>void;
}) {
  const extra = Math.max(0,levels.length - 10)*40;
  const marker = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  function point(i:number) {
    const {x,y} = station(i);
    return {left:x/width*100+"%", top:(y+extra)/(height+extra)*100+"%"};
  }

  useLayoutEffect(() => {
    const from = markerPosition.current, to = selected.index;
    markerPosition.current = to;
    const pawn = marker.current;
    if (from == null || from === to || !pawn?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames:Keyframe[] = [];
    const direction = Math.sign(to-from);
    for (let i=from; i!==to; i+=direction) {
      const a = station(i), b = station(i+direction);
      frames.push(point(i), {
        left:(a.x+b.x)/2/width*100+"%",
        top:((a.y+b.y)/2+extra-17)/(height+extra)*100+"%",
      });
    }
    const jump = pawn.animate([...frames,point(to)], {
      duration:Math.min(720,160+Math.abs(to-from)*85), easing:"ease-in-out",
    });
    return () => jump.cancel();
  },[selected.index,extra,markerPosition]);

  return <div className="town-board" role="group" aria-label="Карта уровней" ref={buttons}
    style={{aspectRatio:width+" / "+(height+extra)}}>
    <svg className="town-scene" viewBox={`0 ${-extra} ${width} ${height+extra}`} aria-hidden="true">
      <CoffeeTown/>
      {levels.slice(1).map((level,i) => {
        const a = station(i), b = station(i+1);
        return <g key={level.course.id} transform={`translate(${a.x} ${a.y}) scale(${Math.sign(b.x-a.x)} 1)`}>
          {[46,35,24].map(offset =>
            <g key={offset} transform={`translate(${offset} ${3-offset/2})`}>
              <path d="M-9 -4.5L9 4.5 18 0v5L9 9.5 -9 .5Z" fill={levels[i].passed ? "#33899b" : "var(--curb)"}/>
              <path d="M-9 -4.5L9 4.5 18 0 0 -9Z" fill={levels[i].passed ? "var(--aqua)" : "var(--track)"}/>
            </g>)}
        </g>;
      })}
    </svg>
    {levels.map(level => {
      const i=level.index;
      const title=twoDigits(i+1)+" · "+level.course.title;
      const here=level===selected;
      return <button className="map-level" key={level.course.id} style={point(i)}
        aria-label={title+(level.practiced ? ", пройдено" : level.passed ? ", осталась практика" : "")}
        aria-controls="level-panel" aria-current={level===active ? "step" : undefined}
        aria-pressed={here} data-passed={level.passed} title={title}
        onClick={() => choose(level)}
        onKeyDown={event => {
          const delta=({ ArrowLeft:-1, ArrowDown:-1, ArrowUp:1, ArrowRight:1 } as Record<string,number>)[event.key];
          if (!delta) return;
          event.preventDefault();
          const target=levels[i+delta];
          if (!target) return;
          choose(target);
          buttons.current?.querySelectorAll<HTMLButtonElement>(".map-level")[i+delta]?.focus();
        }}>
        <svg viewBox="-54 -36 108 72" aria-hidden="true">
          <path d="M-45 14L0 -9 52 15 7 36Z" fill="var(--map-shadow)"/>
          <g className="town-tile">
            <path d="M-48 0L0 24V34L-48 10Z" fill="var(--tile-w)"/>
            <path d="M48 0L0 24V34L48 10Z" fill="var(--tile-e)"/>
            <path className="tile-top" d="M-48 0L0 -24 48 0 0 24Z" fill="var(--tile)"/>
            <text x={here ? 14 : 0} y={here ? 9 : 6.5} textAnchor="middle" fill="var(--tile-text)">{twoDigits(i+1)}</text>
          </g>
        </svg>
      </button>;
    })}
    <div className="town-marker" ref={marker} style={point(selected.index)}><Cup/></div>
  </div>;
}

export function TrainingMap({data,selected,select,open,markerPosition}:Props) {
  const panel = useRef<HTMLElement>(null);
  const {levels,active,level,lessonCount,finished,passed,practiced} = trainingRoute(data,selected);
  if (!level) return <p className="book-status">Уроков пока нет.</p>;
  const {course,index,nodes,current,unlocked} = level;
  const demo = "demo-"+course.id;
  const suggested = current?.id ?? (level.passed && !level.practiced ? demo : nodes[0].id);
  const action = level.practiced ? "Повторить" : level.passed ? "К практике" : !unlocked ? "Посмотреть урок" :
    !current?.lesson ? "К экзамену" : finished ? "Продолжить" : "Начать обучение";
  const home = active ?? levels[levels.length-1];
  const count = course.lessons.length;
  const done = nodes.filter(node => node.done && node.lesson).length;
  return <section className="school-program">
    <div className="school-title">
      <h1>Карта обучения</h1>
      <span>{active ? <>Уроки <b>{finished} / {lessonCount}</b></> : "Курс пройден"}</span>
    </div>
    <div className="school-map">
      <div className="map-field">
        <Board levels={levels} active={active} selected={level} markerPosition={markerPosition}
          choose={choice => {
            if (level !== choice) return select(choice === home ? undefined : choice.course.id);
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
          <span>Уровень {twoDigits(index+1)} / {twoDigits(levels.length)}</span>
          {level !== home ? <button className="map-home" onClick={() => select()}>{active ? "К моему уровню" : "К финалу"}</button>
            : <span>{level.practiced ? "Пройдено" : "Ты здесь"}</span>}
        </div>
        <h2 id="level-title" aria-live="polite" aria-atomic="true">{course.title}</h2>
        <p className="level-goal">{course.goal}</p>
        <button className="primary" onClick={() => open(suggested)}>{action}<ArrowRight/></button>
        {!unlocked && <p className="school-notice">Уроки открыты для чтения. Для зачёта сначала сдай экзамен «{levels[index-1].course.title}».</p>}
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
          <li><button className="learn-node" aria-current={level.passed && !level.practiced ? "step" : undefined}
            data-done={level.practiced} onClick={() => open(demo)}>
            <span>П</span><b>Практика с наставником</b>
            {level.practiced && <small>Пройдено</small>}
          </button></li>
        </ol>
      </section>
    </div>
  </section>;
}
