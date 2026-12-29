import { type Person, type Shift, endStamp, minutes, startOfMonth } from "./schedule";

export function hourlyRate(person: Person, day: string) {
  const cutoff = startOfMonth(day);
  const from = Object.keys(person.rates ?? {})
    .filter((d) => d <= cutoff)
    .sort()
    .at(-1);
  return from ? person.rates![from] : undefined;
}

const rubles = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
export const money = (kopecks: number) => rubles.format(kopecks / 100) + " ₽";

export function readRate(input: string) {
  const value = input.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return amount > 0 ? amount : null;
}

// Work from individual parts. An already finished morning counts even when the
// same employee is working the evening. Round once, at the end of the month.
export function payFor(person: Person, rows: Shift[], month: string, now: string) {
  const rate = hourlyRate(person, month);
  if (rate === undefined) return null;
  let actual = 0,
    pending = 0;
  for (const s of rows) {
    if (s.who !== person.id || startOfMonth(s.day) !== startOfMonth(month)) continue;
    if (s.actual) actual += minutes(s.actual);
    else if (endStamp(s) <= now) pending += minutes(s);
  }
  const confirmed = Math.round((actual * rate) / 60);
  const earned = Math.round(((actual + pending) * rate) / 60);
  return { rate, confirmed, earned, estimate: pending > 0, pending: earned - confirmed };
}
