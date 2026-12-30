import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { fullDay, locationName } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import {
  type Contents, type Summary, type Receipt, type Line, type Section,
  formatAmount, unitLabel, names, sections, poolFor, countRows,
} from "./model";

export function message(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError) ? e.message : "Нет связи. Попробуйте ещё раз.";
}
export const dateText = (date: string) => fullDay(date.slice(0, 10)) + " " + date.slice(0, 4) + " · " + date.slice(11);
const lineName = (p: Line) => p.group === "bases" ? "Заготовка · " + p.name : p.name;

export function RequestTabs({ active, choose }: { active: Section; choose: (key: Section) => void }) {
  return <div className="rq-tabs" role="group" aria-label="Разделы заявки">
    {sections.map(s =>
      <button type="button" data-kind={s} key={s} onClick={() => choose(s)} aria-pressed={active === s}>
        {names[s]}
      </button>
    )}
  </div>;
}

export function ReportBody({ contents }: { contents: Contents }) {
  const [active, setActive] = useState<Section>(() => sections.find(s => countRows(contents, s)) ?? "order");
  const lists = useRef<HTMLDivElement>(null);
  function choose(key: Section) {
    setActive(key);
    lists.current?.querySelector('[data-kind="' + key + '"]')?.scrollTo(0, 0);
  }
  return <div className="rq-body">
    <RequestTabs active={active} choose={choose}/>
    <div className="rq-lists" ref={lists}>
      {sections.map(key => {
        const items = contents[key];
        const stock = key !== "order";
        const total = contents.total[poolFor(key)];
        return <section key={key} data-kind={key} data-active={key === active} aria-label={names[key]}>
          <h3>{names[key]}<span>{stock ? "Остатки" : "Заказать"}</span></h3>
          {items.length > 0 ? items.map(p =>
            <div className="rq-line" key={p.id}>
              <span>{lineName(p)}</span><b>{formatAmount(p.amount)} {unitLabel(p.unit)}</b>
            </div>
          ) : <p className="rq-none">{stock ? "Остатки не указаны" : "Без заказа"}</p>}
          {stock && items.length > 0 && items.length < total &&
            <small className="rq-none">Заполнено {items.length} из {total}</small>}
          {key === "kamila" && contents.needs.length > 0 &&
            <div className="rq-wants"><strong>Нужно</strong>
              <ul>{contents.needs.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>}
        </section>;
      })}
    </div>
  </div>;
}

export function ReportLink({ entry, open }: { entry: Summary; open: () => void }) {
  return <button type="button" className="rq-link" onClick={open}>
    <span>
      <b>{!entry.seen && <i aria-label="Новая" />}Заявка · {locationName(entry.shop)}</b>
      <small>{dateText(entry.date)}</small>
      <span>{entry.author}</span>
    </span>
    <ChevronRight />
  </button>;
}

export function ReportDialog({ id, onRead, onClose }: {
  id: number; onRead: (id: number) => void; onClose: () => void;
}) {
  const [record, setRecord] = useState<Receipt>();
  const [error, fail] = useState("");
  useEffect(() => {
    let current = true;
    suppliesApi.open(id).then(result => {
      if (current) { setRecord(result); onRead(id); }
    }, e => { if (current) fail(message(e)); });
    return () => { current = false; };
  }, [id, onRead]);
  return <Modal title={record ? "Заявка · " + locationName(record.shop) : "Заявка"} onClose={onClose}>
    <div className="rq-modal">
      <Message error={error} />
      {record ? <>
        <p className="rq-byline">{dateText(record.date)} · {record.author}</p>
        <ReportBody contents={record.contents} />
      </> : !error && <p role="status">Загружаем заявку…</p>}
    </div>
  </Modal>;
}
