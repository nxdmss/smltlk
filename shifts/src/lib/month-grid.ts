import {
  add,
  changes,
  days,
  dow,
  isMorning,
  monday,
  num,
  planned,
  shops,
  startOfMonth,
  stepMonth,
  type Data,
  type PublicShift,
  type View,
} from "./schedule";
import { duties, publicDuty, type Duty } from "./full-shifts";
import { assignments, hoursFor, periodTiles } from "./weekly";

export const datesInMonth = (day: string) => days(startOfMonth(day), num(add(stepMonth(day, 1), -1)));
export const weeksInMonth = (day: string) => [...new Set(datesInMonth(day).map(monday))];
export function editedDates(data: Data, focus: string) {
  const dates = new Set<string>();
  const first = startOfMonth(focus);
  for (const w of weeksInMonth(focus)) {
    if (!data.drafts[w]) continue;
    const c = changes(data, w);
    const changed = [...c.added, ...c.removed, ...c.edited];
    const moved = new Set(c.edited.map((s) => s.id));
    for (const s of [...changed, ...data.live.filter((x) => moved.has(x.id))]) {
      if (startOfMonth(s.day) === first) dates.add(s.day);
    }
    if (data.draftPatterns?.[w] && startOfMonth(w) === first && startOfMonth(add(w, 6)) === first) {
      days(w).forEach((d) => dates.add(d));
    }
  }
  return dates;
}

export type SheetEntry = PublicShift & { duty?: Duty; vacant?: boolean };
type Cell = { entry?: SheetEntry; span: number };
type Section = { am: SheetEntry[]; pm: SheetEntry[]; full: SheetEntry[]; published: boolean };

// Each site has two morning and two evening positions. A long shift occupies
// adjacent rows on both sides of the handover and is still a single button.
function layout(section: Section, depth: number) {
  const cells: (Cell | null)[] = [];
  if (!section.published) {
    return [{ span: depth * 2 }, ...Array<null>(depth * 2 - 1).fill(null)];
  }
  function put(entry: SheetEntry | undefined, span = 1) {
    cells.push({ entry, span });
    for (let i = 1; i < span; i++) cells.push(null);
  }
  function side(items: SheetEntry[]) {
    let extra = depth - section.full.length - items.length;
    for (const entry of items) {
      const both = extra > 0 && entry.mark === "Э/К";
      put(entry, both ? 2 : 1);
      if (both) extra--;
    }
    while (extra-- > 0) put(undefined);
  }
  side(section.am);
  section.full.forEach((entry) => put(entry, 2));
  side(section.pm);
  return cells;
}

export function monthGrid(view: View, focus: string, branch = -1) {
  const dates = datesInMonth(focus);
  const first = dates[0];
  const weeks = weeksInMonth(focus);
  const rows = view.admin
    ? weeks.flatMap((w) => planned(view, w)).filter((s) => startOfMonth(s.day) === first)
    : [];
  const staff = new Map(view.people.map((p) => [p.id, p]));
  const entries: SheetEntry[] = view.admin
    ? duties(rows, view).map((s) => {
        const p = staff.get(s.who);
        return { ...publicDuty(s, p?.name || "Сотрудник", false, p?.job), duty: s };
      })
    : view.board.filter((s) => startOfMonth(s.day) === first);
  const publish = new Set(view.published);
  const groups = shops.flatMap((place, shop) => {
    if (branch >= 0 && branch !== shop) return [];
    const site = entries.filter((s) => s.shop === shop);
    const siteRows = rows.filter((s) => s.shop === shop);
    const sections = dates.map((day): Section => {
      const w = monday(day);
      const pair = hoursFor(view, w, shop, !view.admin);
      const current = site.filter((s) => s.day === day);
      const half = (period: number) => {
        const items = current.filter((s) => !s.full && Number(!isMorning(s, pair)) === period);
        if (view.admin) {
          const { vacancy } = periodTiles(assignments(siteRows, shop, day, period, pair));
          for (const mark of ["Э", "К"]) {
            if (vacancy !== "" && vacancy !== mark) continue;
            const duty = { id: "", day, shop, ...pair[period], who: "", mark, note: "" };
            items.push({ ...publicDuty(duty, "", false), duty, vacant: true });
          }
        }
        return items.sort(
          (a, b) => Number(b.mark === "Э") - Number(a.mark === "Э") || a.start.localeCompare(b.start),
        );
      };
      return {
        am: half(0),
        pm: half(1),
        full: current.filter((s) => s.full),
        published: view.admin || publish.has(w),
      };
    });
    const depth = Math.max(2, ...sections.map((s) => s.full.length + Math.max(s.am.length, s.pm.length)));
    const columns = sections.map((section) => layout(section, depth));
    return [{ place, shop, depth, columns, sections }];
  });
  return { dates, groups, changed: view.admin ? editedDates(view, focus) : new Set<string>() };
}

export const weekdayClass = (day: string) =>
  dow(day) === 0 ? " monday-start" : dow(day) >= 5 ? " rest-day" : "";
