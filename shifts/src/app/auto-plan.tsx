import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { monthOptions, planDifferences, previewPlan, type PlannerOptions, type PreviewPlan } from "@/lib/plan-preview";
import { savedRules } from "@/lib/plan-settings";
import { datesInMonth } from "@/lib/month-grid";
import { planNames } from "@/lib/plan-rules";
import {
  type View, type Shift, type Person, add, countShifts, duration, fullDay, hoursLabel, minutes, monday, monthTitle,
  num, shops, startOfMonth, stepMonth,
} from "@/lib/schedule";
import { hoursFor, assignments } from "@/lib/weekly";
import { Modal } from "./ui";
import { PriorityDialog, type EditPriority } from "./shop-priority";
import type { Mutate } from "./page";

type Props = {
  view: View; focus: string; busy: boolean; mutate: Mutate;
  close: () => void; saved: (day: string) => void;
};
const kindLabel = { off: "Выходной", first: "Первая", second: "Вторая", full: "Полная" };

function preferenceLabel({ planPreference: pref }: Person) {
  const place = pref?.shop !== undefined && shops[pref.shop].name;
  const label = pref?.priority === "only" ? "Только " + place :
    pref?.priority === "prefer" ? "Желательно " + place : place && "Основная " + place;
  return [label, pref?.onRequest && "По датам"].filter(Boolean).join(" · ");
}

function eligible(person: Person) {
  return !!person.skill && person.badge !== "management";
}

