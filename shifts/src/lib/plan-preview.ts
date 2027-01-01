import { propose, type Options, type Proposal } from "./auto-plan";
import { preparePlan } from "./plan-reset";
import { savedRules } from "./plan-settings";
import { isMorning, monday, type Data, type PlanReset, type Shift } from "./schedule";
import { hoursFor } from "./weekly";

export type PlannerOptions = Options & { mode: "fill" | PlanReset["scope"] };
export type PreviewPlan = Proposal & { removed: Shift[] };

export function monthOptions(data: Data, month: string, today: string): PlannerOptions {
  const saved = data.planSettings?.[month];
  const from = [month, today, saved?.from ?? ""].sort().at(-1)!;
  return {
    month, from, text: savedRules(data, month, from), allowFull: saved?.allowFull ?? false,
    excluded: saved?.excluded.filter(id => data.people.some(p => p.id === id && !p.archived)) ?? [],
    mode: saved ? "auto" : "fill",
  };
}

// Removing and rebuilding happens on a private copy. No empty intermediate
// draft is sent to the server during a recalculation.
export function previewPlan(data: Data, now: string, options: PlannerOptions): PreviewPlan {
  const { month, from, mode, text, excluded, allowFull } = options;
  const prepared = mode === "fill" ? { data, removed: [] } : preparePlan(data, month, from, now, mode);
  const result = propose(prepared.data, now, options, prepared.removed);
  const { removed } = prepared;
  if (!result.errors.length) {
    if (mode !== "fill") result.change.reset = { from, scope: mode, count: removed.length };
    result.change.settings = { from, allowFull, excluded };
    if (text.trim()) result.change.requestText = text;
  }
  return { ...result, removed };
}

// Compare the previous and proposed occupants of a position. A full shift
// can be replaced by two people, so compare the halves separately.
export function planDifferences(data: Data, { removed, assignments }: PreviewPlan) {
  const changes = new Map<string, {
    day: string; shop: number; mark: string; part: number; before?: string; after?: string;
  }>();
  const add = (s: Pick<Shift, "day" | "shop" | "mark" | "who">, part: number, side: "before" | "after") => {
    const mark = s.mark || "—";
    for (const half of part === 2 ? [0, 1] : [part]) {
      const base = [s.day, s.shop, half, mark].join("/");
      let key = base, n = 0;
      while (changes.get(key)?.[side]) key = base + "/" + ++n;
      const entry = changes.get(key) ?? { day: s.day, shop: s.shop, mark, part: half };
      changes.set(key, { ...entry, [side]: s.who });
    }
  };
  for (const row of removed) {
    const pair = hoursFor(data, monday(row.day), row.shop);
    add(row, row.start === pair[0].start && row.end === pair[1].end ? 2 : isMorning(row, pair) ? 0 : 1, "before");
  }
  for (const row of assignments) add(row, row.part, "after");
  return [...changes.values()].filter(c => c.before !== c.after)
    .sort((a, b) => a.day.localeCompare(b.day) || a.shop - b.shop || a.part - b.part);
}
