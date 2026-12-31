import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { fullDay, locationName } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import { amounts, Counter, Needs } from "./fields";
import {
  type Catalog, type Contents, type Summary, type Receipt, type Line, type Section,
  formatAmount, unitLabel, names, sections, poolFor, countRows, poolOf, receiptItems,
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

export function ReportBody({ contents, initial }: { contents: Contents; initial?: Section }) {
  const [active, setActive] = useState<Section>(() => initial && countRows(contents, initial)
    ? initial : sections.find(s => countRows(contents, s)) ?? "order");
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

export function DailyLinks({ entries, open }: { entries: Summary[]; open: (day: string) => void }) {
  const days = new Map<string, Set<number>>();
  for (const r of entries) {
    const day = r.date.slice(0, 10);
    if (!days.has(day)) days.set(day, new Set());
    days.get(day)!.add(r.shop);
  }
  return <>{[...days].map(([day, shops]) =>
    <button className="rq-link" type="button" key={day} onClick={() => open(day)}>
      <span>
        <b><i aria-label="Новое" />Отчёт за {fullDay(day)} {day.slice(0,4)}</b>
        <small>Новые заявки · {[...shops].sort().map(i => locationName(i)).join(", ")}</small>
      </span>
      <ChevronRight />
    </button>)}</>;
}

export function ReportDialog({ id, onRead, onClose, canEdit, onSaved, initial }: {
  initial?: Section;
  id: number; onRead: (id: number) => void; onClose: () => void; canEdit?: boolean; onSaved?: () => void;
}) {
  const [record, setRecord] = useState<Receipt>();
  const [error, fail] = useState("");
  const [original, compare] = useState(false);
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    suppliesApi.open(id).then(result => {
      if (current) { setRecord(result); onRead(id); }
    }, e => { if (current) fail(message(e)); });
    return () => { current = false; };
  }, [id, onRead]);
  return <Modal title={record ? "Заявка · " + locationName(record.shop) : "Заявка"}
    onClose={() => !busy && (editing ? edit(false) : onClose())}>
    <div className="rq-modal">
      <Message error={error} />
      {record ? <>
        <div className="rq-byline rq-receipt-info">
          <div>{dateText(record.date)} · {record.author}
            {record.editedAt && <small>Правка · {record.editor} · {dateText(record.editedAt)}</small>}
          </div>
          {!editing && record.original && <button onClick={() => compare(!original)} className="text-button">
            {original ? "К исправленной" : "Оригинал"}
          </button>}
          {canEdit && !editing && !original &&
            <button type="button" className="secondary" onClick={() => edit(true)}>Исправить</button>}
        </div>
        {editing ? <CorrectReport {...{ record, busy, setBusy, initial }} cancel={() => edit(false)}
          saved={next => { setRecord(next); edit(false); onSaved?.(); }} />
          : <ReportBody key={String(original)} initial={initial} contents={original && record.original || record.contents} />}
      </> : !error && <p role="status">Загружаем заявку…</p>}
    </div>
  </Modal>;
}

function CorrectReport({ record, busy, setBusy, cancel, saved, initial }: {
  initial?: Section;
  record: Receipt; busy: boolean; setBusy: (v: boolean) => void; cancel: () => void; saved: (r: Receipt) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, fail] = useState("");
  const [active, choose] = useState<Section>(initial ?? "kamila");
  const [needs, edit] = useState(record.contents.needs.length ? record.contents.needs : [""]);
  const values = (key: Section) => Object.fromEntries(record.contents[key].map(p => [p.id, formatAmount(p.amount)]));
  const [fields, change] = useState(() => ({ order: values("order"), stock: values("stock"), kamila: values("kamila") }));
  useEffect(() => {
    suppliesApi.catalog().then(setCatalog, e => fail(message(e)));
  }, []);
  const legacy = active === "order" && record.contents.order.some(p => p.unit !== "шт");
  async function save() {
    if (!catalog || busy) return;
    setBusy(true);
    fail("");
    try {
      saved(await suppliesApi.correct({
        id: record.id, revision: record.revision ?? 0, version: catalog.version,
        needs: needs.map(n => n.trim()).filter(Boolean), order: amounts(fields.order),
        stock: amounts(fields.stock), kamila: amounts(fields.kamila),
      }));
    } catch (e) { fail(message(e)); }
    finally { setBusy(false); }
  }
  return <div className="rq-correction">
    <RequestTabs active={active} choose={choose}/>
    <div key={active} className="rq-correction-rows">
      {legacy ? <p>Старый заказ в весовых единицах сохранится без изменений.</p> :
        catalog && receiptItems(catalog.items, record.contents).filter(p => poolOf(p.group) === poolFor(active)).map(p =>
          <Counter key={p.id} product={p} section={active} value={fields[active][p.id] ?? ""}
            update={v => change({ ...fields, [active]: { ...fields[active], [p.id]: v } })}/>)}
      {active === "kamila" && <Needs values={needs} edit={edit}/>}
    </div>
    <Message error={error}/>
    <div className="rq-actions">
      <button className="secondary" disabled={busy} onClick={cancel}>Отмена</button>
      <button className="primary" disabled={!catalog || busy} onClick={save}>Сохранить</button>
    </div>
  </div>;
}
