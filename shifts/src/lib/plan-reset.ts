import {
  type Data, type PlanReset, type Shift, add, monday, planned, started, startOfMonth, stepMonth, validDay,
} from "./schedule";

// The preview and the server both work on effective weeks, including draft
// removals. Only weeks with an eligible shift get a new array.
export function preparePlan(
  data: Data, month: string, from: string, now: string, scope: PlanReset["scope"],
): { data: Data; removed: Shift[] } {
  if (
    !validDay(month) || startOfMonth(month) !== month || !validDay(from) ||
    startOfMonth(from) !== month || (scope !== "auto" && scope !== "all")
  ) return { data, removed: [] };

  const end = stepMonth(month, 1);
  const editable = (s: Shift) =>
    s.day >= from && s.day < end && !started(s, now) && !s.actual && !s.absent;
  // A draft may have moved a published shift across a cutoff or into another
  // month. Clearing it must not cancel an already started or protected original.
  const protectedIds = new Set(data.live.filter(s => !editable(s)).map(s => s.id));
  // The preview reruns while typing. Avoid calculating the week of every
  // historical shift for each week we inspect, but keep both boundary weeks.
  const first = monday(from), until = add(monday(add(end, -1)), 7);
  const period = { ...data, live: data.live.filter(s => s.day >= first && s.day < until) };
  const drafts = { ...data.drafts };
  const removed: Shift[] = [];
  for (let week = first; week < end; week = add(week, 7)) {
    const rows = planned(period, week);
    const keep = rows.filter(s => {
      if (!editable(s) || protectedIds.has(s.id) || (scope === "auto" && s.autoPlanned !== true)) return true;
      removed.push(s);
      return false;
    });
    if (keep.length !== rows.length) drafts[week] = keep;
  }
  return { data: { ...data, drafts }, removed };
}
