import { check } from "./events";
import {
  type Change, type Data, type Hours, type Shift, byDate, endTime, monday, parseTime,
  planned, shops, started, startOfMonth, validDay,
} from "./schedule";
import { canStaff } from "./skills";
import { hoursFor, periodSlots, sameHours } from "./weekly";

export type ImportItem = { day: string; shop: number; period: 0 | 1 | 2; mark: "Э" | "К"; who: string };
type Draft = Extract<Change, { type: "importDraft" }>;
const duplicate = "Уже в графике";

export function shiftFor(data: Data, { day, shop, period, mark, who }: ImportItem): Shift {
  const [first, second] = hoursFor(data, monday(day), shop);
  return {
    id: "", day, shop, mark, who, note: "",
    start: period === 1 ? second.start : first.start,
    end: period === 0 ? first.end : second.end,
  };
}

function overlaps(a: Hours, b: Hours) {
  return parseTime(a.start) < endTime(b) && parseTime(b.start) < endTime(a);
}

// Two neighbouring halves at one point are a full day, even with a role change.
function sameDayConflict(a: Shift, b: Shift, pair: Hours[]) {
  if (a.who !== b.who) return false;
  if (a.shop !== b.shop || b.actual || b.absent || pair[0].end !== pair[1].start) return true;
  return !(sameHours(a, pair[0]) && sameHours(b, pair[1]) || sameHours(a, pair[1]) && sameHours(b, pair[0]));
}

function occupied(rows: Shift[], pair: Hours[], candidate: Shift, period: ImportItem["period"]) {
  const { shop, day, mark } = candidate;
  for (const part of period === 2 ? [0, 1] : [period]) {
    const { empty } = periodSlots(rows, shop, day, part, pair);
    if (!empty.some(s => s.mark === mark)) return true;
  }
  // An individually timed duty can extend into the next period.
  return rows.some(s => s.shop === shop && (s.mark === mark || s.mark === "Э/К") &&
    (overlaps(candidate, s) || (s.actual && overlaps(candidate, s.actual))));
}

// Both preview and commit operate on IDs. Never assign by text or modify a
// previously saved week while validating another row of the incoming month.
export function validateImport(data: Data, month: string, items: ImportItem[], now: string): string[] {
  if (!validDay(month) || month !== startOfMonth(month)) return items.map(() => "Выберите месяц.");
  const staff = new Map(data.people.filter(p => !p.archived).map(p => [p.id, p]));
  const errors = items.map(() => "");
  const days = new Map<string, { row: Shift; index: number }[]>();
  items.forEach((item, index) => {
    const { day, shop, period, mark } = item;
    if (!validDay(day) || startOfMonth(day) !== month) errors[index] = "Дата вне выбранного месяца.";
    else if (!Number.isInteger(shop) || shop < 0 || shop >= shops.length) errors[index] = "Проверьте точку.";
    else if (period !== 0 && period !== 1 && period !== 2) errors[index] = "Проверьте смену.";
    else if (mark !== "Э" && mark !== "К") errors[index] = "Выберите позицию.";
    else {
      const group = days.get(day) ?? [];
      group.push({ row: shiftFor(data, item), index });
      days.set(day, group);
    }
  });

  for (const [day, group] of days) {
    const week = monday(day);
    const live = data.live.filter(s => s.day === day);
    const rows = data.drafts[week]?.filter(s => s.day === day) ?? live;
    for (const { row, index } of group) {
      const { shop, who, mark } = row;
      const { period } = items[index];
      const pair = hoursFor(data, week, shop);
      const person = staff.get(who);
      if (rows.some(s => s.who === who && s.shop === shop && s.mark === mark && sameHours(s, row)))
        errors[index] = duplicate;
      else if (!person) errors[index] = "Выберите действующего сотрудника.";
      else if (!canStaff(person, mark)) errors[index] = "Нет допуска к этой позиции.";
      else if (started(row, now)) errors[index] = "Смена уже началась.";
      else if (period === 2 && pair[0].end !== pair[1].start) errors[index] = "Между сменами есть перерыв.";
      else if (group.some(x => x.index !== index && x.row.shop === shop && x.row.mark === mark && overlaps(row, x.row)))
        errors[index] = "В таблице несколько назначений на одну позицию.";
      else if (group.some(x => x.index !== index && sameDayConflict(row, x.row, pair)))
        errors[index] = "В таблице у сотрудника две несовместимые смены.";
      else if (rows.some(s => sameDayConflict(row, s, pair)) || (rows !== live && live.some(s => sameDayConflict(row, s, pair))))
        errors[index] = "У сотрудника уже есть смена в этот день.";
      else if (occupied(rows, pair, row, period) || (rows !== live && occupied(live, hoursFor(data, week, shop, true), row, period)))
        errors[index] = "Позиция уже занята.";
    }
  }
  return errors;
}

export function applyImportDraft(data: Data, { month, people, slots }: Draft, now: string, uid: () => string) {
  check(validDay(month) && month === startOfMonth(month), "Выберите месяц.");
  check(Array.isArray(slots) && slots.length > 0 && slots.length <= 31 * shops.length * 4, "Проверьте количество назначений.");
  const staff = new Set(data.people.filter(p => !p.archived).map(p => p.id));
  check(Array.isArray(people) && people.length && people.length <= staff.size && new Set(people).size === people.length &&
    people.every(id => staff.has(id)), "Проверьте список сотрудников.");
  const items = slots.map(slot => {
    check(Array.isArray(slot) && slot.length === 5, "Проверьте назначение.");
    const [date, shop, period, mark, index] = slot;
    check(Number.isInteger(date) && date >= 1 && date <= 31, "Проверьте число месяца.");
    check(Number.isInteger(index) && index >= 0 && index < people.length, "Выберите сотрудника.");
    return { day: month.slice(0, 8) + String(date).padStart(2, "0"), shop, period, mark, who: people[index] };
  });
  const problem = validateImport(data, month, items, now).find(Boolean);
  check(!problem, problem ?? "");

  const weeks = new Map<string, Shift[]>();
  for (const item of items) {
    const week = monday(item.day);
    if (!weeks.has(week)) weeks.set(week, planned(data, week).slice());
    weeks.get(week)!.push({ ...shiftFor(data, item), id: uid() });
  }
  for (const [week, rows] of weeks) data.drafts[week] = rows.sort(byDate);
}
