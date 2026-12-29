import { duties, type Duty } from "./full-shifts";
import { payrollHours } from "./pay";
import { weeksInMonth } from "./month-grid";
import { type Data, type Person, duration, normalizeSearch, planned, startOfMonth, sum } from "./schedule";

export function compactHours(mins: number) {
  return mins % 60 === 30 ? String(mins / 60).replace(".", ",") + " ч" : duration(mins);
}

export type TeamSort = { key: "name" | "count" | "plan" | "actual"; descending: boolean };
export type TeamMember = {
  person: Person;
  list: Duty[];
  count: number;
  plan: number;
  actual: number;
};

const byName = new Intl.Collator("ru", { sensitivity: "base", numeric: true });

export function teamMonth(data: Data, focus: string, now: string): TeamMember[] {
  const month = startOfMonth(focus);
  // Plans can contain drafts. Credited time only comes from published shifts.
  const worked = payrollHours(data, month, now);
  const rows = weeksInMonth(month)
    .flatMap((w) => planned(data, w))
    .filter((s) => startOfMonth(s.day) === month);
  const people = new Map<string, Duty[]>();
  for (const duty of duties(rows, data)) {
    const list = people.get(duty.who) ?? [];
    list.push(duty);
    people.set(duty.who, list);
  }
  return data.people
    .filter((p) => !p.archived)
    .map((person) => {
      const list = people.get(person.id) ?? [];
      return {
        person,
        list,
        count: list.length,
        plan: sum(list),
        actual: Array.from(worked.get(person.id)?.values() ?? []).reduce((t, d) => t + d.actual, 0),
      };
    });
}

export function visibleTeam(members: TeamMember[], query: string, { key, descending }: TeamSort) {
  const term = normalizeSearch(query);
  return members
    .filter(({ person }) => normalizeSearch(person.name + " " + person.job).includes(term))
    .sort((a, b) => {
      const names = byName.compare(a.person.name, b.person.name);
      const delta = key === "name" ? names : a[key] - b[key];
      return (descending ? -delta : delta) || names;
    });
}
