import {
  type Shift,
  type Data,
  type PublicShift,
  byDate,
  isMorning,
  monday,
  presetHours,
  workedMinutes,
  hasCorrection,
  endStamp,
  station,
} from "./schedule";

// Display only. The original shifts remain individually editable.
export type Duty = Shift & {
  full?: true;
  parts?: [Shift, Shift];
};
export function partsOf(duty: Duty): Shift[] {
  return duty.parts ?? [duty];
}
export const fullyConfirmed = (s: Duty, now: string) => partsOf(s).every((part) => endStamp(part) <= now);
export const confirmedMinutes = (s: Duty, now: string) =>
  partsOf(s).reduce((total, part) => total + workedMinutes(part, now), 0);
export const correctedDuty = (s: Duty) => partsOf(s).some(hasCorrection);
export const attendanceLabel = (s: Duty) =>
  partsOf(s).some((p) => p.absent) ? "Невыход" : correctedDuty(s) ? "Часы изменены" : "";

// Employee identity, not display name or station, determines a continuous shift.
export function duties(rows: Shift[], data: Pick<Data, "patterns" | "draftPatterns">): Duty[] {
  const starts = new Map<string, Shift>();
  const address = (s: Shift, time: string) => JSON.stringify([s.who, s.shop, s.day, time]);
  for (const row of rows) starts.set(address(row, row.start), row);
  const joined = new Set<string>();
  const result: Duty[] = [];
  for (const s of [...rows].sort(byDate)) {
    if (joined.has(s.id)) continue;
    const week = monday(s.day);
    const pair =
      data.draftPatterns?.[week]?.[s.shop] ?? data.patterns?.[week]?.[s.shop] ?? presetHours(s.shop);
    const next = starts.get(address(s, s.end));
    if (next && isMorning(s, pair) && !isMorning(next, pair) && s.end !== "00:00") {
      joined.add(next.id);
      result.push({
        ...s,
        full: true,
        parts: [s, next],
        end: next.end,
        actual: undefined,
        absent: undefined,
        note: [...new Set([s.note, next.note].filter(Boolean))].join(" · "),
      });
    } else if (s.start === pair[0].start && s.end === pair[1].end) {
      result.push({ ...s, full: true });
    } else result.push(s);
  }
  return result;
}

export type Position = { mark?: string; switchAt?: { start: string; mark: string } };
export function roleChange(s: Duty): Position["switchAt"] {
  const second = s.parts?.[1];
  if (second && (second.mark || "") !== (s.mark || ""))
    return { start: second.start, mark: second.mark || "" };
}
export function roleLabel(s: Position, detailed = false) {
  const name = (m?: string) => (detailed ? station(m) : m || "");
  if (!s.switchAt) return s.mark ? name(s.mark) : "";
  return (name(s.mark) || "?") + " → " + (name(s.switchAt.mark) || "?");
}
export function publicDuty(s: Duty, name: string, mine: boolean, status?: string): PublicShift {
  const change = roleChange(s);
  return {
    day: s.day,
    start: s.start,
    end: s.end,
    mark: s.mark || "",
    shop: s.shop,
    name,
    ...(status ? { status } : {}),
    mine,
    ...(s.full ? { full: true as const } : {}),
    ...(change ? { switchAt: change } : {}),
  };
}
