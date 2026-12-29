import { canStaff } from "./skills";
import {
  type Hours,
  type Shift,
  type Data,
  type Person,
  type WeekPattern,
  presetHours,
  overlap,
  days,
  planned,
  shops,
  isMorning,
  hourError,
  parseTime,
  endTime,
  sum,
  byDate,
} from "./schedule";

export function hoursFor(d: Data, w: string, shop: number, live = false) {
  return (!live && d.draftPatterns?.[w]?.[shop]) || d.patterns?.[w]?.[shop] || presetHours(shop);
}
export function sameHours(a: Hours, b: Hours) {
  return a.start === b.start && a.end === b.end;
}
export function samePattern(a: Hours[], b: Hours[]) {
  return a.every((t, i) => sameHours(t, b[i]));
}
export function patternChanges(d: Data, w: string) {
  return shops.map((_, i) => i).filter((i) => !samePattern(hoursFor(d, w, i), hoursFor(d, w, i, true)));
}
export function patternError(pair: Hours[]) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair.some((t) => !t)) return "Укажите время двух смен.";
  const error = hourError(pair[0]) || hourError(pair[1]);
  if (error) return error;
  if (endTime(pair[0]) > parseTime(pair[1].start)) return "Утро и вечер пересекаются. Проверьте часы.";
  return "";
}

export function retime(rows: Shift[], shop: number, from: Hours[], to: Hours[], now: string) {
  return rows.map((s) => {
    if (s.actual || s.absent || s.shop !== shop || s.day + "T" + s.start <= now) return s;
    const k = from.findIndex((t) => sameHours(s, t));
    if (k < 0 || sameHours(to[k], s)) return s;
    return { ...s, start: to[k].start, end: to[k].end };
  });
}
export function collision(a: Shift, b: Shift) {
  return overlap(a, b) || !!(b.actual && overlap(a, { ...b, ...b.actual }));
}
export function firstConflict(rows: Shift[], candidates: Shift[]) {
  for (const a of candidates) {
    const conflict = rows.find((b) => collision(a, b));
    if (conflict) return conflict;
  }
}
export function cleanPattern(pattern: WeekPattern) {
  const clean: WeekPattern = {};
  shops.forEach((_, i) => {
    const pair = pattern[i];
    if (pair && !samePattern(pair, presetHours(i)))
      clean[i] = pair.map((t) => ({ start: t.start, end: t.end }));
  });
  return clean;
}

// Shape a week without losing custom, split or double-duty shifts.
export function assignments(shifts: Shift[], shop: number, day: string, period: number, pair?: Hours[]) {
  const hours = pair ?? presetHours(shop);
  const row = shifts
    .filter((s) => {
      if (s.shop !== shop || s.day !== day) return false;
      // A single manually entered full shift holds its position in both columns.
      if (s.start === hours[0].start && s.end === hours[1].end) return true;
      return Number(!isMorning(s, pair)) === period;
    })
    .sort(byDate);
  const a = row.filter((s) => s.mark === "Э"),
    b = row.filter((s) => s.mark === "К");
  for (const shift of row.filter((s) => s.mark !== "Э" && s.mark !== "К")) {
    if (shift.mark === "Э/К") {
      a.push(shift);
      b.push(shift);
    } else (a.length <= b.length ? a : b).push(shift);
  }
  return [a, b];
}
// A combined role fills two positions but only needs one tile. Full shifts
// reserve their original positions and are drawn once, below both columns.
export function periodTiles([espresso, cashier]: Shift[][], fullIds?: ReadonlySet<string>) {
  const items = [...new Set([...espresso, ...cashier])].filter((s) => !fullIds?.has(s.id));
  const vacancy =
    espresso.length + cashier.length >= 2 ? null : espresso.length ? "К" : cashier.length ? "Э" : "";
  return { items, vacancy };
}
// The board, monthly table and publication check must expose the same empty cells.
export function periodSlots(
  rows: Shift[], shop: number, day: string, period: number, pair: Hours[], fullIds?: ReadonlySet<string>,
) {
  const { items, vacancy } = periodTiles(assignments(rows, shop, day, period, pair), fullIds);
  const empty = ["Э", "К"]
    .filter((mark) => vacancy === "" || vacancy === mark)
    .map((mark) => ({ id: "", day, shop, ...pair[period], who: "", mark, note: "" }));
  return { items, empty };
}
export function openDates(shifts: Shift[], week: string, s: Shift, pair?: Hours[]) {
  const k = Number(!isMorning(s, pair));
  return days(week).filter((day) => {
    const { vacancy } = periodTiles(assignments(shifts, s.shop, day, k, pair));
    return vacancy === "" || vacancy === s.mark;
  });
}
// Keep each name in the same position as the admin moves between cells.
export function namesForSlot(people: Person[], rows: Shift[], slot: Shift) {
  return people
    .filter((p) => (!p.archived && canStaff(p, slot.mark)) || p.id === slot.who)
    .sort((a, b) => a.name.localeCompare(b.name, "ru"))
    .map((p) => ({ p, conflict: firstConflict(rows, [{ ...slot, who: p.id }]) }));
}

export function candidates(people: Person[], rows: Shift[], slot: Shift, dates: string[]) {
  return people
    .filter((p) => !p.archived && canStaff(p, slot.mark))
    .map((p) => {
      const week = rows.filter((s) => s.who === p.id);
      const conflict = firstConflict(
        week,
        dates.map((day) => ({ ...slot, who: p.id, day })),
      );
      return { p, conflict, total: sum(week) };
    })
    .sort(
      (a, b) =>
        Number(!!a.conflict) - Number(!!b.conflict) ||
        a.total - b.total ||
        a.p.name.localeCompare(b.p.name, "ru"),
    );
}

// An admin may be looking at a draft. Check both versions before offering
// someone else's shift, including actual hours at other locations.
export function replacements(data: Data, slots: Shift[], week: string) {
  const rows = planned(data, week);
  const day = slots[0].day;
  const sameDay = [...data.live, ...rows].filter((s) => s.day === day);
  return data.people
    .filter((p) => !p.archived && p.id !== slots[0].who && slots.every((s) => canStaff(p, s.mark)))
    .flatMap((p) => {
      const shifts = sameDay.filter((s) => s.who === p.id);
      if (
        firstConflict(
          shifts,
          slots.map((s) => ({ ...s, id: "", who: p.id })),
        )
      )
        return [];
      return [{ p, clear: !shifts.length, total: sum(rows.filter((s) => s.who === p.id)) }];
    })
    .sort(
      (a, b) =>
        Number(b.clear) - Number(a.clear) || a.total - b.total || a.p.name.localeCompare(b.p.name, "ru"),
    );
}