export function AutoPlan({ view, focus, busy, mutate, close, saved }: Props) {
  const today = view.now.slice(0, 10);
  const first = startOfMonth(today);
  const current = startOfMonth(focus < today ? today : focus);
  const [options, setOptions] = useState(() => monthOptions(view, current, today));
  const [settled, setSettled] = useState(options);
  const [edit, setEdit] = useState<EditPriority>();
  const [awayOpen, setAwayOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [day, setDay] = useState(options.from);
  const { month, from, excluded, allowFull, text, mode } = options;
  const result = useMemo(() => settled === options ? previewPlan(view, view.now, options) : undefined,
    [view, settled, options]);
  const months = Array.from({ length: 13 }, (_, i) => stepMonth(first, i));
  if (!months.includes(current)) months.push(current);
  const dates = datesInMonth(month).filter(d => d >= today);
  const people = view.people.filter(p => !p.archived);
  const names = useMemo(() => planNames(view.people), [view.people]);
  const active = people.filter(p => eligible(p) && !excluded.includes(p.id));
  const example = names.get(active[0]?.id) || "Анна";
  const update = (patch: Partial<PlannerOptions>) => {
    setError("");
    setMessage("");
    const next = { ...options, ...patch };
    setOptions(next);
    if (patch.text === undefined || patch.from || !patch.text) setSettled(next);
    if (patch.from) setDay(patch.from);
  };
  function changePriority(who: string, pin = false) {
    const pref = people.find(p => p.id === who)?.planPreference;
    if (pref?.shop === undefined || !pref.priority) return;
    setError("");
    setMessage("");
    setEdit({ who, shop: pref.shop, current: pref.priority, choice: pin ? "only" : pref.priority });
  }

  useEffect(() => {
    if (settled === options) return;
    const timer = window.setTimeout(() => setSettled(options), 220);
    return () => clearTimeout(timer);
  }, [options, settled]);

  useEffect(() => {
    const last = result?.rules.at(-1);
    if (last && last.day >= from) setDay(last.day);
  }, [result, from]);

  async function save() {
    if (!result || result.errors.length || !result.assignments.length || busy) return;
    if (mode === "all" && result.removed.length && !window.confirm(
      `Пересчитать график с ${fullDay(from)} до конца месяца, включая ручные смены?\nСмен в выбранном периоде · ${result.removed.length}. Изменения сохранятся в черновике.`
    )) return;
    setError("");
    try {
      if (await mutate(result.change, "График сохранён в черновике")) saved(result.assignments[0].day);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function clearPlan() {
    if (!result?.removed.length || busy || mode === "fill") return;
    const count = result.removed.length;
    const scope = mode === "all" ? "Все будущие смены, включая ручные и старые" : "Только смены авторасчёта";
    if (!window.confirm(`Очистить график с ${fullDay(from)} до конца месяца?\n${scope} · ${count}.\nЭти назначения будут удалены из черновика. Опубликованный график не изменится.`)) return;
    setError("");
    try {
      if (await mutate({ type: "clearPlan", month, reset: { from, scope: mode, count } })) {
        update({ mode: "auto" });
        setMessage(`Черновик очищен с ${fullDay(from)}. Убрано смен · ${count}. Ниже новый расчёт.`);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
    <Modal title="Рассчитать график" onClose={() => { if (!busy) close(); }}>
      <div className="auto-plan">
        <fieldset className="planner-settings" disabled={busy}>
          <div className="planner-dates">
            <label>Месяц
              <select value={month} onChange={e => {
                update(monthOptions(view, e.target.value, today));
              }}>{months.map(m => <option key={m} value={m}>{monthTitle(m)}</option>)}</select>
            </label>
            <label>Начать с
              <select value={from} onChange={e => {
                const next = e.target.value;
                update({ from: next, text: text === savedRules(view, month, from) ? savedRules(view, month, next) : text });
              }}>
                {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
              </select>
            </label>
          </div>
          <div className="planner-views" role="group" aria-label="Режим расчёта">
            <button type="button" aria-pressed={mode === "fill"} onClick={() => update({ mode: "fill" })}>Дополнить</button>
            <button type="button" aria-pressed={mode !== "fill"} onClick={() => update({ mode: "auto" })}>Пересчитать</button>
          </div>
          {mode === "fill" ? <p>Заполним свободные места до конца месяца. Чтобы заменить назначенные смены, выберите «Пересчитать».</p> : (
            <div className="planner-reset">
              <label>
                <input type="checkbox" checked={mode === "all"}
                  onChange={e => update({ mode: e.target.checked ? "all" : "auto" })} />
                Включить ручные и старые смены
              </label>
              <p>{mode === "auto" ? "Пересчитаем только смены авторасчёта и свободные места." :
                "Пересчитаем все будущие смены на всех точках."} С {fullDay(from)} до конца месяца.</p>
              {!!result?.removed.length && (
                <button type="button" onClick={clearPlan}>Очистить смены · {result.removed.length}</button>
              )}
            </div>
          )}
          {message && <p role="status">{message}</p>}
          <label>Пожелания
            <textarea rows={3} maxLength={3000} placeholder={example + " вых " + Math.max(num(from), 9)}
              value={text} onChange={e => update({ text: e.target.value })} />
          </label>
          <p>По одному правилу в строке. Расчёт обновится сам. Пожелания сохранятся с черновиком.</p>
          <details className="planner-help">
            <summary>Примеры правил</summary>
            <p>{example} вых 9, 12–14<br />{example} первая 15 ST-1<br />{example} вторая 16<br />{example} полная 18</p>
            <p>При совпадении имён укажите номер из списка ниже.</p>
          </details>
          <details className="planner-team">
            <summary>Состав · {active.length} из {people.length}</summary>
            <p>Нажмите на точку, чтобы изменить приоритет в карточке. Для выхода по датам укажите смену в «Пожеланиях».</p>
            {people.map(p => (
              <div key={p.id} className="planner-employee">
              <label>
                <input type="checkbox" disabled={!eligible(p)} checked={eligible(p) && !excluded.includes(p.id)}
                  onChange={e => update({ excluded: e.target.checked ? excluded.filter(id => id !== p.id) : [...excluded, p.id] })} />
                <span>{names.get(p.id)}<small>{p.job}</small></span>
              </label>
              {eligible(p) && p.planPreference?.shop !== undefined ?
                <button type="button" aria-label={names.get(p.id) + " · " + preferenceLabel(p)} onClick={() => changePriority(p.id)}>
                  {preferenceLabel(p)} <Pencil aria-hidden="true" />
                </button> :
                <small>{p.badge === "management" ? "Только вручную" : preferenceLabel(p)}</small>}
              </div>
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
              {mode !== "all" && result.conflictWithSaved && <p>
                {mode === "fill" ? "Выберите «Пересчитать». " : ""}
                Для назначений из прошлой версии отметьте «Включить ручные и старые смены».
              </p>}
            </div>
          ) : (
            <Preview {...{ view, result, names, from, day, setDay, changePriority, awayOpen, setAwayOpen }} />
          )}
        </div>
        <div className="planner-save">
          {error && <p role="alert">{error}</p>}
          {result?.errors.length
            ? <button type="button" className="planner-review" onClick={e =>
              e.currentTarget.closest("dialog")?.querySelector(".planner-issues")?.scrollIntoView({ block: "center" })}>
              Проверьте условия ↓
            </button>
            : <p>{!!result?.removed.length && `Пересчитываем ${countShifts(result.removed.length)}. `}Команда увидит изменения только после публикации.</p>}
          <button type="button" className="primary full" onClick={save}
            disabled={busy || !result?.assignments.length || !!result.errors.length}>
            {busy ? "Сохраняем…" : result?.vacancies.length ? "Сохранить черновик с пропусками" :
              result?.removed.length ? "Сохранить перерасчёт" : "Сохранить черновик"}
          </button>
        </div>
      </div>
    </Modal>
    {edit && <PriorityDialog edit={edit} name={names.get(edit.who)!} mutate={mutate} busy={busy} close={() => setEdit(undefined)} />}
    </>
  );
}

function Preview({ view, result, names, from, day, setDay, changePriority, awayOpen, setAwayOpen }: {
  view: View; result: PreviewPlan; names: Map<string, string>; from: string; day: string; setDay: (day: string) => void;
  changePriority: (who: string, pin: boolean) => void; awayOpen: boolean; setAwayOpen: (open: boolean) => void;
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
  const groups = new Map<string, typeof away>();
  for (const s of away) {
    const shifts = groups.get(s.who) ?? [];
    shifts.push(s);
    groups.set(s.who, shifts);
  }
  const differences = useMemo(() => result.removed.length ? planDifferences(view, result) : [], [view, result]);
  const label = (id?: string) => id ? names.get(id) || "Сотрудник" : "Свободно";
  return (
    <>
      <div className="planner-numbers" role="status">
        <span>{result.removed.length ? "В расчёте" : "Новых смен"}<strong>{added.length}</strong></span>
        <span>Полных<strong>{full}</strong></span>
        <span>Свободно<strong>{vacancies.length}</strong></span>
      </div>
      {!added.length && !vacancies.length && <p>В выбранном периоде нет свободных мест для расчёта.</p>}
      {!!result.removed.length && (differences.length ?
        <details className="planner-vacant">
          <summary>Изменения по позициям · {differences.length}</summary>
          <div>{differences.map((s, i) => (
            <button type="button" key={i} onClick={() => show(s.day)}>
              {fullDay(s.day)} · {shops[s.shop].name} · {s.part ? "Вторая" : "Первая"} · {s.mark}
              <br />{label(s.before)} → {label(s.after)}
            </button>
          ))}</div>
        </details> : <p>Состав смен по позициям не изменился.</p>)}
      {!!away.length && (
        <details className="planner-away" open={awayOpen} onToggle={e => setAwayOpen(e.currentTarget.open)}>
          <summary>Смены на других точках · {away.length}</summary>
          <div>{[...groups].sort((a, b) => b[1].length - a[1].length).map(([who, shifts]) => (
            <div className="away-person" key={who}>
              <details>
                <summary>{names.get(who)} · {shifts.length}</summary>
                <div>{shifts.map(s => (
                  <button type="button" key={s.day} onClick={() => show(s.day)}>
                    {fullDay(s.day)} · {shops[s.shop].name} вместо {shops[home.get(who)!].name}
                  </button>
                ))}</div>
              </details>
              <button type="button" aria-label={names.get(who) + " · Только " + shops[home.get(who)!].name}
                onClick={() => changePriority(who, true)}>Только {shops[home.get(who)!].name}</button>
            </div>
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
