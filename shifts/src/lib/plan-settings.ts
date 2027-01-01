import { check } from "./events";
import { planNames, type PlanRule } from "./plan-rules";
import { num, shops, startOfMonth, validDay, type Data, type PlanReset, type PlanSettings } from "./schedule";

// Keep parsed employee ids in the admin view. Names and duplicate-name numbers
// can change between two calculations, even within the same month.
export function updatePlanSettings(data: Data, { month, settings, reset }: {
  month: string; settings?: PlanSettings; reset?: PlanReset;
}, rules: PlanRule[], now: string): Data["planSettings"] {
  if (settings === undefined) return;
  check(settings && validDay(settings.from) && startOfMonth(settings.from) === month &&
    settings.from >= now.slice(0, 10) && (!reset || reset.from === settings.from) &&
    rules.every(r => r.day >= settings.from), "Проверьте начало расчёта.");
  const { from, excluded, allowFull } = settings;
  const staff = new Set(data.people.filter(p => !p.archived).map(p => p.id));
  check(typeof allowFull === "boolean" && Array.isArray(excluded) && excluded.length <= staff.size &&
    new Set(excluded).size === excluded.length && excluded.every(id => staff.has(id)), "Проверьте состав.");
  const saved = Object.fromEntries(Object.entries(data.planSettings ?? {})
    .filter(([key]) => key >= startOfMonth(now.slice(0, 10))));
  const earlier = saved[month]?.rules.filter(r => r.day < from) ?? [];
  saved[month] = { from, allowFull, excluded: [...excluded], rules: [...earlier, ...rules] };
  return saved;
}

const words = { off: "вых", first: "первая", second: "вторая", full: "полная" };

export function savedRules(data: Data, month: string, from: string) {
  const names = planNames(data.people);
  const groups = new Map<string, number[]>();
  for (const r of data.planSettings?.[month]?.rules ?? []) {
    if (r.day < from || !names.has(r.who)) continue;
    const key = names.get(r.who) + " " + words[r.kind] + " " +
      (r.shop === undefined ? "" : shops[r.shop].name + " ");
    const days = groups.get(key) ?? [];
    days.push(num(r.day));
    groups.set(key, days);
  }
  return [...groups].map(([label, days]) => {
    days.sort((a, b) => a - b);
    const ranges: string[] = [];
    for (let i = 0; i < days.length; i++) {
      const start = days[i];
      while (days[i + 1] === days[i] + 1) i++;
      ranges.push(start === days[i] ? String(start) : start + "–" + days[i]);
    }
    return label + ranges.join(", ");
  }).join("\n");
}
