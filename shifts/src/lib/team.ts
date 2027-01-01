import { duties, type Duty } from "./full-shifts";
import { payrollHours } from "./pay";
import { weeksInMonth } from "./month-grid";
import { type Data, type Person, displayName, duration, normalizeSearch, planned, startOfMonth, sum } from "./schedule";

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

const directoryGroups = {
  management: { title: "УК", search: "управление" },
  senior: { title: "Старшие бариста", search: "старший бариста" },
  barista: { title: "Бариста", search: "эспрессо" },
  cashier: { title: "Кассиры", search: "касса" },
  pending: { title: "Без статуса", search: "" },
};
type GroupKey = keyof typeof directoryGroups;

function directoryRole(p: Person): GroupKey {
  if (p.badge) return p.badge;
  if (p.skill) return p.skill;
  // Old sheets put the cashier label in the name. This is only a directory
  // fallback. The profile's explicit skill still controls all assignments.
  const original = (p.priorName || p.name).trim();
  return displayName(original) !== original ? "cashier" : "pending";
}

export function groupTeam(people: TeamMember[]) {
  const buckets = new Map<GroupKey, TeamMember[]>();
  for (const member of people) {
    const key = directoryRole(member.person);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(member);
  }
  return (Object.keys(directoryGroups) as GroupKey[]).flatMap(key => {
    const members = buckets.get(key);
    return members ? [{ key, title: directoryGroups[key].title, members }] : [];
  });
}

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

export function visibleTeam(members: TeamMember[], query: string, { key, descending }: TeamSort, directory = false) {
  const term = normalizeSearch(query);
  return members
    .filter(({ person }) => {
      if (!term || normalizeSearch(person.name + " " + person.job).includes(term)) return true;
      if (!directory) return false;
      const group = directoryGroups[directoryRole(person)];
      return normalizeSearch(group.title).includes(term) || group.search.includes(term);
    })
    .sort((a, b) => {
      const names = byName.compare(a.person.name, b.person.name);
      const delta = key === "name" ? names : a[key] - b[key];
      return (descending ? -delta : delta) || names;
    });
}
