import { check } from "./events";
import { duties } from "./full-shifts";
import {
  type Change, type Data, type PlanPreference, type Shift, add, byDate, changes, fullDay, isMorning,
  monday, planned, shops, started, startOfMonth, validDay,
} from "./schedule";
import { canStaff, staffLabels } from "./skills";
import { parseRules } from "./plan-rules";
import { hoursFor, patternChanges, periodSlots } from "./weekly";
import { preparePlan } from "./plan-reset";
import { updatePlanSettings } from "./plan-settings";

type Plan = Extract<Change, { type: "planDraft" }>;

// Shared by profile edits and roster import. Only store the allowed settings.
export function cleanPlanPreference(value: unknown): PlanPreference | undefined {
  if (value === undefined) return;
  check(
    value && typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).every(key => ["shop", "priority", "onRequest"].includes(key)),
    "Проверьте настройки автографика.",
  );
  const { shop, priority, onRequest } = value as PlanPreference;
  check(
    (shop === undefined && priority === undefined) ||
      (shop !== undefined && Number.isInteger(shop) && shop >= 0 && shop < shops.length &&
        (priority === "only" || priority === "primary" || priority === "prefer")),
    "Выберите точку и приоритет вместе.",
  );
  check(onRequest === undefined || onRequest === true, "Проверьте режим работы по заявке.");
  if (shop === undefined && !onRequest) return;
  return { ...(shop !== undefined ? { shop, priority } : {}), ...(onRequest ? { onRequest } : {}) };
}

function requestRules(data: Data, month: string, text?: string) {
  check(text === undefined || (typeof text === "string" && text.length <= 3000), "Проверьте текст пожеланий.");
  if (!text) return [];
  // Parse the same display names, namesake numbers and legacy names as in the admin view.
  const labels = staffLabels(data.people);
  const people = data.people.map(p => ({ ...p, name: labels.get(p.id)!.name, priorName: p.name }));
  const { rules, errors } = parseRules(text, people, month);
  check(!errors.length, "Проверьте пожелания и пересчитайте график.");
  return rules;
}

export function applyPlan(
  data: Data, plan: Extract<Change, { type: "planDraft" | "clearPlan" }>, now: string, uid: () => string,
) {
  if (plan.type === "planDraft" && plan.reset === undefined) return addPlanDraft(data, plan, now, uid);
  const { month, reset } = plan;
  check(validDay(month) && month === startOfMonth(month), "Выберите месяц.");
  check(
    reset && validDay(reset.from) && reset.from >= now.slice(0, 10) && startOfMonth(reset.from) === month,
    "Выберите дату в этом месяце не раньше сегодняшнего дня.",
  );
  check(reset.scope === "auto" || reset.scope === "all", "Укажите, какие смены пересчитать.");
  check(
    Number.isSafeInteger(reset.count) && reset.count >= (plan.type === "clearPlan" ? 1 : 0),
    "Проверьте количество смен.",
  );

  // Stage both removal and allocation. Nothing in the source is written until
  // every new assignment and the confirmed number of removed rows check out.
  const { data: next, removed } = preparePlan(data, month, reset.from, now, reset.scope);
  check(removed.length === reset.count, "Количество смен изменилось. Пересчитайте график.");
  if (plan.type === "planDraft") addPlanDraft(next, plan, now, uid, removed);
  for (const [week, rows] of Object.entries(next.drafts)) {
    if (rows !== data.drafts[week] && !changes(next, week).total && !patternChanges(next, week).length) {
      delete next.drafts[week];
    }
  }
  data.drafts = next.drafts;
  if (next.planSettings) data.planSettings = next.planSettings;
}

