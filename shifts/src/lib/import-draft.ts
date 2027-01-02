import { check } from "./events";
import {
  type Change, type Data, type Hours, type Shift, byDate, endTime, monday, parseTime,
  planned, shops, started, startOfMonth, validDay,
} from "./schedule";
import { canStaff } from "./skills";
import { assignments, hoursFor, sameHours } from "./weekly";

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

export function matchesImport(a: Shift, b: Shift) {
  return a.day === b.day && a.shop === b.shop && a.who === b.who && a.mark === b.mark && sameHours(a,b);
}

// Each half has two places. The letters describe the work, not unique slots.
// Count full shifts in both halves and count a repeated import only once.
function occupied(rows: Shift[], pair: Hours[], candidate: Shift, period: ImportItem["period"], incoming: Shift[]) {
  const { shop, day, mark } = candidate;
  for (const part of period === 2 ? [0, 1] : [period]) {
    const [espresso, cashier] = assignments(rows, shop, day, part, pair);
    if (espresso.length + cashier.length > 2) return true;
  }
  // An unlisted correction/absence cannot be replaced. A custom duty can
  // also extend into a neighbouring period outside its normal column.
  return rows.some(s => {
    if (s.shop !== shop || (s.mark !== mark && s.mark !== "Э/К")) return false;
    const custom = !pair.some(part => sameHours(s,part)) && !(s.start === pair[0].start && s.end === pair[1].end);
    if (s.actual && overlaps(candidate,s.actual) && !overlaps(candidate,s)) return true;
    return (custom || s.actual || s.absent) && overlaps(candidate,s) && !incoming.some(x => matchesImport(x,s));
  });
}

// Both preview and commit operate on IDs. Never assign by text or modify a
// previously saved week while validating another row of the incoming month.
export function validateImport(data: Data, month: string, items: ImportItem[], now: string, mode: "add" | "replace" = "add"): string[] {
  if (!validDay(month) || month !== startOfMonth(month)) return items.map(() => "Выберите месяц.");
  const staff = new Map(data.people.filter(p => !p.archived).map(p => [p.id, p]));
  const errors = items.map(() => "");
  const days = new Map<string, { row: Shift; index: number; period: ImportItem["period"] }[]>();
  items.forEach((item, index) => {
    const { day, shop, period, mark } = item;
    if (!validDay(day) || startOfMonth(day) !== month) errors[index] = "Дата вне выбранного месяца.";
    else if (!Number.isInteger(shop) || shop < 0 || shop >= shops.length) errors[index] = "Проверьте точку.";
    else if (period !== 0 && period !== 1 && period !== 2) errors[index] = "Проверьте смену.";
    else if (mark !== "Э" && mark !== "К") errors[index] = "Выберите позицию.";
    else {
      const group = days.get(day) ?? [];
      group.push({ row: shiftFor(data, item), index, period });
      days.set(day, group);
    }
  });

  for (const [day, group] of days) {
    const week = monday(day);
    const live = data.live.filter(s => s.day === day);
    const rows = data.drafts[week]?.filter(s => s.day === day) ?? live;
    const incoming = group.map(x => x.row);
    const counts = shops.map(() => [0,0]);
    for (const { row, period } of group) {
      if (period !== 1) counts[row.shop][0]++;
      if (period !== 0) counts[row.shop][1]++;
    }
    const additions = incoming.filter(x => !rows.some(s => matchesImport(s,x)));
    const draftAfter = [...rows, ...additions];
    const liveAfter = rows === live ? draftAfter : [...live, ...additions.filter(x => !live.some(s => matchesImport(s,x)))];
    for (const { row, index, period } of group) {
      const { shop, who, mark } = row;
      const pair = hoursFor(data, week, shop);
      const person = staff.get(who);
      if (rows.some(s => matchesImport(s,row)))
        errors[index] = duplicate;
      else if (!person) errors[index] = "Выберите действующего сотрудника.";
      else if (!canStaff(person, mark)) errors[index] = "Нет допуска к этой позиции.";
      else if (started(row, now)) errors[index] = "Смена уже началась.";
      else if (period === 2 && pair[0].end !== pair[1].start) errors[index] = "Между сменами есть перерыв.";
      // A replacement can explicitly put morning and evening at different
      // shops. Only do this for two supplied halves, never a retained duty.
      else if (group.some(x => {
        if (x.index === index || x.row.who !== who) return false;
        if (mode === "replace" && x.row.shop !== shop && period !== 2 && x.period !== 2 && period !== x.period)
          return overlaps(row,x.row);
        return sameDayConflict(row,x.row,pair);
      }))
        errors[index] = "В таблице у сотрудника две несовместимые смены.";
      else if ((period !== 1 && counts[shop][0] > 2) || (period !== 0 && counts[shop][1] > 2))
        errors[index] = "В таблице больше двух сотрудников на одну смену.";
      else if (rows.some(s => sameDayConflict(row, s, pair)) || (rows !== live && live.some(s => sameDayConflict(row, s, pair))))
        errors[index] = "У сотрудника уже есть смена в этот день.";
      else if ((rows.length && occupied(draftAfter, pair, row, period, incoming)) ||
        (rows !== live && live.length && occupied(liveAfter, hoursFor(data, week, shop, true), row, period, incoming)))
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
