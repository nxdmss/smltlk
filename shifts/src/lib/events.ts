import type { Data } from "./schedule";

export class Invalid extends Error {}
export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Invalid(reason);
}
export function notify(d: Data, id: string, title: string, text: string, now: string, shiftDay?: string) {
  d.notices.unshift({ id: crypto.randomUUID(), who: id, title, text, date: now, seen: false, ...(shiftDay && { shiftDay }) });
  let i = 0;
  d.notices = d.notices.filter((n) => n.who !== id || ++i <= 35);
}
