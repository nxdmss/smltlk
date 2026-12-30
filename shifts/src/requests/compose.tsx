import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ClipboardList, Minus, PackageOpen, Plus, Send, ShoppingBag, X } from "lucide-react";
import { fullDay, locationName } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import { ProductGroups } from "./editor";
import { dateText, message, ReportBody } from "./report";
import {
  type Catalog, type Product, type Section, type Submission, type Receipt, type Contents,
  decimal, formatAmount, increment, makeContents, names, orderUnit, poolFor, poolOf, sections, unitFor, unitLabel,
} from "./model";

type Fields = Record<string, string>;
type Draft = Record<Section, Fields> & {
  needs: string[]; token: string; version: number; orderUnit: typeof orderUnit; previous?: Fields;
};
const fresh = (version: number): Draft => ({
  version, token: crypto.randomUUID(), orderUnit, order: {}, stock: {}, kamila: {}, needs: [""],
});
const icons = { order: PackageOpen, stock: ClipboardList, kamila: ShoppingBag };
const titles = { order: "Сколько заказать", stock: "Остатки цеха", kamila: "Остатки на точке" };
function load(key: string, catalog: Catalog) {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const draft: Draft = JSON.parse(raw);
      const updated = draft.version !== catalog.version;
      for (const section of sections) {
        const ids = new Set(catalog.items.filter(p => poolOf(p.group) === poolFor(section)).map(p => p.id));
        draft[section] = Object.fromEntries(Object.entries(draft[section])
          .filter(([id, value]) => ids.has(id) && typeof value === "string"));
      }
      // Retain legacy weights as a reminder only. A 3000 g draft must never order 3000 bottles.
      if (draft.orderUnit !== orderUnit) {
        draft.orderUnit = orderUnit;
        draft.previous = {};
        for (const p of catalog.items) {
          if (p.unit !== orderUnit && numeric(draft.order[p.id] ?? "") > 0) {
            draft.previous[p.id] = draft.order[p.id] + " " + unitLabel(p.unit);
            delete draft.order[p.id];
          }
        }
      }
      if (Array.isArray(draft.needs) && draft.needs.every(s => typeof s === "string"))
        return { draft: { ...draft, version: catalog.version }, updated };
    }
  } catch {}
  return { draft: fresh(catalog.version), updated: false };
}

const numeric = (text: string) => Number(text.replace(",", "."));
const amounts = (values: Fields) => Object.fromEntries(
  Object.entries(values).filter(([,v]) => v !== "").map(([k,v]) => [k, numeric(v)]),
);
function submission(draft: Draft, shop: number): Submission {
  return {
    token: draft.token, shop, orderUnit, order: amounts(draft.order), stock: amounts(draft.stock),
    kamila: amounts(draft.kamila), needs: draft.needs.map(s => s.trim()).filter(Boolean),
  };
}
function Counter({ product, value, section, update }: {
  product: Product; value: string; section: Section; update: (value: string) => void;
}) {
  const { name } = product;
  const unit = unitFor(section, product);
  const order = section === "order";
  const step = increment(unit);
  const number = numeric(value);
  const change = (by: number) => update(formatAmount(Number(Math.max(0, number + by).toFixed(3))));
  const fraction = decimal(unit);
  const pattern = fraction ? /^\d{0,6}([.,]\d{0,3})?$/ : /^\d{0,6}$/;
  return <div className="rq-row" data-set={order ? number > 0 : value !== ""}>
    <span>{name}</span>
    <div className="rq-counter">
      <button type="button" aria-label={"Уменьшить · " + name} disabled={!number} onClick={() => change(-step)}>
        <Minus/>
      </button>
      <label data-long={value.length >= 6}>
        <input aria-label={name + ", " + unitLabel(unit)} type="text" inputMode={fraction ? "decimal" : "numeric"}
          value={value} placeholder={order ? "0" : "–"} autoComplete="off" enterKeyHint="done"
          onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onChange={e => {
            const raw = e.target.value.trim();
            if (pattern.test(raw)) update(raw.replace(/^([.,])/, "0$1"));
          }}/>
        <small>{unitLabel(unit)}</small>
      </label>
      <button type="button" aria-label={"Увеличить · " + name} disabled={number + step > 999999} onClick={() => change(step)}>
        <Plus/>
      </button>
    </div>
  </div>;
}

