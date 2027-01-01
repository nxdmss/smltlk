import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, History, SlidersHorizontal } from "lucide-react";
import { fullDay, locationName, shops } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message } from "../app/ui";
import { type Catalog, type Section, type Summary, type SupplyState, names, sections } from "./model";
import { message, ReportDialog } from "./report";
import { CatalogEditor } from "./editor";
import { Compose } from "./compose";
import { Suppliers } from "./suppliers";
import { DayReport } from "./day";

type Mode = "write" | "list" | "day";
type Editor = "edit" | "suppliers";
export type RequestPage = "requests" | "history" | "settings";
type Props = {
  account: string; admin: boolean; buyer: boolean; supplies?: SupplyState; today: string;
  section: RequestPage; openSettings: () => void;
  openHistory?: () => void; openWrite?: () => void;
  initialDay?: string; suggestedShop?: number;
  offline: boolean;
  onRead: (id: number) => void;
};

export function Requests({ account, admin, buyer, section, openSettings, openHistory, openWrite, supplies, today, onRead, initialDay, suggestedShop, offline }: Props) {
  const canManage = admin || buyer;
  const [selection, setMode] = useState<Mode>(admin || section === "history" ? "list" : "write");
  const [editor, setEditor] = useState<Editor | undefined>(buyer ? "suppliers" : undefined);
  const mode = buyer && section !== "settings" ? (section === "history" ? "list" : "day") : editor ?? selection;
  const [active, setActive] = useState<Section>("order");
  const [date, setDate] = useState(initialDay && initialDay !== today ? initialDay : "");
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const shopKey = "rq-shop-" + account;
  const [shop, setShop] = useState(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(shopKey); } catch {}
    try {
      saved ??= sessionStorage.getItem(shopKey);
    } catch {}
    const n = Number(saved);
    if (saved?.trim() && Number.isInteger(n) && shops[n]) return n;
    return suggestedShop !== undefined && shops[suggestedShop] ? suggestedShop : 0;
  });
  const switchShop = (n: number) => {
    setShop(n);
    try { localStorage.setItem(shopKey, String(n)); }
    catch { try { sessionStorage.setItem(shopKey, String(n)); } catch {} }
  };
  const version = supplies?.version;
  const reload = () => refresh(x => x + 1);
  const needCatalog = admin || mode === "write" || section === "settings";
  useEffect(() => {
    if (!needCatalog) return;
    let current = true;
    fail("");
    suppliesApi.catalog().then(value => {
      if (current) setCatalog(prev => prev && prev.version >= value.version ? prev : value);
    }, e => { if (current) fail(message(e)); });
    return () => { current = false; };
  }, [retry, version, needCatalog]);
  const unread = supplies?.unread ?? [];
  const products = <button aria-pressed={mode === "edit"} onClick={() => setEditor("edit")}>Товары</button>;
  const suppliers = <button aria-pressed={mode === "suppliers"} onClick={() => setEditor("suppliers")}>Поставщики</button>;
  const history = !canManage && mode === "list";
  function back() {
    if (editor) setEditor(undefined);
    else if (openWrite) openWrite();
    else setMode("write");
  }
  return <main className="frame rq-page">
    {buyer && section === "settings" &&
      <div role="group" aria-label="Настройки" className="rq-modes buy-editors">{suppliers}{products}</div>}
    {!buyer && <div className="rq-top">
      {(history || editor) && <button className="rq-icon rq-back" aria-label="Назад к заявкам" onClick={back}><ChevronLeft/></button>}
      <h1>{history ? "История заявок" : editor ? "Настройки заявок" : "Заявки"}</h1>
      {mode === "write" && <label className="rq-shop">
        <select aria-label="Точка" value={shop} onChange={e => switchShop(Number(e.target.value))}>
          {shops.map((point, i) => <option key={point.id} value={i}>{point.name}</option>)}
        </select>
        <ChevronDown aria-hidden="true"/>
      </label>}
      {admin ? <>
        <div role="group" aria-label="Раздел заявок" className="rq-modes rq-manage">
          {editor ? <>{products}{suppliers}</> : <>
            <button aria-pressed={mode === "list"} onClick={() => setMode("list")}>
              Входящие{unread.length > 0 && <i aria-label="Есть новые заявки" />}
            </button>
            <button aria-pressed={mode === "day"} onClick={() => setMode("day")}>Отчёт</button>
            <button aria-pressed={mode === "write"} onClick={() => setMode("write")}>Заполнить</button>
          </>}
        </div>
        {!editor && <button className="rq-icon" aria-label="Настройки заявок" title="Настройки заявок"
          onClick={() => setEditor("edit")}><SlidersHorizontal/></button>}
      </> : !history && <button className="rq-icon" aria-label="История заявок" title="История заявок"
        onClick={openHistory ?? (() => setMode("list"))}><History/></button>}
    </div>}
    {offline && <div className="offline" role="status">Нет связи. Показаны данные последней загрузки.</div>}
    {mode === "day" && canManage ?
      <DayReport {...{ today, onRead, offline }} day={date || today} setDay={d => setDate(d === today ? "" : d)}
        activity={supplies?.activity} settings={() => { setEditor("suppliers"); if (buyer) openSettings(); }} />
      : mode === "list" ?
      <Received {...{ admin, buyer, onRead, unread }} activity={supplies?.activity} />
      : <>
        {error && <div className="rq-retry">
          <Message error={error}/><button className="secondary" onClick={reload}>Повторить</button>
        </div>}
        {catalog ? mode === "suppliers" && canManage
          ? <Suppliers {...{ catalog, admin, reload }} />
          : mode === "edit" && canManage
          ? <CatalogEditor {...{ catalog, reload }} saved={setCatalog}/>
          : !buyer && mode === "write" &&
            <Compose key={shop + "-" + catalog.version} {...{ account, shop, today, catalog, reload, active, setActive }}/>
        : !error && <p role="status">Загружаем товары…</p>}
      </>}
  </main>;
}

