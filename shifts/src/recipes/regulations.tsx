import { useState } from "react";
import { Check, ChevronDown, Coffee, CreditCard } from "lucide-react";
import type { Regulation, RegulationBook, RegulationZone } from "./academy";
import { CourseArt } from "./course-art";

type Props = RegulationBook & { account: string; today: string; preferredZone: string };

export function Regulations({ documents, account, today, preferredZone }: Props) {
  const [selected, select] = useState("");
  const record = documents.find(doc => doc.id === selected) ?? documents[0];
  const [station, setStation] = useState(preferredZone);
  if (!record) return <p className="book-status">Регламентов пока нет.</p>;
  const zone = record.zones.find(item => item.id === station) ?? record.zones[0];
  const storageKey = ["st-regulation", account, record.id, zone.id].join(".");
  const revision = today + "/" + record.version;
  return <>
    {documents.length > 1 && <select className="reg-select" aria-label="Выбрать регламент"
      onChange={event => select(event.target.value)} value={record.id}>
      {documents.map(doc => <option key={doc.id} value={doc.id}>{doc.title}</option>)}
    </select>}
    <article className="reg-layout">
      <Overview key={record.id} record={record}/>
      <div>
        {record.zones.length > 1 && <div className="reg-zones" role="group" aria-label="Зона работы">
          {record.zones.map(item => {
            const Icon = item.id === "cashier" ? CreditCard : Coffee;
            return <button key={item.id} data-group={item.id === "cashier" ? "cold" : "classic"}
              aria-pressed={item.id === zone.id} onClick={() => setStation(item.id)}>
              <Icon aria-hidden="true"/>{item.title}
            </button>;
          })}
        </div>}
        <Checklist key={storageKey + revision} zone={zone} storageKey={storageKey} revision={revision}/>
      </div>
    </article>
  </>;
}

function Overview({record}: {record: Regulation}) {
  const {rule, timeline} = record;
  const [showRule] = useState(() => window.matchMedia("(min-width: 801px)").matches);
  return <div className="reg-overview">
    <div className="learn-cover reg-cover" data-group="classic">
      <h1>{record.title}</h1>
      <CourseArt course={record.id}/>
    </div>
    {timeline && <div className="reg-times">
      {timeline.map(({time,label}) => <div key={time}><b>{time}</b>{label}</div>)}
    </div>}
    {rule && <details className="reg-rule" open={showRule}>
      <summary>{rule.title}<ChevronDown aria-hidden="true"/></summary>
      {rule.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
    </details>}
  </div>;
}

// Store only daily tick marks. The document itself stays behind staff login.
function readMarks(key: string, revision: string, total: number) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved?.revision === revision && Array.isArray(saved.marks) && saved.marks.length === total)
      return saved.marks.map((item: unknown) => item === true) as boolean[];
  } catch {}
  return Array<boolean>(total).fill(false);
}

function Checklist({zone, storageKey, revision}: {zone: RegulationZone; storageKey: string; revision: string}) {
  const total = zone.sections.reduce((sum, section) => sum + section.items.length, 0);
  const [marks, setMarks] = useState(() => readMarks(storageKey, revision, total));
  const [saved, setSaved] = useState(true);
  const completed = marks.filter(Boolean).length;
  function toggle(index: number) {
    const next = marks.slice();
    next[index] = !next[index];
    setMarks(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify({revision, marks: next}));
      setSaved(true);
    } catch { setSaved(false); }
  }
  let offset = 0;
  const rows = zone.sections.map(section => {
    const start = offset;
    offset += section.items.length;
    return { ...section, start, done: marks.slice(start, offset).filter(Boolean).length };
  });
  const [expanded, setExpanded] = useState(() => {
    const first = rows.findIndex(row => row.done < row.items.length);
    return rows.map((_, i) => i === first);
  });
  const allOpen = expanded.every(Boolean);
  return <section className="reg-tasks" aria-label={"Чек-лист · " + zone.title}>
    <div className="reg-count">
      <span aria-live="polite">Выполнено <b>{completed} из {total}</b></span>
      <button onClick={() => setExpanded(rows.map(() => !allOpen))}>
        {allOpen ? "Свернуть всё" : "Раскрыть всё"}
      </button>
    </div>
    <div className="reg-bar" aria-hidden="true"><div style={{width: completed / total * 100 + "%"}}/></div>
    {rows.map(({title, items, note, start, done}, i) =>
      <section key={i} className="reg-step">
        <h2><button aria-expanded={expanded[i]}
          onClick={() => setExpanded(prev => prev.map((open, j) => i === j ? !open : open))}>
          <span className="reg-number" data-done={done === items.length}>
            {done === items.length ? <Check aria-hidden="true"/> : String(i+1).padStart(2, "0")}
          </span>
          {title}
          <small>{done}/{items.length}</small>
          <ChevronDown aria-hidden="true"/>
        </button></h2>
        {expanded[i] && <div className="reg-list">
          {items.map((text, j) => <label key={j}>
            <input type="checkbox" checked={marks[start+j]} onChange={() => toggle(start+j)}/>
            <span>{text}</span>
          </label>)}
          {note && <p className="reg-note">{note}</p>}
        </div>}
      </section>
    )}
    <p className="reg-foot" role="status">{saved ? "Отметки сохраняются на этом устройстве до конца дня." :
      "Не удалось сохранить отметки на устройстве. После закрытия они сбросятся."}</p>
  </section>;
}
