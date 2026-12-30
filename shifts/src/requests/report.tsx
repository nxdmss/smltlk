import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { fullDay, locationName } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import {
  type Contents, type Summary, type Receipt, type Line,
  formatAmount, unitLabel, names, sections, poolFor,
} from "./model";

export function message(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError) ? e.message : "Нет связи. Попробуйте ещё раз.";
}
export const dateText = (date: string) => fullDay(date.slice(0, 10)) + " " + date.slice(0, 4) + " · " + date.slice(11);
const lineName = (p: Line) => p.group === "bases" ? "Заготовка · " + p.name : p.name;

export function ReportBody({ contents }: { contents: Contents }) {
  return <div className="rq-body">
    {sections.map(key => {
      const items = contents[key];
      const stock = key !== "order";
      return <section key={key} data-kind={key}>
        <h3>{names[key]}<span>{stock ? "Остатки" : "Заказать"}</span></h3>
        {items.length > 0 ? items.map(p =>
          <div className="rq-line" key={p.id}>
            <span>{lineName(p)}</span><b>{formatAmount(p.amount)} {unitLabel(p.unit)}</b>
          </div>
        ) : <p className="rq-none">{stock ? "Остатки не указаны" : "Без заказа"}</p>}
        {stock && items.length > 0 && items.length < contents.total[poolFor(key)] &&
          <small className="rq-none">Заполнено {items.length} из {contents.total[poolFor(key)]}</small>}
        {key === "kamila" && contents.needs.length > 0 &&
          <div className="rq-wants"><strong>Нужно</strong>
            <ul>{contents.needs.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </div>}
      </section>;
    })}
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
        <p className="rq-byline">{dateText(record.date)}<br/>{record.author}</p>
        <ReportBody contents={record.contents} />
      </> : !error && <p role="status">Загружаем заявку…</p>}
    </div>
  </Modal>;
}