function addPlanDraft(data: Data, plan: Plan, now: string, uid: () => string, removed: Shift[] = []) {
  const { month, people, slots, requestText, reset } = plan;
  check(validDay(month) && month === startOfMonth(month), "Выберите месяц.");
  check(
    Array.isArray(slots) && slots.length > 0 && slots.length <= 31 * shops.length * 4,
    "Проверьте количество назначений.",
  );
  const staff = new Map(data.people.filter((p) => !p.archived).map((p) => [p.id, p]));
  check(
    Array.isArray(people) && people.length > 0 && people.length <= staff.size &&
      new Set(people).size === people.length && people.every((id) => typeof id === "string" && staff.has(id)),
    "Проверьте список сотрудников.",
  );

  const requests = requestRules(data, month, requestText);
  const settings = updatePlanSettings(data, { month, settings: plan.settings, reset }, requests, now);

  // A separate clear followed by recalculation can also restore a live shift.
  // Never reuse an ID that remains assigned in the effective draft.
  const reusable = reset ? removed.concat(data.live.filter(s =>
    s.day >= reset.from && startOfMonth(s.day) === month && !s.actual && !s.absent && !started(s, now)
  )) : [];

  // Copy on first use, including adjacent weeks needed only for rest checks.
  // Never push into a stored draft or sort it before the entire batch has passed.
  const weeks = new Map<string, Shift[]>();
  const touched = new Set<string>();
  function rowsFor(week: string) {
    if (!weeks.has(week)) weeks.set(week, planned(data, week).slice());
    return weeks.get(week)!;
  }
  function dutiesOn(day: string, who: string) {
    return rowsFor(monday(day)).filter((s) => s.day === day && s.who === who);
  }
  function covers(s: Shift, period: 0 | 1) {
    const pair = hoursFor(data, monday(s.day), s.shop);
    if (s.start === pair[0].start && s.end === pair[1].end) return true;
    return isMorning(s, pair) === (period === 0);
  }

  for (const slot of slots) {
    check(Array.isArray(slot) && slot.length === 5, "Проверьте назначение.");
    const [date, shop, period, mark, index] = slot;
    check(Number.isInteger(date) && date >= 1 && date <= 31, "Проверьте число месяца.");
    const day = month.slice(0, 8) + String(date).padStart(2, "0");
    check(validDay(day), "В выбранном месяце нет такой даты.");
    check((!reset || day >= reset.from) && (!plan.settings || day >= plan.settings.from), "Смена раньше начальной даты расчёта.");
    check(Number.isInteger(shop) && shop >= 0 && shop < shops.length, "Выберите точку.");
    check(period === 0 || period === 1 || period === 2, "Выберите смену.");
    check(mark === "Э" || mark === "К", "Выберите позицию.");
    check(Number.isInteger(index) && index >= 0 && index < people.length, "Выберите сотрудника.");
    const who = people[index];
    const person = staff.get(who)!;
    check(!plan.settings?.excluded.includes(who), "Сотрудник исключён из расчёта.");
    check(!plan.settings || plan.settings.allowFull || period !== 2 ||
      requests.some(r => r.who === who && r.day === day && r.kind === "full"), "Полные смены отключены.");
    check(person.badge !== "management", "Сотрудников УК можно назначать только вручную.");
    check(canStaff(person, mark), "Нет допуска к этой позиции.");
    const label = person.name + " · " + fullDay(day) + ". ";
    const pref = person.planPreference;
    check(pref?.priority !== "only" || pref.shop === shop, label + "Для автографика выбрана другая точка.");
    if (pref?.onRequest) {
      const kind = ["first", "second", "full"][period];
      check(
        requests.some(r => r.who === who && r.day === day && r.kind === kind &&
          (r.shop === undefined || r.shop === shop)),
        label + "Укажите эту смену в пожеланиях.",
      );
    }

    const week = monday(day);
    const rows = rowsFor(week);
    const pair = hoursFor(data, week, shop);
    check(period !== 2 || pair[0].end === pair[1].start, "Между сменами есть перерыв.");
    const item: Shift = {
      id: uid(), who, shop, day, mark, note: "", autoPlanned: true,
      start: pair[period === 1 ? 1 : 0].start,
      end: pair[period === 0 ? 0 : 1].end,
    };
    check(!started(item, now), "Смена уже началась. Пересчитайте график.");
    for (const part of period === 2 ? [0, 1] : [period]) {
      const { empty } = periodSlots(rows, shop, day, part, pair);
      check(empty.some((s) => s.mark === mark), "Позиция уже занята. Пересчитайте график.");
    }

    check(!dutiesOn(day, who).length, label + "На этот день уже есть смена.");
    let run = 1;
    for (const direction of [-1, 1]) {
      for (let distance = 1; distance <= 3; distance++) {
        const adjacent = dutiesOn(add(day, direction * distance), who);
        if (!adjacent.length) break;
        if (distance === 1) {
          const earlier = direction < 0;
          const conflict = earlier
            ? period !== 1 && adjacent.some((s) => covers(s, 1))
            : period !== 0 && adjacent.some((s) => covers(s, 0));
          check(!conflict, label + "После вечерней смены нельзя поставить утреннюю.");
        }
        check(++run <= 3, label + "Получится больше трёх рабочих дней подряд.");
      }
    }
    const old = reusable.find(s =>
      s.day === day && s.who === who && s.shop === shop && s.mark === mark &&
      s.start === item.start && s.end === item.end && !rows.some(r => r.id === s.id),
    );
    if (old) {
      item.id = old.id;
      item.note = old.note;
    }
    rows.push(item);
    touched.add(week);
  }

  // Only persist wishes that match the entire resulting schedule, including
  // retained manual appointments. A failed check must also roll back removals.
  if (settings) for (const r of requests) {
    const assigned = duties(dutiesOn(r.day, r.who), data);
    const shift = assigned[0];
    const kind = !shift ? "off" : shift.full ? "full" :
      isMorning(shift, hoursFor(data, monday(r.day), shift.shop)) ? "first" : "second";
    check(assigned.length <= 1 && kind === r.kind && (r.shop === undefined || r.shop === shift?.shop),
      "График не соответствует пожеланиям. Пересчитайте его.");
  }
  const drafts = { ...data.drafts };
  for (const week of touched) drafts[week] = rowsFor(week).sort(byDate);
  data.drafts = drafts;
  if (settings) data.planSettings = settings;
}