function Points({ selected, change }: {
  selected: number; change: (n: number) => void;
}) {
  return <div className="rq-points" role="group" aria-label="Точка">
    <button aria-pressed={selected === -1} onClick={() => change(-1)}>Все</button>
    {shops.map((s, i) => <button key={s.id} aria-pressed={selected === i} onClick={() => change(i)}>
      {s.name}
    </button>)}
  </div>;
}

function Received({ admin, buyer, unread, onRead, activity }: {
  admin: boolean; buyer: boolean; unread: Summary[]; onRead: (id: number) => void; activity?: string;
}) {
  const canManage = admin || buyer;
  const [shop, setShop] = useState(-1);
  const [day, filter] = useState("");
  const [open, show] = useState<number>();
  const [entries, setEntries] = useState<Summary[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const [cursor, setCursor] = useState<number>();
  const [seen, mark] = useState<number[]>([]);
  const read = useCallback((id: number) => {
    mark(ids => [...ids, id]);
    onRead(id);
  }, [onRead]);
  // The same report can be opened from the bell or on another device.
  // Refresh page one on arrival and reflect read receipts without losing scroll.
  const signal = unread.map(r => r.id).join(",");
  const previous = useRef(unread);
  const [latestId, setLatestId] = useState(unread[0]?.id ?? 0);
  useEffect(() => {
    const latest = unread[0]?.id ?? 0;
    if (latest > latestId) {
      setLatestId(latest);
      setCursor(undefined);
    }
    const nowRead = previous.current.filter(r =>
      (unread.length < 20 || r.id > unread[unread.length - 1].id) && !unread.some(u => u.id === r.id));
    if (nowRead.length) setEntries(rows => rows.map(r => nowRead.some(n => n.id === r.id) ? {...r, seen: true} : r));
    previous.current = unread;
  }, [signal]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    fail("");
    if (!cursor) setEntries([]);
    suppliesApi.list(shop < 0 ? undefined : shop, day || undefined, cursor).then(page => {
      if (!current) return;
      setEntries(old => cursor ? [...old, ...page.entries] : page.entries);
      setMore(page.more);
      setLoading(false);
    }, e => { if (current) { fail(message(e)); setLoading(false); } });
    return () => { current = false; };
  }, [shop, day, retry, cursor, latestId, cursor ? undefined : activity]);
  return <>
    <div className="rq-filters">
      <Points selected={shop} change={i => { setCursor(undefined); setShop(i); }}/>
      <label className="rq-calendar">
        <CalendarDays/>{day ? fullDay(day) + " " + day.slice(0, 4) : "Все даты"}
        <input aria-label="Дата заявки" type="date" value={day} onChange={e => { setCursor(undefined); filter(e.target.value); }}/>
      </label>
      {day && <button className="text-button" onClick={() => { filter(""); setCursor(undefined); }}>Сбросить</button>}
    </div>
    {entries.map((r, i) => <div key={r.id}>
      {r.date.slice(0,10) !== entries[i-1]?.date.slice(0,10) &&
        <h2 className="rq-date">{fullDay(r.date.slice(0,10))} {r.date.slice(0,4)}</h2>}
      <button className="rq-entry" onClick={() => show(r.id)}>
        <span className="rq-stamp">{locationName(r.shop)}</span>
        <span className="rq-who">
          <b>{canManage && !r.seen && !seen.includes(r.id) && <i aria-label="Новая" />}{r.date.slice(11)}</b>
          <small>{r.author}</small>
        </span>
        <span className="rq-counts">{sections.map(key => <span key={key} data-kind={key}
          className={r.counts[key] || (key === "kamila" && r.needsCount) ? "filled" : ""}>{names[key]}</span>)}</span>
        <ChevronRight/>
      </button>
    </div>)}
    {loading ? <p role="status" className="rq-empty">Загружаем заявки…</p>
      : error ? <div className="rq-retry"><Message error={error}/>
        <button className="secondary" onClick={() => refresh(i => i + 1)}>Повторить</button></div>
      : !entries.length ? <div className="rq-empty">
        <h2>{day || shop >= 0 ? "Заявок не найдено" : admin ? "Входящих пока нет" : "Заявок пока нет"}</h2>
        <p>{day || shop >= 0 ? "Выберите другую точку или дату." : canManage
          ? "Здесь появятся заявки со всех четырёх точек." : "Здесь будут ваши отправленные заявки."}</p>
      </div>
      : more && <button className="secondary full" onClick={() => setCursor(entries.at(-1)?.id)}>Показать ещё</button>}
    {open !== undefined && <ReportDialog id={open} canEdit={canManage} onRead={read} onClose={() => show(undefined)}
      onSaved={() => { setCursor(undefined); refresh(i => i + 1); }} />}
  </>;
}
