import {
  type Data,
  type Person,
  type RateUpdate,
  type Shift,
  endStamp,
  minutes,
  startOfMonth,
  monday,
} from "./schedule";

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

export function rateInput(rate: number | undefined) {
  return rate === undefined ? "" : String(rate / 100).replace(".", ",");
}

export type WorkedTime = { actual: number; pending: number };

// Count each part separately, so a finished morning counts during the evening.
function addWorked(time: WorkedTime, s: Shift, now: string) {
  if (s.actual) time.actual += minutes(s.actual);
  else if (endStamp(s) <= now) time.pending += minutes(s);
}

// Round only once per person and month. Components add up to the displayed amount.
export function earnings(rate: number | undefined, { actual, pending }: WorkedTime) {
  if (rate === undefined) return null;
  const confirmed = Math.round((actual * rate) / 60);
  const earned = Math.round(((actual + pending) * rate) / 60);
  return { rate, confirmed, earned, estimate: pending > 0, pending: earned - confirmed };
}

export function payFor(person: Person, rows: Shift[], month: string, now: string) {
  const cutoff = startOfMonth(month);
  const time = { actual: 0, pending: 0 };
  for (const s of rows) {
    if (s.who === person.id && startOfMonth(s.day) === cutoff) addWorked(time, s, now);
  }
  return earnings(hourlyRate(person, cutoff), time);
}

// Use the same published schedule as the employee. Drafts are planning only.
export function payrollHours(data: Data, month: string, now: string) {
  const cutoff = startOfMonth(month);
  const published = new Set(data.published);
  const worked = new Map<string, WorkedTime>();
  for (const s of data.live) {
    if (startOfMonth(s.day) !== cutoff || !published.has(monday(s.day))) continue;
    const time = worked.get(s.who) ?? { actual: 0, pending: 0 };
    addWorked(time, s, now);
    worked.set(s.who, time);
  }
  return worked;
}

export type DraftRate = { text: string; previous: number | null };
export function payrollPreview(
  people: Person[],
  worked: Map<string, WorkedTime>,
  month: string,
  edits: ReadonlyMap<string, DraftRate>,
) {
  const total = { earned: 0, confirmed: 0, pending: 0, missing: 0, estimate: false };
  const entries: RateUpdate[] = [];
  const errors: string[] = [];
  const rows = new Map(
    people.map((person) => {
      const saved = hourlyRate(person, month);
      const draft = edits.get(person.id);
      const text = draft?.text ?? rateInput(saved);
      const rate = draft ? (readRate(text) ?? undefined) : saved;
      const time = worked.get(person.id) ?? { actual: 0, pending: 0 };
      const pay = earnings(rate, time);
      let issue = "";
      if (draft && rate === undefined && (saved !== undefined || text.trim())) {
        issue = "Укажите ставку больше нуля, до двух знаков после запятой.";
      } else if (draft && rate !== undefined && rate !== saved) {
        if (draft.previous !== (saved ?? null))
          issue =
            "Ставка изменилась. Сейчас " +
            (saved ? money(saved) + "/ч" : "она не указана") +
            ". Введите ставку заново.";
        else entries.push({ id: person.id, previous: draft.previous, amount: rate });
      }
      if (issue) errors.push(person.name + " · " + issue);
      if (pay) {
        total.earned += pay.earned;
        total.confirmed += pay.confirmed;
        total.pending += pay.pending;
        total.estimate ||= pay.estimate;
      } else total.missing++;
      return [person.id, { text, saved, time, pay, issue, changed: !!draft && rate !== saved }] as const;
    }),
  );
  for (const id of edits.keys())
    if (!rows.has(id)) errors.push("Состав команды изменился. Отмените правки и проверьте список.");
  return { total, rows, entries, errors };
}
