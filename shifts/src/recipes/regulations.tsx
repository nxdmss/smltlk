import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { RegulationBook } from "./academy";

export function Regulations({ documents, preferredZone }: RegulationBook & { preferredZone: string }) {
  const [selected, select] = useState("");
  const record = documents.find(doc => doc.id === selected) ?? documents[0];
  const [station, setStation] = useState(preferredZone);
  if (!record) return <p className="book-status">Регламентов пока нет.</p>;
  const { timeline, rule, zones } = record;
  const zone = zones.find(item => item.id === station) ?? zones[0];
  return <>
    {documents.length > 1 && <select className="reg-select" aria-label="Выбрать регламент"
      onChange={event => select(event.target.value)} value={record.id}>
      {documents.map(doc => <option key={doc.id} value={doc.id}>{doc.title}</option>)}
    </select>}
    <article className="reg-layout">
      <h1>{record.title}</h1>
      {timeline && <ul className="reg-times">
        {timeline.map(({time,label}) => <li key={time}><b>{time}</b>{label}</li>)}
      </ul>}
      {rule && <details className="reg-rule" key={record.id}>
        <summary>{rule.title}<ChevronDown aria-hidden="true"/></summary>
        {rule.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
      </details>}
      {zones.length > 1 && <div className="sheet-groups reg-zones" role="group" aria-label="Зона работы">
        {zones.map(item => <button key={item.id} aria-pressed={item.id === zone.id}
          onClick={() => setStation(item.id)}>{item.title}</button>)}
      </div>}
      <ol className="reg-sections" aria-label={zone.title}>
        {zone.sections.map(({title, items, note}, i) =>
          <li key={i} className="reg-step">
            <h2><span className="list-index" aria-hidden="true">{i+1}.</span>{title}</h2>
            <ul className="reg-list">{items.map((text,j) => <li key={j}>{text}</li>)}</ul>
            {note && <p className="reg-note">{note}</p>}
          </li>
        )}
      </ol>
    </article>
  </>;
}
