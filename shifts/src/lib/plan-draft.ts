import { check } from "./events";
import {
  type Change, type Data, type Shift, add, byDate, fullDay, isMorning,
  monday, planned, shops, started, startOfMonth, validDay,
} from "./schedule";
import { canStaff } from "./skills";
import { hoursFor, periodSlots } from "./weekly";

type Plan = Extract<Change, { type: "planDraft" }>;

export function addPlanDraft(data: Data, { month, people, slots }: Plan, now: string, uid: () => string) {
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
    check(Number.isInteger(shop) && shop >= 0 && shop < shops.length, "Выберите точку.");
    check(period === 0 || period === 1 || period === 2, "Выберите смену.");
    check(mark === "Э" || mark === "К", "Выберите позицию.");
    check(Number.isInteger(index) && index >= 0 && index < people.length, "Выберите сотрудника.");
    const who = people[index];
    check(canStaff(staff.get(who), mark), "Нет допуска к этой позиции.");

    const week = monday(day);
    const rows = rowsFor(week);
    const pair = hoursFor(data, week, shop);
    check(period !== 2 || pair[0].end === pair[1].start, "Между сменами есть перерыв.");
    const item: Shift = {
      id: uid(), who, shop, day, mark, note: "",
      start: pair[period === 1 ? 1 : 0].start,
      end: pair[period === 0 ? 0 : 1].end,
    };
    check(!started(item, now), "Смена уже началась. Пересчитайте график.");
    for (const part of period === 2 ? [0, 1] : [period]) {
      const { empty } = periodSlots(rows, shop, day, part, pair);
      check(empty.some((s) => s.mark === mark), "Позиция уже занята. Пересчитайте график.");
    }

    const label = staff.get(who)!.name + " · " + fullDay(day) + ". ";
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
    rows.push(item);
    touched.add(week);
  }

  const drafts = { ...data.drafts };
  for (const week of touched) drafts[week] = rowsFor(week).sort(byDate);
  data.drafts = drafts;
}
