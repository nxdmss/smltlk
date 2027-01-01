import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { amounts, numeric, Counter, Needs } from "./fields";
import { fullDay, locationName, validDay } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import { ProductGroups } from "./editor";
import { dateText, message, ReportBody, RequestTabs } from "./report";
import { migrateDraft, parseDraft, readDraft, saveDraft, watchDraft, type Attempt, type Draft, type Fields } from "./drafts";
import {
  type Catalog, type Section, type Submission, type Receipt, type Contents,
  makeContents, names, orderUnit, poolFor, poolOf, sections, unitLabel,
} from "./model";

const fresh = (version: number): Draft => ({
  version, token: crypto.randomUUID(), orderUnit, order: {}, stock: {}, kamila: {}, needs: [""],
});
const titles = { order: "Сколько заказать", stock: "Остатки цеха", kamila: "Остатки на точке" };
function load(source: string | null, catalog: Catalog) {
  const draft = parseDraft(source) ?? fresh(catalog.version);
  for (const section of sections) {
    const ids = new Set(catalog.items.filter(p => poolOf(p.group) === poolFor(section)).map(p => p.id));
    draft[section] = Object.fromEntries(Object.entries(draft[section] ?? {})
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
  return draft;
}

function submission(draft: Draft, shop: number): Submission {
  return {
    token: draft.token, shop, orderUnit, order: amounts(draft.order), stock: amounts(draft.stock),
    kamila: amounts(draft.kamila), needs: draft.needs.map(s => s.trim()).filter(Boolean),
  };
}
type Props = {
  catalog: Catalog; shop: number; today: string; account: string; reload: () => void;
  active: Section; setActive: (section: Section) => void;
};
type Review = Attempt & { contents: Contents };

export function Compose({ catalog, shop, today, account, reload, active, setActive }: Props) {
  const key = "st-rq.v1." + account + "." + shop;
  const watch = useCallback((notify: () => void) => watchDraft(key, notify), [key]);
  const source = useSyncExternalStore(watch, () => readDraft(key));
  const draft = useMemo(() => load(source, catalog), [source, catalog]);
  const attempt = draft.attempt;
  const updated = draft.version !== catalog.version;
  const [review, show] = useState<Review>();
  const [confirming, setConfirming] = useState(false);
  const [sent, finish] = useState<Receipt>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Fields>();
  const panel = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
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

  useEffect(() => { migrateDraft(key); }, [key]);

  function update(partial: Partial<Draft>) {
    if (attempt || readDraft(key) !== source) return;
    setUndo(undefined);
    fail("");
    const next = { ...draft, ...partial, date: draft.date || today, token: crypto.randomUUID(), version: catalog.version };
    const filled = sections.some(section => Object.values(next[section]).some(value => value !== ""));
    saveDraft(key, filled || next.needs.some(text => text.trim()) || next.needs.length > 1 || previous ? next : null);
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
      if (!attempt) show({ version: catalog.version, data, contents: makeContents(catalog.items, data) });
      setConfirming(true);
    } catch (e) { fail(message(e)); }
  }
  async function send() {
    if (sending.current || readDraft(key) !== source) return;
    const pending = attempt ?? (review && { version: review.version, data: review.data });
    if (!pending || (!attempt && (pending.data.token !== draft.token || pending.version !== catalog.version))) {
      setConfirming(false);
      show(undefined);
      return;
    }
    sending.current = true;
    setBusy(true);
    fail("");
    if (!attempt) saveDraft(key, { ...draft, attempt: pending });
    try {
      const report = await suppliesApi.submit(account, pending.version, pending.data);
      if (parseDraft(readDraft(key))?.token === pending.data.token) saveDraft(key, null);
      finish(report);
      setUndo(undefined);
    } catch (e) {
      const status = (e as { status?: number }).status;
      const saved = parseDraft(readDraft(key));
      // These responses follow the server's receipt lookup, so the draft can be edited again.
      if (status === 400 || status === 409) {
        if (saved?.token === pending.data.token) saveDraft(key, { ...saved, attempt: undefined });
        show(undefined);
        setConfirming(false);
        fail(message(e));
        if (status === 409) reload();
      } else {
        fail(status === 401 || status === 403 ? message(e) :
          "Подтверждение не получено. Повторите отправку, чтобы узнать результат.");
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  function close() {
    if (busy) return;
    if (sent) {
      setActive("order");
      window.scrollTo(0,0);
    }
    finish(undefined);
    show(undefined);
    setConfirming(false);
    fail("");
  }

  return <div className="rq-compose" ref={panel}>
    <RequestTabs active={active} choose={changeTab}/>
    {attempt && !sent && <p className="rq-update" role="status">У заявки есть попытка отправки без подтверждения. Проверьте её перед правкой.</p>}
    {!attempt && !sent && draft.date && validDay(draft.date) && draft.date !== today &&
      <p className="rq-update" role="status">Черновик от {fullDay(draft.date)}. Сверьте остатки перед отправкой.</p>}
    {updated && !sent && <p className="rq-update" role="status">Список товаров изменился. Проверьте остатки и заказ ещё раз.</p>}
    {active === "order" && reminder}
    <div className="rq-work">
      <fieldset className="rq-fields" disabled={!!attempt} aria-label={titles[active]}>
        {active !== "order" && <div className="rq-subhead">
          <h2>{titles[active]}</h2>
          {products.length > 0 && <button type="button" className="rq-zero" onClick={zeros}
            disabled={!undo && products.every(p => !!draft[active][p.id])}>
            {undo ? "Отменить нули" : "Пустые в ноль"}</button>}
        </div>}
        {products.length ? <ProductGroups items={products} pool={pool} row={p =>
          <Counter key={active + p.id} product={p} section={active} value={draft[active][p.id] ?? ""}
            update={value => update({ [active]: { ...draft[active], [p.id]: value } })} />
        }/> : <p className="rq-explain">Список пуст. Администратор может добавить товары.</p>}
        {active === "kamila" && <Needs values={draft.needs} edit={needs => update({ needs })}/>}
      </fieldset>
      <aside className="rq-summary">
        <h2>{place}<small>{fullDay(today)}</small></h2>
        {sections.map(s => <div className="rq-total" key={s} data-kind={s}>
          <span>{names[s]}</span><b>{filled[s] || "–"}</b>
        </div>)}
        {!confirming && <Message error={error}/>}
        {(total > 0 || attempt) && <div className="rq-submit">
          <span>{place}<small>{total ? "Позиций · " + total : "Нет позиций"}</small></span>
          <button type="button" className="primary" onClick={preview}>
            {attempt ? "Проверить отправку" : "Проверить заявку"}
          </button>
        </div>}
      </aside>
    </div>
    {confirming && <Modal title={sent ? "Отправлено" : "Заявка · " + place} onClose={close}>
      <div className="rq-modal">
        {sent ? <div className="rq-sent" role="status">
          <h2>{locationName(sent.shop)}</h2><p>{dateText(sent.date)}</p>
          <p>Заявка сохранена во входящих.</p>
          <button type="button" className="primary full" onClick={close}>Готово</button>
        </div> : <>
          <p className="rq-byline">{fullDay(today)}</p>
          {reminder}
          {review ? <ReportBody contents={review.contents}/> :
            <p className="rq-update">Повторная отправка вернёт подтверждение, если заявка уже принята.</p>}
          <div className="rq-confirm">
            <Message error={error}/>
            <div className="rq-actions">
              <button type="button" className="secondary" disabled={busy} onClick={close}>{attempt ? "Закрыть" : "Изменить"}</button>
              <button type="button" className="primary" disabled={busy || (!attempt && !review)} onClick={send}>
                {busy ? "Отправляем…" : attempt ? "Повторить отправку" : "Отправить"}
              </button>
            </div>
          </div>
        </>}
      </div>
    </Modal>}
  </div>;
}
