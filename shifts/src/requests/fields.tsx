import { useRef } from "react";
import { Minus, Plus, X } from "lucide-react";
import { decimal, formatAmount, increment, unitFor, unitLabel, type Product, type Section } from "./model";

export const numeric = (text: string) => Number(text.replace(",", "."));
export const amounts = (values: Record<string, string>) => Object.fromEntries(
  Object.entries(values).filter(([,v]) => v !== "").map(([k,v]) => [k, numeric(v)]),
);

export function Counter({ product, value, section, update, base }: {
  product: Product; value: string; section: Section; base?: number; update: (value: string) => void;
}) {
  const { name } = product;
  const unit = unitFor(section, product);
  const order = section === "order";
  const step = increment(unit);
  const number = value === "" ? (base ?? 0) : numeric(value);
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
        <input aria-label={(base !== undefined ? "Довести до · " : "") + name + ", " + unitLabel(unit)} type="text" inputMode={fraction ? "decimal" : "numeric"}
          value={value} placeholder={base !== undefined ? formatAmount(base) : order ? "0" : "–"} autoComplete="off" enterKeyHint="done"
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

export function Needs({ values, edit }: { values: string[]; edit: (values: string[]) => void }) {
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
