import { Minus, Plus } from "lucide-react";
import { groups, type Card } from "./catalog";
import { measures, plural } from "./measures";

type Props = {
  card: Card; variant: number; times: number;
  setVariant: (v:number) => void; setTimes: (n:number) => void;
  openBase: (id:string) => void;
};

export function Recipe({card, variant, times, setVariant, setTimes, openBase}: Props) {
  const serving = card.variants[variant];
  const { values, total, extra } = measures(serving.items, times);
  const prepped = card.group === "prep";
  const portions = times * (card.batch ?? 1);
  const label = prepped && !card.batch
    ? plural(times, ["замес","замеса","замесов"])
    : plural(portions, ["порция","порции","порций"]);
  const portionNote = times > 1 && !prepped;
  return <article className="recipe" aria-label={card.name}>
    <header className="recipe-heading">
      <p>{groups[card.group]}<small>Скриншоты запрещены</small></p>
      <h1>{card.name}</h1>
    </header>
    {card.variants.length > 1 && <div className="recipe-sizes" role="group" aria-label="Вариант">
      {card.variants.map((v,i) => <button key={v.label} type="button" aria-pressed={i === variant}
        onClick={() => setVariant(i)}>{v.label}</button>)}
    </div>}
    <div className="recipe-body">
      <section>
        <div className="recipe-sub">
          <h2>Состав</h2>
          {total && <div className="amount" role="group" aria-label="Количество">
            <button type="button" onClick={() => setTimes(times - 1)} aria-label="Уменьшить количество"
              disabled={times <= 1}><Minus /></button>
            <b aria-live="polite">{portions} {label}</b>
            <button type="button" onClick={() => setTimes(times + 1)} aria-label="Увеличить количество"
              disabled={times >= 10}><Plus /></button>
          </div>}
        </div>
        <dl className="doses">
          {serving.items.map((d,i) => <div className="dose" key={d.name}>
            <dt>{d.ref ? <button type="button" aria-label={"Открыть рецепт · " + d.name}
              onClick={() => openBase(d.ref!)}>{d.name}</button>
              : d.name.replace(/· ([12])×$/,(_,n) => "· " + (Number(n)*times) + "×")}</dt>
            <dd className={d.amount === null ? "free-dose" : ""}>{values[i]}</dd>
          </div>)}
          {total && <div className="dose sum-row">
            <dt>Итого{extra && <span> {extra}</span>}</dt><dd aria-live="polite">{total}</dd>
          </div>}
        </dl>
        {card.note && <p className={total ? "method-foot" : "dose-caution"}>{card.note}</p>}
      </section>
      <section>
        <div className="recipe-sub">
          <h2>{card.advised ? "Как приготовить" : "Приготовление"}</h2>
          {serving.temp && <b className="heat">{serving.temp}</b>}
        </div>
        {(card.advised || portionNote) && <p className="advice">{card.advised
          ? (portionNote ? "Рекомендация для каждой порции" : "Совет бариста")
          : "Порядок действий для каждой порции"}</p>}
        <ol className="steps">{card.steps.map((s,i) => <li key={i}>{s.replace("{temp}",serving.temp ?? "")}</li>)}</ol>
        <aside className="bar-tip">
          <b>Подсказка</b>
          <p>{card.tip}</p>
        </aside>
      </section>
    </div>
  </article>;
}
