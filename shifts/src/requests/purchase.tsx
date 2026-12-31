import { createContext, useContext, useState } from "react";
import { fullDay, locationName, shops } from "@/lib/schedule";
import { suppliesApi } from "../app/api";
import { Message } from "../app/ui";
import { amounts, Counter, numeric } from "./fields";
import { formatAmount, unitLabel } from "./model";
import { dateText, message } from "./report";
import { type Daily, type Order, chatLink, needed, ordersFor } from "./purchasing";

type Props = {
  data: Daily; saved: (next: Daily) => void; back: () => void; reload: () => void;
  settings: () => void; offline: boolean;
};

function inputs(day: Daily) {
  return day.targets.map(point => Object.fromEntries(Object.entries(point).map(([id, n]) => [id, formatAmount(n)])));
}

// Keep unfinished targets only in this signed-in workspace. A different
// snapshot (new counts, new recipients or another saved plan) invalidates them.
export type OrderDrafts = Map<string, { token: string; fields: ReturnType<typeof inputs> }>;
export const DraftContext = createContext<OrderDrafts | null>(null);

export function Purchase({ data, back, saved, reload, settings, offline }: Props) {
  const [initial, setInitial] = useState(data);
  const [shop, select] = useState(() => Math.max(0, data.points.findIndex(p => p.kamila)));
  const drafts = useContext(DraftContext);
  const [fields, edit] = useState(() => {
    const draft = drafts?.get(data.day);
    return draft?.token === data.token ? draft.fields : inputs(data);
  });
  const [review, preview] = useState(false);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const stale = data.token !== initial.token;
  const disabled = busy || offline || stale;
  const targets = fields.map(amounts);
  const { points, directory, sent } = initial;
  const orders = ordersFor(points, targets, directory.suppliers);
  const pending = orders.filter(o => !o.supplier || !sent[o.supplier.id]);
  const count = pending.reduce((total, o) => total + o.count, 0);
  const lines = points[shop]?.kamila?.lines ?? [];
  const dirty = JSON.stringify(targets) !== JSON.stringify(initial.targets);

  function update(id: string, value: string) {
    const next = fields.map((obj, i) => i === shop ? { ...obj, [id]: value } : obj);
    drafts?.set(initial.day, { token: initial.token, fields: next });
    edit(next);
  }
  function close() {
    if (review) return preview(false);
    if (dirty && !window.confirm("Выйти без сохранения изменений?")) return;
    drafts?.delete(initial.day);
    back();
  }
  function reset(next: Daily) {
    drafts?.delete(next.day);
    setInitial(next);
    edit(inputs(next));
    fail("");
  }
  async function save(id?: string, undo = false) {
    if (disabled) return;
    setBusy(true);
    fail("");
    try {
      const next = id ? await suppliesApi.confirm(initial, id, undo) : await suppliesApi.plan(initial, targets);
      reset(next);
      saved(next);
      preview(true);
      window.scrollTo(0,0);
    } catch (e) {
      fail(message(e));
      if ((e as {status?: number}).status === 409) reload();
    } finally { setBusy(false); }
  }
  return <section className="buy-order">
    <div className="buy-toolbar">
      <h2>{review ? "Сообщения" : "Заказ поставщикам"} <small>{fullDay(initial.day)} {initial.day.slice(0,4)}</small></h2>
      <button className="secondary" disabled={busy} onClick={close}>{review ? "Изменить" : "К отчёту"}</button>
    </div>
    {stale && <div className="rq-update">Данные изменились. Сверьте остатки перед заказом.
      <button className="text-button" onClick={() => { reset(data); preview(false); }}>Загрузить новые данные</button>
    </div>}
    <Message error={error}/>
    {!review ? <>
      <div className="rq-points" role="group" aria-label="Точка заказа">
        {shops.map((s, i) => <button key={s.id} aria-pressed={shop === i} onClick={() => select(i)}>{s.name}</button>)}
      </div>
      <div className="buy-layout">
        <div>
          {lines.length ? <>
            <div className="buy-labels"><span>Товар</span><span>Есть</span><span>Довести до</span><span>Заказать</span></div>
            {lines.map(p => {
              const value = fields[shop][p.id] ?? "";
              const delta = needed(p.amount, value ? numeric(value) : undefined);
              const supplier = directory.suppliers.find(s => s.products.includes(p.id));
              const confirmed = supplier && sent[supplier.id];
              return <div key={p.id} className="buy-target" data-needed={delta > 0 && !confirmed}>
                <span>{p.name}<small>{supplier?.name ?? "Без поставщика"}</small></span>
                <span>{formatAmount(p.amount)}<small>{unitLabel(p.unit)}</small></span>
                {confirmed ? <small>Уже заказано</small> :
                  <Counter product={p} value={value} base={p.amount} section="kamila"
                    update={v => update(p.id, v)}/>}
                <b>{confirmed || !delta ? "–" : formatAmount(delta)}</b>
              </div>;
            })}
            <p className="buy-foot">Здесь только товары с указанным остатком. Введите, сколько должно быть на точке после доставки.</p>
          </> : <p className="buy-none">{locationName(shop)} пока не передала остатки для Камиллы.</p>}
        </div>
        <aside>
          <h3>К заказу</h3>
          {pending.map(o => <div key={o.supplier?.id ?? ""}><span>{o.supplier?.name ?? "Без поставщика"}</span><b>{o.count}</b></div>)}
          {!!Object.keys(sent).length && <div><span>Уже отправлено</span><b>{Object.keys(sent).length}</b></div>}
          <span>Позиций · {count}</span>
          <button type="button" className="primary" disabled={disabled || !(dirty || count || Object.keys(sent).length)}
            onClick={() => save()}>Проверить заказ</button>
        </aside>
      </div>
    </> : <>
      <p className="rq-explain">Заказ сохранён. Проверьте текст и подтвердите отправку в каждом чате WhatsApp.</p>
      <div className="buy-messages">
        {pending.map(o => <Chat key={o.supplier?.id ?? ""} order={o} {...{settings, disabled}}
          confirm={() => o.supplier && save(o.supplier.id)}/>)}
        {Object.entries(sent).map(([id, info]) =>
          <section key={id} className="buy-done">
            <h3>{info.name}</h3>
            <p>Отправку отметил пользователь {info.by} · {dateText(info.at)}</p>
            <pre>{info.message}</pre>
            <button type="button" className="secondary" disabled={disabled}
              onClick={() => save(id, true)}>Снять отметку</button>
          </section>)}
        {!pending.length && !Object.keys(sent).length && <p>Дозаказывать ничего не нужно.</p>}
      </div>
    </>}
  </section>;
}

