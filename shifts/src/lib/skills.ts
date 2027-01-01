import { displayName, normalizeSearch, type Person, type Shift, type Skill, type StaffLabel } from "./schedule";

export const skillNames = { cashier: "Кассир", barista: "Бариста" } as const;
export const validSkill = (skill: unknown): skill is Skill => skill === "cashier" || skill === "barista";
export const validBadge = (badge: unknown, skill?: Skill) =>
  badge === "management" || (badge === "senior" && skill === "barista");

// Badges change the visible label, never the permission to staff a station.
export function staffStatus(p: Pick<Person, "skill" | "badge">): string {
  if (p.badge === "management") return "УК";
  if (p.badge === "senior" && p.skill === "barista") return "Старший бариста";
  return validSkill(p.skill) ? skillNames[p.skill] : "Без статуса";
}

// The old free-text job was "Бариста" by default. Only an explicit grant counts.
// An unmarked slot does not guarantee that the work is cashier-only.
export function canStaff(p: Person | undefined, mark?: string) {
  return p?.skill === "barista" || (p?.skill === "cashier" && mark === "К");
}
export function sameAssignment(a: Shift, b: Shift) {
  return (
    a.id === b.id && a.who === b.who && a.day === b.day &&
    a.shop === b.shop && (a.mark || "") === (b.mark || "")
  );
}
export function assignmentError(person: Person | undefined) {
  return person?.skill === "cashier"
    ? "Кассиру доступна только позиция «Касса»."
    : "Назначьте статус сотруднику в разделе «Команда».";
}

export const caption = ({ name, status }: StaffLabel) => name + " · " + status;

// Stable roster order, independent of filters and shift eligibility. Only
// indistinguishable labels need a number. The database key remains person.id.
export function staffLabels(people: Person[]) {
  const groups = new Map<string, StaffLabel[]>();
  const labels = new Map<string, StaffLabel>();
  for (const p of people) {
    const name = displayName(p.name).split(/\s+/)[0];
    const label = { name, status: staffStatus(p) };
    labels.set(p.id, label);
    const key = normalizeSearch(caption(label));
    const group = groups.get(key) ?? [];
    group.push(label);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length > 1) {
      group.forEach((p, index) => {
        p.status += " · " + (index + 1);
      });
    }
  }
  return labels;
}
