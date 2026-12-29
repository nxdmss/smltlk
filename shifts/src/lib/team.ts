import { confirmedMinutes, duties, type Duty } from "./full-shifts";
import { weeksInMonth } from "./month-grid";
import { type Data, type Person, normalizeSearch, planned, startOfMonth, sum } from "./schedule";

export type TeamSort = { key: "name" | "count" | "plan" | "actual"; descending: boolean };
export type TeamMember = {
  person: Person;
  list: Duty[];
  count: number;
  plan: number;
  actual: number;
};

const byName = new Intl.Collator("ru", { sensitivity: "base", numeric: true });

export function teamMonth(data: Data, focus: string): TeamMember[] {
  const month = startOfMonth(focus);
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
        actual: list.reduce((t, duty) => t + confirmedMinutes(duty), 0),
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
