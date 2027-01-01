import { useState } from "react";
import { datesInMonth } from "@/lib/month-grid";
import type { PlanRule } from "@/lib/plan-rules";
import { fullDay, num, shops, type Person } from "@/lib/schedule";

type Props = {
  people: Person[]; names: Map<string, string>; from: string; day: string;
  text: string; rules: PlanRule[]; onAdd: (next: string) => void;
};

const kinds = { off: "Выходной", first: "Первая смена", second: "Вторая смена", full: "Полная смена" };

export function PlanWish({ people, names, from, day, text, rules, onAdd }: Props) {
  const dates = datesInMonth(from).filter(d => d >= from);
  const [who, setWho] = useState(people[0]?.id);
  const [date, setDate] = useState(dates.includes(day) ? day : from);
  const [kind, setKind] = useState<PlanRule["kind"]>("off");
  const [shop, setShop] = useState("");
  const [error, setError] = useState("");
  const person = people.find(p => p.id === who) ?? people[0];
  if (!person) return <p role="alert">Сначала выберите сотрудников для расчёта.</p>;

  const pref = person.planPreference;
  const only = pref?.priority === "only" ? pref.shop : undefined;
  const place = kind === "off" || shop === "" ? undefined : Number(shop);
  const line = `${names.get(person.id)} ${kinds[kind].toLowerCase()} ${num(date)}` +
    (place === undefined ? "" : " " + shops[place].name);

  function addWish() {
    const next = text + (text && !text.endsWith("\n") ? "\n" : "") + line;
    if (next.length > 3000) return setError("Сократите текст пожеланий до 3000 символов.");
    const existing = rules.find(r => r.who === person.id && r.day === date);
    if (existing && (existing.kind !== kind || existing.shop !== undefined || place === undefined)) {
      const current = kinds[existing.kind].toLowerCase() + (existing.shop === undefined ? "" : " " + shops[existing.shop].name);
      return setError(`На ${fullDay(date)} уже есть пожелание «${current}». Измените его в тексте.`);
    }
    onAdd(next);
  }

  return (
    <form className="plan-wish" onChange={() => setError("")} onSubmit={e => { e.preventDefault(); addWish(); }}>
      <div className="planner-dates">
        <label>Сотрудник
          <select value={person.id} onChange={e => { setWho(e.target.value); setShop(""); }}>
            {people.map(p => <option key={p.id} value={p.id}>{names.get(p.id)}</option>)}
          </select>
        </label>
        <label>День
          <select value={date} onChange={e => setDate(e.target.value)}>
            {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
          </select>
        </label>
      </div>
      <div className="planner-dates">
        <label>Пожелание
          <select value={kind} onChange={e => setKind(e.target.value as PlanRule["kind"])}>
            {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {kind !== "off" && <label>Точка
          <select value={shop} onChange={e => setShop(e.target.value)}>
            <option value="">Автоматически</option>
            {shops.map((s, i) => (only === undefined || only === i) && <option key={s.id} value={i}>{s.name}</option>)}
          </select>
        </label>}
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary full">Добавить пожелание</button>
      <p>Можно и текстом — «{line}».</p>
    </form>
  );
}
