import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { propose, type Options, type Proposal } from "@/lib/auto-plan";
import { datesInMonth } from "@/lib/month-grid";
import { planNames } from "@/lib/plan-rules";
import {
  type View, type Shift, type Person, add, duration, fullDay, hoursLabel, minutes, monday, monthTitle,
  num, shops, startOfMonth, stepMonth,
} from "@/lib/schedule";
import { hoursFor, assignments } from "@/lib/weekly";
import { Modal } from "./ui";
import type { Mutate } from "./page";

type Props = {
  view: View; focus: string; busy: boolean; mutate: Mutate;
  close: () => void; saved: (day: string) => void;
};
const kindLabel = { off: "Выходной", first: "Первая", second: "Вторая", full: "Полная" };

function preferenceLabel({ planPreference: pref }: Person) {
  const place = pref?.shop !== undefined && shops[pref.shop].name;
  const label = pref?.priority === "only" ? "Только " + place :
    pref?.priority === "prefer" ? "Желательно " + place : place;
  return [label, pref?.onRequest && "По датам"].filter(Boolean).join(" · ");
}

function eligible(person: Person) {
  return !!person.skill && person.badge !== "management";
}

export function AutoPlan({ view, focus, busy, mutate, close, saved }: Props) {
  const today = view.now.slice(0, 10);
  const first = startOfMonth(today);
  const current = startOfMonth(focus < today ? today : focus);
  const [options, setOptions] = useState<Options>(() => ({
    month: current, from: current === first ? today : current, text: "", excluded: [], allowFull: false,
  }));
  const [result, setResult] = useState<Proposal>();
  const [error, setError] = useState("");
  const [day, setDay] = useState(options.from);
  const { month, from, excluded, allowFull, text } = options;
  const months = Array.from({ length: 13 }, (_, i) => stepMonth(first, i));
  if (!months.includes(current)) months.push(current);
  const dates = datesInMonth(month).filter(d => d >= today);
  const people = view.people.filter(p => !p.archived);
  const names = useMemo(() => planNames(view.people), [view.people]);
  const active = people.filter(p => eligible(p) && !excluded.includes(p.id));
  const example = names.get(active[0]?.id) || "Анна";
  const update = (patch: Partial<Options>) => {
    setError("");
    setResult(undefined);
    setOptions(prev => ({ ...prev, ...patch }));
    if (patch.from) setDay(patch.from);
  };

  useEffect(() => {
    setResult(undefined);
    const timer = window.setTimeout(() => {
      const plan = propose(view, view.now, options);
      setResult(plan);
      if (plan.rules.length) setDay(plan.rules[plan.rules.length - 1].day);
    }, options.text ? 220 : 0);
    return () => clearTimeout(timer);
  }, [options, view]);

  async function save() {
    if (!result || result.errors.length || !result.assignments.length || busy) return;
    setError("");
    try {
      if (await mutate(result.change, "График сохранён в черновике")) saved(result.assignments[0].day);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Modal title="Рассчитать график" onClose={close}>
      <div className="auto-plan">
        <fieldset className="planner-settings" disabled={busy}>
          <div className="planner-dates">
            <label>Месяц
              <select value={month} onChange={e => {
                const next = e.target.value;
                update({ month: next, from: next === first ? today : next, text: "" });
              }}>{months.map(m => <option key={m} value={m}>{monthTitle(m)}</option>)}</select>
            </label>
            <label>Начать с
              <select value={from} onChange={e => update({ from: e.target.value })}>
                {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
              </select>
            </label>
          </div>
          <p>До конца месяца по всем точкам. Заполняются только свободные места. Существующие смены сохранятся.</p>
          <label>Пожелания
            <textarea rows={3} maxLength={3000} placeholder={example + " вых " + Math.max(num(from), 9)}
              value={text} onChange={e => update({ text: e.target.value })} />
          </label>
          <p>По одному правилу в строке. После ввода график пересчитается сам.</p>
          <details className="planner-help">
            <summary>Примеры правил</summary>
            <p>{example} вых 9, 12–14<br />{example} первая 15 ST-1<br />{example} вторая 16<br />{example} полная 18</p>
            <p>При совпадении имён укажите номер из списка ниже.</p>
          </details>
          <details className="planner-team">
            <summary>Состав · {active.length} из {people.length}</summary>
            <p>Точки и правила берутся из карточек в «Команде». Для выхода по датам укажите смену в «Пожеланиях».</p>
            {people.map(p => (
              <label key={p.id}>
                <input type="checkbox" disabled={!eligible(p)} checked={eligible(p) && !excluded.includes(p.id)}
                  onChange={e => update({ excluded: e.target.checked ? excluded.filter(id => id !== p.id) : [...excluded, p.id] })} />
                <span>{names.get(p.id)}{p.badge === "management" ? <small>Только вручную</small>
                  : p.planPreference && <small>{preferenceLabel(p)}</small>}</span>
                <small>{p.job}</small>
              </label>
            ))}
          </details>
          <label className="planner-full">
            <input type="checkbox" checked={allowFull} onChange={e => update({ allowFull: e.target.checked })} />
            Полные смены при нехватке людей
          </label>
          <p>Ориентир — 3/1. Не больше трёх дней подряд. После второй смены нельзя ставить первую. Полная занимает обе смены на одной точке.</p>
        </fieldset>
        <div className="planner-result" aria-busy={!result}>
          {!result ? <p role="status">Считаем график…</p> : result.errors.length ? (
            <div className="planner-issues" role="alert">
              <strong>Проверьте условия</strong>
              {result.errors.map((message, index) => <p key={index}>{message}</p>)}
            </div>
          ) : (
            <Preview {...{ view, result, names, from, day, setDay }} />
          )}
        </div>
        <div className="planner-save">
          {error && <p role="alert">{error}</p>}
          {result?.errors.length
            ? <button type="button" className="planner-review" onClick={e =>
              e.currentTarget.closest("dialog")?.querySelector(".planner-issues")?.scrollIntoView({ block: "center" })}>
              Проверьте условия ↓
            </button>
            : <p>Команда увидит изменения только после публикации.</p>}
          <button type="button" className="primary full" onClick={save}
            disabled={busy || !result?.assignments.length || !!result.errors.length}>
            {busy ? "Сохраняем…" : result?.vacancies.length ? "Сохранить черновик с пропусками" : "Сохранить черновик"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Preview({ view, result, names, from, day, setDay }: {
  view: View; result: Proposal; names: Map<string, string>; from: string; day: string; setDay: (day: string) => void;
}) {
  const [load, setLoad] = useState(false);
  const { assignments: added, vacancies, rules } = result;
  const dates = datesInMonth(from).filter(d => d >= from);
  const rows = useMemo(() => {
    const fixed = result.existing.filter(s => s.day >= from && startOfMonth(s.day) === startOfMonth(from));
    const created: Shift[] = added.map((s, i) => ({ ...s, id: "proposal-" + i, note: "" }));
    return fixed.concat(created);
  }, [result, from, added]);
  const loadByPerson = useMemo(() => {
    const totals = new Map<string, { minutes: number; days: Set<string> }>();
    for (const row of rows) {
      if (row.absent) continue;
      const item = totals.get(row.who) ?? { minutes: 0, days: new Set<string>() };
      item.minutes += minutes(row.actual ?? row);
      item.days.add(row.day);
      totals.set(row.who, item);
    }
    return [...totals].sort((a, b) => b[1].minutes - a[1].minutes);
  }, [rows]);
  const show = (date: string) => { setLoad(false); setDay(date); };
  const full = added.filter(s => s.part === 2).length;
  const home = new Map(view.people.map(p => [p.id, p.planPreference?.shop]));
  const away = added.filter(s => home.get(s.who) !== undefined && home.get(s.who) !== s.shop);
  return (
    <>
      <div className="planner-numbers" role="status">
        <span>Новых смен<strong>{added.length}</strong></span>
        <span>Полных<strong>{full}</strong></span>
        <span>Свободно<strong>{vacancies.length}</strong></span>
      </div>
      {!added.length && !vacancies.length && <p>В выбранном периоде нет свободных мест для расчёта.</p>}
      {!!away.length && (
        <details className="planner-vacant">
          <summary>Смены на других точках · {away.length}</summary>
          <div>{away.map(s => (
            <button type="button" key={s.who + s.day} onClick={() => show(s.day)}>
              {names.get(s.who)} · {fullDay(s.day)} · {shops[s.shop].name} вместо {shops[home.get(s.who)!].name}
            </button>
          ))}</div>
        </details>
      )}
      {rules.length > 0 && <div className="planner-rules">{rules.map(r => (
        <button type="button" key={r.who + r.day} onClick={() => show(r.day)}>
          {names.get(r.who)} · {fullDay(r.day)} · {kindLabel[r.kind]}{r.shop !== undefined && " · " + shops[r.shop].name}
        </button>
      ))}</div>}
      {!!vacancies.length && (
        <details className="planner-vacant">
          <summary>Проверить свободные места · {vacancies.length}</summary>
          <p>Проверьте состав, допуски и пожелания.</p>
          <div>{vacancies.map(v => (
            <button type="button" key={v.day + v.shop + v.part + v.mark} onClick={() => show(v.day)}>
              {fullDay(v.day)} · {shops[v.shop].name} · {v.part ? "Вторая" : "Первая"} · {v.mark}
            </button>
          ))}</div>
        </details>
      )}
      <div className="planner-views">
        <button type="button" aria-pressed={!load} onClick={() => setLoad(false)}>По дням</button>
        <button type="button" aria-pressed={load} onClick={() => setLoad(true)}>Нагрузка</button>
      </div>
      {load ? (
        <>
          <p>С {fullDay(from)} до конца месяца, включая ранее назначенные смены.</p>
          <div className="planner-hours">{loadByPerson.map(([id, t]) => (
            <div key={id}><b>{names.get(id) || "Сотрудник"}</b><span>{t.days.size} дн.</span><span>{duration(t.minutes)}</span></div>
          ))}</div>
        </>
      ) : (
        <>
          <div className="planner-day">
            <button type="button" aria-label="Предыдущий день" disabled={day <= from} onClick={() => show(add(day, -1))}><ChevronLeft /></button>
            <select aria-label="День расчёта" value={day} onChange={e => show(e.target.value)}>
              {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
            </select>
            <button type="button" aria-label="Следующий день" disabled={day >= dates[dates.length - 1]} onClick={() => show(add(day, 1))}><ChevronRight /></button>
          </div>
          <div className="planner-grid">
            {shops.map((shop, i) => {
              const pair = hoursFor(view, monday(day), i);
              const today = rows.filter(r => r.day === day && r.shop === i);
              return (
                <section key={shop.id}>
                  <strong>{shop.name}</strong>
                  {pair.map((h, part) => (
                    <div className="planner-pair" key={part}>
                      <small>{part ? "Вторая" : "Первая"} · {hoursLabel(h)}</small>
                      {assignments(today, i, day, part, pair).map((group, pos) => (
                        <span key={pos} className={!group.length ? "open-slot" : ""}>
                          <b>{pos ? "К" : "Э"}</b>
                          {group.length ? group.map(s =>
                            (names.get(s.who) || "Сотрудник") +
                            (s.start === pair[0].start && s.end === pair[1].end ? " · полная" : "")
                          ).join(", ") : "—"}
                        </span>
                      ))}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
          <p>Э — эспрессо, К — касса. Полная смена показана в обеих строках.</p>
        </>
      )}
    </>
  );
}
