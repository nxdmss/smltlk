import {
  type Data,
  type Person,
  type RateUpdate,
  type Shift,
  endStamp,
  minutes,
  add,
  monday,
} from "./schedule";

export function hourlyRate(person: Person, day: string) {
  const from = Object.keys(person.rates ?? {})
    .filter((d) => d <= day)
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

type DailyTime = Map<string, WorkedTime>;
const noTime = (): WorkedTime => ({ actual: 0, pending: 0 });

// Use the published week as a whole, even when it spans two months or years.
export function payrollHours(data: Data, day: string, now: string) {
  const week = monday(day);
  const until = add(week, 7);
  const worked = new Map<string, DailyTime>();
  if (!data.published.includes(week)) return worked;
  for (const s of data.live) {
    if (s.day < week || s.day >= until) continue;
    const days = worked.get(s.who) ?? new Map<string, WorkedTime>();
    const time = days.get(s.day) ?? noTime();
    addWorked(time, s, now);
    days.set(s.day, time);
    worked.set(s.who, days);
  }
  return worked;
}

export type DraftRate = { text: string; previous: number | null };
function calculate(
  person: Person,
  days: DailyTime | undefined,
  week: string,
  edits?: ReadonlyMap<string, DraftRate>,
) {
  const until = add(week, 7);
  const starts = [
    week,
    ...Object.keys(person.rates ?? {})
      .filter((d) => d > week && d < until)
      .sort(),
  ];
  const time = noTime();
  let actualValue = 0,
    pendingValue = 0,
    missing = false;
  const periods = starts.map((from, i) => {
    const key = i ? person.id + "/" + from : person.id;
    const end = starts[i + 1] ?? until;
    const part = noTime();
    for (const [day, worked] of days ?? []) {
      if (day >= from && day < end) {
        part.actual += worked.actual;
        part.pending += worked.pending;
      }
    }
    const saved = hourlyRate(person, from);
    const draft = edits?.get(key);
    const text = draft?.text ?? rateInput(saved);
    const rate = draft ? (readRate(text) ?? undefined) : saved;
    time.actual += part.actual;
    time.pending += part.pending;
    if (rate === undefined) missing ||= part.actual + part.pending > 0;
    else {
      actualValue += part.actual * rate;
      pendingValue += part.pending * rate;
    }
    let issue = "";
    if (draft && rate === undefined && (saved !== undefined || text.trim())) {
      issue = "Укажите ставку больше нуля, до двух знаков после запятой.";
    } else if (draft && rate !== saved && draft.previous !== (saved ?? null)) {
      issue =
        "Ставка изменилась. Сейчас " +
        (saved ? money(saved) + "/ч" : "она не указана") +
        ". Введите ставку заново.";
    }
    return {
      key,
      from,
      last: add(end, -1),
      time: part,
      saved,
      rate,
      text,
      issue,
      changed: !!draft && rate !== saved,
    };
  });
  // Round once per employee per week, not per shift or per rate.
  const confirmed = Math.round(actualValue / 60);
  const earned = Math.round((actualValue + pendingValue) / 60);
  const pay =
    missing || periods.every((p) => p.rate === undefined)
      ? null
      : {
          rate: periods.length === 1 ? periods[0].rate : undefined,
          confirmed,
          earned,
          estimate: time.pending > 0,
          pending: earned - confirmed,
        };
  return { pay, time, periods };
}

export function employeeWeek(person: Person, data: Data, day: string, now: string) {
  return calculate(person, payrollHours(data, day, now).get(person.id), monday(day));
}

export function payrollPreview(
  people: Person[],
  worked: Map<string, DailyTime>,
  day: string,
  edits: ReadonlyMap<string, DraftRate>,
) {
  const week = monday(day);
  const total = { earned: 0, confirmed: 0, pending: 0, missing: 0, estimate: false };
  const entries: RateUpdate[] = [];
  const errors: string[] = [];
  const unmatched = new Set(edits.keys());
  const rows = new Map(
    people.map((person) => {
      const row = calculate(person, worked.get(person.id), week, edits);
      for (const { key, from, issue, changed, saved, rate } of row.periods) {
        unmatched.delete(key);
        if (issue) errors.push(person.name + " · " + issue);
        else if (changed && rate !== undefined)
          entries.push({
            id: person.id,
            previous: saved ?? null,
            amount: rate,
            ...(from !== week ? { from } : {}),
          });
      }
      const { pay } = row;
      if (pay) {
        total.earned += pay.earned;
        total.confirmed += pay.confirmed;
        total.pending += pay.pending;
        total.estimate ||= pay.estimate;
      } else total.missing++;
      return [person.id, row] as const;
    }),
  );
  if (unmatched.size)
    errors.push("Состав команды или ставки изменились. Отмените правки и проверьте список.");
  return { total, rows, entries, errors };
}
