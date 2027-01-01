import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, ListRestart, MapPin, Pencil, Plus,
  SlidersHorizontal, Users,
} from "lucide-react";
import { monthOptions, planDifferences, previewPlan, type PlannerOptions, type PreviewPlan } from "@/lib/plan-preview";
import { savedRules } from "@/lib/plan-settings";
import { preparePlan } from "@/lib/plan-reset";
import { duties } from "@/lib/full-shifts";
import { datesInMonth } from "@/lib/month-grid";
import { parseRules, planNames, type PlanRule } from "@/lib/plan-rules";
import {
  type View, type Shift, type Person, add, countShifts, duration, fullDay, hoursLabel, minutes, monday, monthTitle,
  num, shops, startOfMonth, stepMonth,
} from "@/lib/schedule";
import { hoursFor, assignments } from "@/lib/weekly";
import { Modal } from "./ui";
import { PriorityDialog, type EditPriority } from "./shop-priority";
import { PlanWish } from "./plan-wish";
import type { Mutate } from "./page";

type Props = {
  view: View; focus: string; busy: boolean; mutate: Mutate;
  close: () => void; saved: (day: string) => void;
};
const kindLabel = { off: "Выходной", first: "Первая", second: "Вторая", full: "Полная" };
const titles = {
  home: "Рассчитать график", settings: "Настройки расчёта", team: "Состав команды", wish: "Новое пожелание",
  rules: "Пожелания", changes: "Изменения", away: "На других точках", open: "Свободные места", day: "График",
};
type Panel = keyof typeof titles;
type Navigate = (to: Panel) => void;
const plurals = new Intl.PluralRules("ru");
function vacantLabel(count: number) {
  const form = plurals.select(count);
  return count + (form === "one" ? " свободное место" : form === "few" ? " свободных места" : " свободных мест");
}
function describe(rule: PlanRule, names: Map<string, string>) {
  return [names.get(rule.who), fullDay(rule.day), kindLabel[rule.kind],
    rule.shop !== undefined && shops[rule.shop].name].filter(Boolean).join(" · ");
}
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
  const [calculated, setCalculated] = useState(false);
  const [calculating, beginCalculation] = useTransition();
  const [editWishes, setEditWishes] = useState(false);
  const [edit, setEdit] = useState<EditPriority>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [day, setDay] = useState(options.from);
  const { month, from, excluded, allowFull, text, mode } = options;
  // Only calculate on request. After that, keep this preview current as wishes change.
  const result = useMemo(() => calculated ? previewPlan(view, view.now, settled) : null, [calculated, view, settled]);
  const pending = calculated && settled !== options;
  const months = Array.from({ length: 13 }, (_, i) => stepMonth(first, i));
  if (!months.includes(current)) months.push(current);
  const dates = datesInMonth(month).filter(d => d >= today);
  const people = view.people.filter(p => !p.archived);
  const names = useMemo(() => planNames(view.people), [view.people]);
  const active = people.filter(p => eligible(p) && !excluded.includes(p.id));
  const example = names.get(active[0]?.id) || "Анна";

  // Only one screen scrolls, even for long lists of staff and changes.
  const [path, setPath] = useState<Panel[]>(["home"]);
  const panel = path[path.length - 1];
  const removable = panel === "settings" && mode !== "fill"
    ? preparePlan(view, month, from, view.now, mode).removed.length : 0;
  const body = useRef<HTMLDivElement>(null);
  const savedScroll = useRef<Partial<Record<Panel, number>>>({});
  const [expanded, setExpanded] = useState<string[]>([]);
  const navigate: Navigate = to => {
    savedScroll.current[panel] = body.current?.closest("dialog")?.scrollTop ?? 0;
    delete savedScroll.current[to];
    setPath(prev => [...prev, to]);
  };
  const back = () => setPath(prev => prev.slice(0, -1));
  const showDay = (date: string) => { setDay(date); navigate("day"); };
  useLayoutEffect(() => {
    const dialog = body.current?.closest("dialog");
    if (dialog) dialog.scrollTop = savedScroll.current[panel] ?? 0;
  }, [panel]);

  const update = (patch: Partial<PlannerOptions>, typing = false) => {
    setError("");
    setMessage("");
    const next = { ...options, ...patch };
    setOptions(next);
    if (patch.month) {
      setExpanded([]);
      setCalculated(false);
      setEditWishes(false);
    }
    if (!calculated || !typing || !patch.text) setSettled(next);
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
    if (!pending) return;
    const timer = window.setTimeout(() => setSettled(options), 240);
    return () => clearTimeout(timer);
  }, [options, pending]);

  const lastWishDay = result?.rules.at(-1)?.day;
  useEffect(() => {
    if (lastWishDay && lastWishDay >= from) setDay(lastWishDay);
  }, [lastWishDay, from, settled.text]);

  async function save() {
    if (!result || pending || result.errors.length || !result.assignments.length || busy) return;
    if (mode === "all" && result.removed.length && !window.confirm(
      `Пересчитать график с ${fullDay(from)} до конца месяца, включая ручные смены?\nВ расчёте ${countShifts(result.removed.length)}. Изменения сохранятся в черновике.`
    )) return;
    setError("");
    try {
      if (await mutate(result.change, "График сохранён в черновике")) saved(result.assignments[0].day);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function clearPlan() {
    if (pending || !removable || busy || mode === "fill") return;
    const count = removable;
    const scope = mode === "all" ? "Все будущие смены, включая ручные и старые" : "Только смены авторасчёта";
    if (!window.confirm(`Очистить график с ${fullDay(from)} до конца месяца?\n${scope} · ${count}.\nЭти назначения будут удалены из черновика. Опубликованный график не изменится.`)) return;
    setError("");
    try {
      if (await mutate({ type: "clearPlan", month, reset: { from, scope: mode, count } })) {
        update({ mode: "auto" });
        setMessage(`Черновик очищен с ${fullDay(from)}.`);
        setCalculated(false);
        setEditWishes(false);
        savedScroll.current = {};
        setPath(["home"]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const home = panel === "home";
  const rules = result?.rules ?? [];
  const errors = result?.errors ?? [];
  const title = !home || !result ? titles[panel] : errors.length ? "Проверьте расчёт"
    : result.assignments.length ? "График готов" : "Нет новых смен";
  const showWishes = !result || editWishes || !!errors.length;
  return (
    <>
      <Modal title={title} onClose={() => { if (!busy) home ? close() : back(); }} heading={
        <div className="planner-heading">
          {!home && <button type="button" className="icon" aria-label="Назад" disabled={busy} onClick={back}><ArrowLeft /></button>}
          <h2>{title}</h2>
        </div>
      }>
        <div className="auto-plan" ref={body}>
          {home && (
            <fieldset className="planner-settings" disabled={busy || calculating}>
              <div className="planner-month">
                <label htmlFor="planner-month">Месяц</label>
                <button type="button" onClick={() => navigate("settings")}>
                  <SlidersHorizontal />Настройки расчёта
                </button>
              </div>
              <select id="planner-month" value={month} onChange={e => update(monthOptions(view, e.target.value, today))}>
                {months.map(m => <option key={m} value={m}>{monthTitle(m)}{m === month && from !== month ? " · с " + fullDay(from) : ""}</option>)}
              </select>
              {mode === "all" && <button type="button" className="planner-warning" onClick={() => navigate("settings")}>
                В расчёт включены ручные смены <ChevronRight />
              </button>}
              {showWishes ? <>
                <div className="planner-wish-label">
                  <label htmlFor="plan-text">Пожелания</label>
                  <button type="button" onClick={() => { setSettled(options); navigate("wish"); }} disabled={!active.length}><Plus />Добавить</button>
                </div>
                <textarea id="plan-text" rows={result ? 2 : 3} maxLength={3000}
                  placeholder={`Например, ${example} вых ${Math.max(num(from), 9)}`}
                  value={text} onChange={e => { setEditWishes(true); update({ text: e.target.value }, true); }} />
                {!result && <p className="planner-hint">По одному пожеланию в строке.</p>}
                {result && !errors.length && rules.length > 0 && (
                  <button type="button" className="planner-applied" disabled={pending} onClick={() => rules.length === 1 ? showDay(rules[0].day) : navigate("rules")}>
                    <Check />{rules.length === 1 ? describe(rules[0], names) : `Учтено пожеланий · ${rules.length}`}<ChevronRight />
                  </button>
                )}
              </> : (
                <button type="button" className="planner-link" onClick={() => setEditWishes(true)}>
                  Пожелания<span>{rules.length ? "Учтено · " + rules.length : "Добавить"}</span><Pencil />
                </button>
              )}
              {message && <p role="status">{message}</p>}
            </fieldset>
          )}
          {panel === "wish" && <PlanWish people={active} names={names} from={from} day={day} text={text}
            rules={parseRules(text, view.people, month).rules}
            onAdd={next => { update({ text: next }); back(); }} />}
          {panel === "settings" && (
            <fieldset className="planner-settings planner-options" disabled={busy}>
              <label>Начать с
                <select value={from} onChange={e => {
                  const next = e.target.value;
                  update({ from: next, text: text === savedRules(view, month, from) ? savedRules(view, month, next) : text });
                }}>
                  {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
                </select>
              </label>
              <label>Что менять
                <select value={mode} onChange={e => update({ mode: e.target.value as PlannerOptions["mode"] })}>
                  <option value="fill">Только свободные места</option>
                  <option value="auto">Смены авторасчёта</option>
                  <option value="all">Все смены, включая ручные</option>
                </select>
              </label>
              <p>{mode === "fill" ? "Все назначенные смены останутся на месте." :
                mode === "auto" ? "Заполним пропуски и пересчитаем автоматические смены. Ручные и старые смены сохранятся." :
                  "Пересчитаем и ручные смены, и смены из прошлой версии. Начавшиеся смены сохранятся."}</p>
              <button type="button" className="planner-link" onClick={() => navigate("team")}>
                <Users />Состав<span>{active.length} из {people.length}</span><ChevronRight />
              </button>
              <label className="planner-check">
                <input type="checkbox" checked={allowFull} onChange={e => update({ allowFull: e.target.checked })} />
                Полные смены при нехватке людей
              </label>
              <p>Ориентир — 3/1. После второй смены нельзя ставить первую. Полная смена занимает обе половины дня на одной точке.</p>
              {!!removable && (
                <button type="button" className="planner-clear" disabled={pending} onClick={clearPlan}>
                  Очистить смены с {fullDay(from)} · {removable}
                </button>
              )}
              <button type="button" className="primary full" onClick={back}>Готово</button>
            </fieldset>
          )}
          {panel === "team" && (
            <fieldset className="planner-settings planner-team" disabled={busy}>
              <p>Снимите галочку, чтобы исключить сотрудника из расчёта. Нажмите на точку, чтобы изменить приоритет в карточке.</p>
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
            </fieldset>
          )}
          {result && !["settings", "team", "wish"].includes(panel) && (
            <div className="planner-result" aria-busy={pending}>
              {errors.length ? (
                <div className="planner-issues" role="alert">
                  {errors.map((issue, i) => <p key={i}>{issue}</p>)}
                  {mode !== "all" && result.conflictWithSaved &&
                    <button type="button" onClick={() => navigate("settings")}>Выбрать, какие смены пересчитать <ArrowRight /></button>}
                  {!active.length && <button type="button" onClick={() => navigate("team")}>Выбрать сотрудников <ArrowRight /></button>}
                </div>
              ) : (
                <Preview {...{ view, result, names, from, day, setDay, changePriority, panel, navigate, showDay, pending,
                  expanded, setExpanded }} />
              )}
            </div>
          )}
          {error && <p className="planner-error" role="alert">{error}</p>}
          {home && !result && <div className="planner-save">
            <button type="button" className="primary full" disabled={busy || calculating}
              onClick={() => beginCalculation(() => {
                setSettled(options);
                setEditWishes(false);
                setCalculated(true);
                setMessage("");
              })}>
              {calculating ? "Считаем…" : "Рассчитать"}
            </button>
          </div>}
          {home && result && !errors.length && <div className="planner-save">
            {!result.assignments.length ? (
              <button type="button" className="secondary full" onClick={() => navigate("settings")}>Изменить настройки</button>
            ) : <>
              <button type="button" className="primary full" onClick={save} disabled={busy || pending}>
                {busy ? "Сохраняем…" : pending ? "Считаем…" : "Сохранить черновик"}
              </button>
              <p>Команда увидит график после публикации.</p>
            </>}
          </div>}
        </div>
      </Modal>
      {edit && <PriorityDialog edit={edit} name={names.get(edit.who)!} mutate={mutate} busy={busy} close={() => setEdit(undefined)} />}
    </>
  );
}

function Preview({ view, result, names, from, day, setDay, changePriority, panel, navigate, showDay, pending,
  expanded, setExpanded }: {
  view: View; result: PreviewPlan; names: Map<string, string>; from: string; day: string; setDay: (day: string) => void;
  changePriority: (who: string, pin: boolean) => void; panel: Panel; navigate: Navigate;
  showDay: (date: string) => void; pending: boolean;
  expanded: string[]; setExpanded: (ids: string[]) => void;
}) {
  const { assignments: added, vacancies, rules } = result;
  const differences = useMemo(() => result.removed.length ? planDifferences(view, result) : [], [view, result]);
  const fixedCount = useMemo(() => duties(result.existing.filter(s =>
    !s.absent && s.day >= from && startOfMonth(s.day) === startOfMonth(from)), view).length, [result, from, view]);
  const home = new Map(view.people.map(p => [p.id, p.planPreference?.shop]));
  const away = added.filter(s => home.get(s.who) !== undefined && home.get(s.who) !== s.shop);
  const label = (id?: string) => id ? names.get(id) || "Сотрудник" : "Свободно";
  if (panel === "home") {
    return (
      <fieldset className="planner-settings planner-summary" disabled={pending}>
        <div className="planner-totals" aria-live="polite">
          <button type="button" onClick={() => navigate("day")} aria-label={"Смены и нагрузка · " + countShifts(added.length + fixedCount)}>
            <strong>{added.length + fixedCount}</strong><ArrowRight />
            <span>Смены и нагрузка</span>
          </button>
          {vacancies.length ? (
            <button type="button" className="planner-vacant" onClick={() => navigate("open")}
              aria-label={"Свободные места · Проверить " + vacantLabel(vacancies.length)}>
              <strong>{vacancies.length}</strong><ArrowRight />
              <span>Свободные места</span>
            </button>
          ) : (
            <div className="planner-covered">
              <Check /><span>{!added.length ? "График уже заполнен" : "Все места закрыты"}</span>
            </div>
          )}
        </div>
        {!!differences.length && (
          <button type="button" className="planner-link" onClick={() => navigate("changes")}>
            <ListRestart />Изменения<span>{differences.length}</span><ChevronRight />
          </button>
        )}
        {!!away.length && (
          <button type="button" className="planner-link" onClick={() => navigate("away")}>
            <MapPin />На других точках<span>{countShifts(away.length)}</span><ChevronRight />
          </button>
        )}
      </fieldset>
    );
  }
  if (panel === "day") return <DayPreview {...{ view, result, names, from, day, setDay }} />;
  if (panel === "away") {
    const groups = new Map<string, typeof away>();
    for (const s of away) {
      const shifts = groups.get(s.who) ?? [];
      shifts.push(s);
      groups.set(s.who, shifts);
    }
    return (
      <div className="planner-away">
        <p>{away.length ? "Нажмите на имя, чтобы посмотреть даты. «Закрепить» оставит сотрудника на одной точке." : "Все смены на своих точках."}</p>
        {[...groups].sort((a, b) => b[1].length - a[1].length).map(([who, shifts]) => (
          <div className="away-person" key={who}>
            <details open={expanded.includes(who)}>
              <summary onClick={event => {
                event.preventDefault();
                setExpanded(expanded.includes(who) ? expanded.filter(id => id !== who) : [...expanded, who]);
              }}><ChevronRight />{names.get(who)} <small>· {countShifts(shifts.length)}</small></summary>
              {shifts.map(s => (
                <button type="button" className="planner-row" key={s.day} onClick={() => showDay(s.day)}>
                  {fullDay(s.day)} · {shops[s.shop].name} вместо {shops[home.get(who)!].name}<ChevronRight />
                </button>
              ))}
            </details>
            <button type="button" aria-label={names.get(who) + " · Закрепить за " + shops[home.get(who)!].name}
              onClick={() => changePriority(who, true)}>Закрепить за {shops[home.get(who)!].name}</button>
          </div>
        ))}
      </div>
    );
  }
  if (panel === "rules") return rules.map(r => (
    <button className="planner-row" type="button" key={r.who + r.day} onClick={() => showDay(r.day)}>
      {describe(r, names)}<ChevronRight />
    </button>
  ));
  if (panel === "changes") return differences.map((s, i) => (
    <button className="planner-row" type="button" key={i} onClick={() => showDay(s.day)}>
      <span><small>{fullDay(s.day)} · {shops[s.shop].name} · {s.part ? "Вторая" : "Первая"} · {s.mark}</small>
        {label(s.before)} → {label(s.after)}
      </span><ChevronRight />
    </button>
  ));
  return (
    <>
      <p>Проверьте состав и допуски. Свободные места можно заполнить вручную в черновике.</p>
      {vacancies.map(v => (
        <button className="planner-row" type="button" key={v.day + v.shop + v.part + v.mark} onClick={() => showDay(v.day)}>
          <span>{fullDay(v.day)} · {shops[v.shop].name}
            <small>{v.part ? "Вторая" : "Первая"} · {hoursLabel(v)} · {v.mark === "К" ? "Касса" : "Эспрессо"}</small>
          </span><ChevronRight />
        </button>
      ))}
    </>
  );
}

function DayPreview({ view, result, names, from, day, setDay }: {
  view: View; result: PreviewPlan; names: Map<string, string>; from: string; day: string; setDay: (day: string) => void;
}) {
  const [load, setLoad] = useState(false);
  const dates = datesInMonth(from).filter(d => d >= from);
  const rows = useMemo(() => {
    const fixed = result.existing.filter(s => s.day >= from && startOfMonth(s.day) === startOfMonth(from));
    const created: Shift[] = result.assignments.map((s, i) => ({ ...s, id: "proposal-" + i, note: "" }));
    return fixed.concat(created);
  }, [result, from]);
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
  const full = result.assignments.filter(s => s.part === 2).length;
  return (
    <>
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
            <button type="button" aria-label="Предыдущий день" disabled={day <= from} onClick={() => setDay(add(day, -1))}><ChevronLeft /></button>
            <select aria-label="День расчёта" value={day} onChange={e => setDay(e.target.value)}>
              {dates.map(d => <option key={d} value={d}>{fullDay(d)}</option>)}
            </select>
            <button type="button" aria-label="Следующий день" disabled={day >= dates[dates.length - 1]} onClick={() => setDay(add(day, 1))}><ChevronRight /></button>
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
                          ).join(", ") : "Свободно"}
                        </span>
                      ))}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
          <p>Э — эспрессо, К — касса. {!!full && `Полных смен в расчёте · ${full}.`}</p>
        </>
      )}
    </>
  );
}
