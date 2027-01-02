import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowRight } from "lucide-react";
import { courseMap, trainingRoute, type Academy } from "./academy";
import { alongTrail, station, locationOnMap, extraHeight, mapHeight, mapWidth } from "./map-path";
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
function Board({levels,active,selected,choose,markerPosition}: Pick<Props,"markerPosition"> & {
  levels:Level[]; active?:Level; selected:Level; choose:(level:Level)=>void;
}) {
  const extra = extraHeight(levels.length);
  const [night,setNight] = useState(() => document.documentElement.dataset.theme === "dark");
  const [play,setPlay] = useState<"cat"|"duck">();
  const timer = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const sync = new MutationObserver(() => setNight(root.dataset.theme === "dark"));
    sync.observe(root,{attributes:true,attributeFilter:["data-theme"]});
    return () => {sync.disconnect();window.clearTimeout(timer.current);};
  },[]);
  function greet(who:"cat"|"duck") {
    window.clearTimeout(timer.current);
    setPlay(who);
    timer.current=window.setTimeout(() => setPlay(undefined),2600);
  }
  const marker = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  function point(i:number) {
    return locationOnMap(station(i),extra);
  }

  useLayoutEffect(() => {
    const from = markerPosition.current, to = selected.index;
    markerPosition.current = to;
    const pawn = marker.current;
    if (from == null || from === to || !pawn?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames:Keyframe[] = [];
    const direction = Math.sign(to-from);
    for (let i=from; i!==to; i+=direction) {
      for(let step=0;step<8;step++){
        const t=step/8;
        const pos=direction>0 ? alongTrail(i,t) : alongTrail(i-1,1-t);
        frames.push(locationOnMap({...pos,y:pos.y-3*Math.abs(Math.sin(t*Math.PI*2))},extra));
      }
    }
    const jump = pawn.animate([...frames,point(to)], {
      duration:Math.min(1050,200+Math.abs(to-from)*115), easing:"ease-in-out",
    });
    return () => jump.cancel();
  },[selected.index,extra,markerPosition]);

  return <div className="town-board" role="group" aria-label="Карта уровней" ref={buttons}
    data-play={play} data-night={night} style={{aspectRatio:mapWidth+" / "+(mapHeight+extra)}}>
    <CoffeeTown count={levels.length} passed={levels.filter(l=>l.passed).length}
      night={night} toggle={()=>setNight(n=>!n)} play={greet}/>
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
        <svg viewBox="0 0 36 32" aria-hidden="true">
          <rect x="4" y="6" width="28" height="20" fill="var(--tile)" stroke="#212227" strokeWidth="1.7"/>
          <text x="18" y="20" textAnchor="middle" fill="#141921">{twoDigits(i+1)}</text>
        </svg>
      </button>;
    })}
    <span role="status" className="map-whisper">{play==="cat" ? "Кот мурлычет" : play==="duck" ? "За уткой поплыли три утёнка" : ""}</span>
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