function Needs({ values, edit }: { values: string[]; edit: (values: string[]) => void }) {
  const last = useRef<HTMLInputElement>(null);
  const add = () => {
    if (values.length < 30) edit([...values, ""]);
    requestAnimationFrame(() => {
      last.current?.focus({ preventScroll: true });
      last.current?.scrollIntoView({ block: "center" });
    });
  };
  return <section className="rq-needs">
    <h3>Нужно</h3>
    {values.map((text, i) => <div key={i}>
      <input ref={i === values.length - 1 ? last : null} type="text" placeholder={i === 0 ? "Например, лайм, 2 кг" : "Что ещё нужно?"}
        aria-label={"Нужно · " + (i + 1)} value={text} maxLength={120}
        onChange={e => edit(values.map((s, j) => i === j ? e.target.value : s))}
        onKeyDown={e => { if (e.key === "Enter") add(); }}/>
      {(values.length > 1 || text) && <button type="button" aria-label={"Удалить строку " + (i + 1)}
        onClick={() => edit(values.length > 1 ? values.filter((_, n) => n !== i) : [""])}><X/></button>}
    </div>)}
    <button className="rq-add" type="button" disabled={values.length >= 30} onClick={add}><Plus/>Добавить строку</button>
  </section>;
}

type Props = { catalog: Catalog; shop: number; today: string; account: string; reload: () => void };
type Review = { data: Submission; contents: Contents };