function Chat({ order, confirm, settings, disabled }: {
  order: Order; confirm: () => void; settings: () => void; disabled: boolean;
}) {
  const [status, say] = useState("");
  const { supplier, message: text } = order;
  const href = supplier?.phone ? chatLink(supplier.phone, text) : "";
  async function copy() {
    try { await navigator.clipboard.writeText(text); say("Текст скопирован"); }
    catch { say("Выделите текст сообщения и скопируйте вручную."); }
  }
  return <section>
    <h3>{supplier?.name ?? "Без поставщика"}</h3>
    <p>{!supplier ? "Назначьте поставщика для этих товаров." : supplier.phone ? "+" + supplier.phone : "Номер WhatsApp не указан."}</p>
    <pre>{text}</pre>
    {status && <small role="status">{status}</small>}
    <div className="rq-actions">
      {supplier && <button className="secondary" disabled={disabled} onClick={copy}>Скопировать</button>}
      {href && !disabled ? <a className="primary" href={href} target="_blank" rel="noopener noreferrer">В WhatsApp</a> :
        <button className="primary" disabled={disabled} onClick={settings}>{supplier ? "Указать номер" : "Поставщики"}</button>}
    </div>
    {supplier && <button type="button" className="buy-mark" disabled={disabled} onClick={confirm}>Отметить отправленным</button>}
  </section>;
}
