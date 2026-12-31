import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { add, fullDay, locationName, shops, validDay } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message } from "../app/ui";
import { formatAmount, groups, unitLabel, type Group, type Line, type Section } from "./model";
import { message, ReportDialog, RequestTabs } from "./report";
import { type Daily, type Point } from "./purchasing";
import { Purchase } from "./purchase";

type Props = {
  day: string; today: string; activity?: string; setDay: (day: string) => void;
  offline: boolean;
  onRead: (id: number) => void; settings: () => void;
};

export function DayReport({ today, day, activity, setDay, onRead, settings, offline }: Props) {
  const [result, setResult] = useState<Daily>();
  const [section, select] = useState<Section>("kamila");
  const [open, show] = useState<number>();
  const [edit, order] = useState(false);
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const reload = () => refresh(i => i + 1);
  // Keep the selected business date while editing across midnight.
  const [fixed, setFixed] = useState("");
  const date = fixed || day;
  useEffect(() => {
    let current = true;
    fail("");
    suppliesApi.daily(date).then(value => { if (current) setResult(value); },
      e => { if (current) fail(message(e)); });
    return () => { current = false; };
  }, [date, activity, retry]);
  const data = result?.day === date ? result : undefined;
  const received = data?.points.filter(p => p.latest).length ?? 0;
  const hasStock = data?.points.some(p => p.kamila);
  const sent = Object.keys(data?.sent ?? {}).length;
  return <>
    {error && <div className="rq-retry">
      <Message error={error}/><button className="secondary" onClick={reload}>Повторить</button>
    </div>}
    {edit && data ?
      <Purchase data={data} saved={setResult} {...{ settings, reload }} offline={offline || !!error}
        back={() => { order(false); setFixed(""); setDay(date); }}/>

      : <>
        <div className="buy-toolbar">
          <div className="buy-date">
            <button type="button" className="icon" aria-label="Предыдущий день" disabled={!validDay(add(day,-1))}
              onClick={() => setDay(add(day,-1))}><ChevronLeft/></button>
            <label className="rq-calendar">{fullDay(day)} {day.slice(0,4)}<CalendarDays/>
              <input aria-label="Дата отчёта" type="date" value={day} max={today}
                onChange={e => { if (validDay(e.target.value) && e.target.value <= today) setDay(e.target.value); }}/>
            </label>
            <button type="button" className="icon" aria-label="Следующий день" disabled={day >= today}
              onClick={() => setDay(add(day,1))}><ChevronRight/></button>
            {day !== today && <button className="return" onClick={() => setDay(today)}>Сегодня</button>}
          </div>
          <div className="buy-progress" aria-live="polite">
            {data && <>Точек <b>{received} из {shops.length}</b></>}
          </div>
          <button type="button" className="primary" disabled={offline || !!error || !data || (!hasStock && !sent)}
            onClick={() => { order(true); setFixed(day); }}>
            Заказ поставщикам{sent ? " · " + sent : ""}
          </button>
        </div>
        <RequestTabs active={section} choose={select}/>
        {data ? <Comparison points={data.points} section={section} show={show}/> :
          !error && <p className="rq-empty" role="status">Загружаем отчёт…</p>}
        {open !== undefined && <ReportDialog id={open} initial={section} canEdit onRead={onRead} onClose={() => show(undefined)} onSaved={reload}/>}
      </>}
  </>;
}

function Comparison({ points, section, show }: {
  points: Point[]; section: Section; show: (id: number) => void;
}) {
  const products = new Map<string, Line & { amounts: (number | undefined)[] }>();
  points.forEach((point, index) => {
    for (const p of point[section]?.lines ?? []) {
      const key = p.id + "/" + p.unit;
      if (!products.has(key)) products.set(key, { ...p, amounts: shops.map(() => undefined) });
      products.get(key)!.amounts[index] = p.amount;
    }
  });
  const rows = [...products.values()];
  return <div data-kind={section} className="buy-compare">
    <table className="buy-table">
      <thead><tr>
        <th scope="col">{section === "order" ? "Заказать" : "Остатки"}</th>
        {points.map((point, i) => {
          const part = point[section];
          const source = part || point.latest;
          return <th scope="col" key={i}>
            <button type="button" disabled={!source} aria-label={"Заявка · " + locationName(i)}
              onClick={() => source && show(source.id)}>
              <b>{locationName(i)}</b>
              <span>{part ? part.date.slice(11) : !source ? "Ждём" : "Нет данных"}</span>
              <small>{source?.author}</small>
            </button>
          </th>;
        })}
      </tr></thead>
      {(Object.keys(groups) as Group[]).map(g => {
        const list = rows.filter(p => p.group === g);
        if (!list.length) return null;
        return <tbody key={g}>
          <tr><th colSpan={shops.length + 1} scope="rowgroup">{groups[g]}</th></tr>
          {list.map(p => <tr key={p.id + p.unit}>
            <th scope="row">{p.name}<small>{unitLabel(p.unit)}</small></th>
            {p.amounts.map((n, i) => <td key={i} data-empty={n === undefined} data-zero={n === 0}
              data-long={n !== undefined && String(n).length >= 5}>
              {n === undefined ? "–" : formatAmount(n)}
            </td>)}
          </tr>)}
        </tbody>;
      })}
    </table>
    {!rows.length && <p className="buy-none">{points.some(p => p.latest) ?
      (section === "order" ? "Заказов в цех пока нет" : "Остатки пока не указаны") : "За этот день заявок пока нет"}</p>}
    {section === "kamila" && points.some(p => p.needs) && <div className="buy-notes">
      <h3>Нужно</h3>
      <div>{points.map((point, i) => point.needs && <button key={i} onClick={() => show(point.needs!.id)}>
        <b>{locationName(i)}</b>
        {point.needs.values.map((s, j) => <span key={j}>{s}</span>)}
      </button>)}</div>
    </div>}
    {rows.length > 0 && <p className="buy-foot">Последний заполненный раздел каждой точки за день. Прочерк означает, что количество не указали.</p>}
  </div>;
}