export function Compose({ catalog, shop, today, account, reload }: Props) {
  const key = "st-rq.v1." + account + "." + shop;
  const [initial] = useState(() => load(key, catalog));
  const [updated, setUpdated] = useState(initial.updated);
  const [draft, setDraft] = useState(initial.draft);
  const [active, setActive] = useState<Section>("order");
  const [review, show] = useState<Review>();
  const [sent, finish] = useState<Receipt>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Fields>();
  const panel = useRef<HTMLDivElement>(null);
  const pool = poolFor(active);
  const products = catalog.items.filter(p => poolOf(p.group) === pool);
  const data = submission(draft, shop);
  const filled = {
    order: Object.values(data.order).filter(n => n > 0).length,
    stock: Object.keys(data.stock).length, kamila: Object.keys(data.kamila).length + data.needs.length,
  };
  const total = filled.order + filled.stock + filled.kamila;
  const place = locationName(shop);
  const previous = catalog.items.filter(p => draft.previous?.[p.id] && draft.order[p.id] === undefined)
    .map(p => p.name + " " + draft.previous?.[p.id]).join(", ");
  const reminder = previous && <p className="rq-update" role="status">
    В черновике было {previous}. Чтобы добавить эти позиции в заказ, укажите количество в штуках.
  </p>;

  useEffect(() => {
    try {
      if (total || previous || draft.needs.length > 1) sessionStorage.setItem(key, JSON.stringify(draft));
      else sessionStorage.removeItem(key);
    } catch {}
  }, [key, draft, total, previous]);

  function update(partial: Partial<Draft>) {
    setUndo(undefined);
    fail("");
    setDraft(old => ({ ...old, ...partial, token: crypto.randomUUID() }));
  }
  function changeTab(next: Section) {
    setActive(next);
    setUndo(undefined);
    // A sticky tab stays at y=0 while its contents scroll. Anchor the
    // normal-flow container to show the first row after changing section.
    if (panel.current && panel.current.getBoundingClientRect().top < 0)
      panel.current.scrollIntoView({ block: "start" });
  }
  function zeros() {
    if (undo) return update({ [active]: undo });
    const fields = draft[active];
    update({ [active]: Object.fromEntries(products.map(p => [p.id, fields[p.id] || "0"])) });
    setUndo(fields);
  }
  function preview() {
    try {
      fail("");
      show({ data, contents: makeContents(catalog.items, data) });
    } catch (e) { fail(message(e)); }
  }
  async function send() {
    if (!review || busy) return;
    setBusy(true);
    fail("");
    try {
      const report = await suppliesApi.submit(catalog.version, review.data);
      finish(report);
      setUpdated(false);
      setDraft(fresh(catalog.version));
      setUndo(undefined);
    } catch (e) {
      fail(message(e));
      if ((e as {status?: number}).status === 409) reload();
    } finally { setBusy(false); }
  }
  function close() {
    if (busy) return;
    if (sent) {
      setActive("order");
      window.scrollTo(0,0);
    }
    finish(undefined);
    show(undefined);
    fail("");
  }

  return <div className="rq-compose" ref={panel}>
    <div className="rq-tabs" role="group" aria-label="Разделы заявки">
      {sections.map(s => {
        const Icon = icons[s];
        return <button type="button" data-kind={s} key={s} aria-label={names[s]} onClick={() => changeTab(s)} aria-pressed={active === s}>
          <Icon/><span>{names[s]}</span>{filled[s] > 0 && <b aria-label={"Заполнено " + filled[s]}>{filled[s]}</b>}
        </button>;
      })}
    </div>
    {updated && !sent && <p className="rq-update" role="status">Список товаров изменился. Проверьте остатки и заказ ещё раз.</p>}
    {active === "order" && reminder}
    <div className="rq-work">
      <div>
        <div className="rq-subhead">
          <h2>{titles[active]}</h2>
          {active !== "order" && products.length > 0 && <button type="button" className="rq-zero" onClick={zeros}
            disabled={!undo && products.every(p => !!draft[active][p.id])}>
            {undo ? "Отменить нули" : "Пустые в ноль"}</button>}
        </div>
        {products.length ? <ProductGroups items={products} pool={pool} row={p =>
          <Counter key={active + p.id} product={p} section={active} value={draft[active][p.id] ?? ""}
            update={value => update({ [active]: { ...draft[active], [p.id]: value } })} />
        }/> : <p className="rq-explain">Список пуст. Администратор может добавить товары.</p>}
        {active === "kamila" && <Needs values={draft.needs} edit={needs => update({ needs })}/>}
      </div>
      <aside className="rq-summary">
        <h2>{place}<small>{fullDay(today)}</small></h2>
        {sections.map(s => <div className="rq-total" key={s} data-kind={s}>
          <span>{names[s]}</span><b>{filled[s] || "–"}</b>
        </div>)}
        {!review && <Message error={error}/>}
        <div className="rq-submit">
          <span>{place}<small>{total ? "Позиций · " + total : "Нет позиций"}</small></span>
          <button type="button" className="primary" disabled={!total} onClick={preview}>Проверить заявку<ChevronRight/></button>
        </div>
      </aside>
    </div>
    {review && <Modal title={sent ? "Отправлено" : "Заявка · " + place} onClose={close}>
      <div className="rq-modal">
        {sent ? <div className="rq-sent" role="status">
          <Check/><h2>{locationName(sent.shop)}</h2><p>{dateText(sent.date)}</p>
          <p>Заявка у администратора.</p>
          <button type="button" className="primary full" onClick={close}>Готово</button>
        </div> : <>
          <p className="rq-byline">{fullDay(today)} · Администратору</p>
          {reminder}
          <ReportBody contents={review.contents}/>
          <div className="rq-confirm">
            <Message error={error}/>
            <div className="rq-actions">
              <button type="button" className="secondary" disabled={busy} onClick={close}>Изменить</button>
              <button type="button" className="primary" disabled={busy} onClick={send}><Send/>{busy ? "Отправляем…" : "Отправить"}</button>
            </div>
          </div>
        </>}
      </div>
    </Modal>}
  </div>;
}
