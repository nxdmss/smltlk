import { coffeeShops } from "./shops";

export type Skill = "cashier" | "barista";
export type StaffLabel = { name: string; status: string };
export type PlanPreference = {
  shop?: number;
  priority?: "only" | "primary" | "prefer";
  onRequest?: true;
};
export type Person = {
  id: string;
  name: string;
  job: string;
  skill?: Skill;
  badge?: "senior" | "management" | ""; // Empty string clears the badge on an explicit edit.
  planPreference?: PlanPreference; // Admin only. Used for automatic drafts, never for manual edits.
  sheetColor?: string; // Optional monthly table override, stored on the person.
  priorName?: string; // Admin view only, to identify old names with a trainee suffix.
  archived?: true;
  hasPin?: boolean;
  rates?: Record<string, number>; // Effective date → kopecks per hour.
  code: string;
  email: string;
};
export type Hours = { start: string; end: string };
export type Shift = Hours & {
  id: string;
  who: string;
  shop: number;
  day: string;
  note: string;
  mark?: string;
  autoPlanned?: true;
  actual?: Hours; // Explicit override only. Completed shifts default to their published hours.
  absent?: true;
};
export type Notice = { id: string; who: string; title: string; text: string; date: string; seen: boolean; shiftDay?: string };
export type WeekPattern = Record<number, Hours[]>;
export type PendingSwap = {
  id: string;
  give: string;
  take: string | null; // No shift in return for a one-way transfer.
  from: string;
  to: string;
  signature: string;
  seen: boolean;
};
export type Data = {
  sheetSource?: string; // Saved Google Sheet ID, visible to the admin only.
  planSettings?: Record<string, PlanSettings & { rules: import("./plan-rules").PlanRule[] }>;
  swaps?: PendingSwap[];
  patterns?: Record<string, WeekPattern>;
  draftPatterns?: Record<string, WeekPattern>;
  layout?: number;
  people: Person[];
  live: Shift[];
  published: string[];
  drafts: Record<string, Shift[]>;
  notices: Notice[];
};
export type PublicShift = Hours & {
  status?: string;
  sheetColor?: string;
  full?: true;
  switchAt?: { start: string; mark: string };
  day: string;
  shop: number;
  mark: string;
  name: string;
  mine: boolean;
};
export type SwapChoice = PublicShift & { id: string };
export type Exchange = {
  id: string;
  incoming: boolean;
  seen: boolean;
  mine: SwapChoice;
  other: SwapChoice;
};
export type Transfer = {
  id: string;
  incoming: boolean;
  seen: boolean;
  colleague: string;
  slot: SwapChoice;
};
export type View = Data & {
  buyer?: true;
  supplies?: import("../requests/model").SupplyState;
  transfers?: Transfer[];
  exchanges?: Exchange[];
  board: PublicShift[];
  profile: string;
  version: number;
  now: string;
  admin: boolean;
};
export type RateUpdate = { id: string; from?: string; previous: number | null; amount: number };
export type ProfileRate = { month: string; amount: number } | { month: string; entries: RateUpdate[] };
// Slots use a day of month, shop, period (morning, evening, full), station and staff index.
export type PlanSlot = [number, number, 0 | 1 | 2, "Э" | "К", number];
// A replacement covers complete days in one transaction. Each slot indexes
// days and people, so a schedule crossing years does not need separate saves.
export type ImportTotals = { added: number; replaced: number; removed: number; historical: number };
export type PlanReset = { from: string; scope: "auto" | "all"; count: number };
export type PlanSettings = { from: string; allowFull: boolean; excluded: string[] };
export type Change =
  | { type: "sheetSource"; id: string | null }
  | { type: "planPriority"; who: string; shop: number; priority: NonNullable<PlanPreference["priority"]> }
  | { type: "planDraft"; month: string; people: string[]; slots: PlanSlot[]; requestText?: string; reset?: PlanReset; settings?: PlanSettings }
  | { type: "importDraft"; month: string; people: string[]; slots: PlanSlot[] }
  | { type: "replaceImport"; days: string[]; preserve?: number[]; people: string[]; slots: PlanSlot[]; confirmed: ImportTotals; sourceId?: string }
  | { type: "clearPlan"; month: string; reset: PlanReset }
  | { type: "publishMonth"; month: string }
  | { type: "save"; week: string; item: Shift; dates: string[] }
  | { type: "delete"; week: string; id: string }
  | { type: "copy" | "publish" | "discard"; week: string }
  | { type: "confirm"; id: string; hours: Hours | "absent" | null }
  | { type: "rates"; month: string; entries: RateUpdate[] }
  | { type: "person"; person: Person; rate?: ProfileRate }
  | { type: "replace"; week: string; ids: string[]; who: string }
  | { type: "offer"; give: string; take: string }
  | { type: "transfer"; give: string; recipient: string }
  | { type: "answer"; id: string; action: "accept" | "decline" | "cancel" }
  | { type: "weeks"; action: "discard" | "publish"; weeks: string[] }
  | { type: "pattern"; week: string; shop: number; hours: Hours[] }
  | { type: "seen" };
export const shops = coffeeShops;
export const locationName = (shop: number) => shops[shop].name;
export const weekNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const longDays = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
export const monthNames = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];
export const months = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];
export const shortMonths = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];
export const moscowNow = () => new Date(Date.now() + 10800000).toISOString().slice(0, 16);
export const dateOf = (d: string) => new Date(d + "T12:00:00Z");
export const validDay = (d: string) =>
  typeof d === "string" &&
  /^(19|20|21)\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(dateOf(d).getTime()) &&
  dateOf(d).toISOString().slice(0, 10) === d;
export const add = (d: string, n: number) =>
  new Date(dateOf(d).getTime() + n * 86400000).toISOString().slice(0, 10);
export const dow = (d: string) => (dateOf(d).getUTCDay() + 6) % 7;
export const monday = (d: string) => add(d, -dow(d));
export const days = (w: string, n = 7) => Array.from({ length: n }, (_, i) => add(w, i));
export const num = (d: string) => Number(d.slice(8));
export const month = (d: string) => Number(d.slice(5, 7)) - 1;
export const startOfMonth = (d: string) => d.slice(0, 7) + "-01";
export const stepMonth = (d: string, offset: number) =>
  new Date(Date.UTC(+d.slice(0, 4), month(d) + offset, 1)).toISOString().slice(0, 10);
export const monthTitle = (d: string) => monthNames[month(d)] + " " + d.slice(0, 4);
export const fullDay = (d: string) => num(d) + " " + months[month(d)];
export const shortDay = (d: string) => num(d) + " " + shortMonths[month(d)];
export const prettyDay = (d: string, today: string) =>
  (d === today
    ? "Сегодня"
    : d === add(today, 1)
      ? "Завтра"
      : d === add(today, -1)
        ? "Вчера"
        : longDays[dow(d)]) +
  ", " +
  fullDay(d);
export function range(w: string, small = false) {
  const end = add(w, 6),
    fmt = small ? shortDay : fullDay;
  return (month(w) === month(end) ? num(w) : fmt(w)) + " – " + fmt(end);
}
export const parseTime = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3);
export const endTime = (s: Hours) => (s.end === "00:00" ? 1440 : parseTime(s.end));
export const minutes = (a: Hours) => endTime(a) - parseTime(a.start);
export const sum = (shifts: Hours[]) => shifts.reduce((t, s) => t + minutes(s), 0);
export const duration = (n: number) => Math.floor(n / 60) + " ч" + (n % 60 ? " " + (n % 60) + " мин" : "");
export const countShifts = (n: number) =>
  n +
  " " +
  (n % 100 >= 11 && n % 100 <= 14
    ? "смен"
    : n % 10 === 1
      ? "смена"
      : [2, 3, 4].includes(n % 10)
        ? "смены"
        : "смен");
export const hoursLabel = (s: Hours) => s.start + " – " + s.end;
export const endStamp = (s: Shift) => (s.end === "00:00" ? add(s.day, 1) + "T00:00" : s.day + "T" + s.end);
// Only published shifts are passed here. No timer job or database write is
// necessary when a shift ends. The clock comes from the server in Moscow time.
export function workedMinutes(s: Shift, now: string) {
  return !s.absent && endStamp(s) <= now ? minutes(s.actual ?? s) : 0;
}
export function hasCorrection(s: Shift) {
  return !!s.absent || !!(s.actual && (s.actual.start !== s.start || s.actual.end !== s.end));
}
// Replacements and accepted transfers must survive the next automatic recalculation.
export function reassigned(s: Shift, who: string): Shift {
  const { autoPlanned, ...row } = s;
  return { ...row, who, note: "" };
}
export const started = (s: Shift, now: string) => s.day + "T" + s.start <= now;
export function isMorning(s: Hours, pair?: Hours[]) {
  // For a custom week use its shift boundaries, including an early handover.
  if (pair) {
    if (s.start === pair[0].start) return true;
    if (s.start === pair[1].start) return false;
    const start = parseTime(s.start),
      end = endTime(s);
    const shared = pair.map((t) =>
      Math.max(0, Math.min(end, endTime(t)) - Math.max(start, parseTime(t.start))),
    );
    if (shared[0] !== shared[1]) return shared[0] > shared[1];
  }
  return parseTime(s.start) < 14 * 60;
}
export const initials = (n: string) =>
  n
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
export const byDate = (a: Shift, b: Shift) => (a.day + a.start).localeCompare(b.day + b.start);
export const within = (a: Shift[], week: string) => a.filter((s) => monday(s.day) === week).sort(byDate);
export const planned = (d: Data, w: string) => d.drafts[w] ?? within(d.live, w);
export function overlap(a: Shift, b: Shift) {
  return (
    a.id !== b.id &&
    a.who === b.who &&
    a.day === b.day &&
    parseTime(a.start) < endTime(b) &&
    parseTime(b.start) < endTime(a)
  );
}
export function hourError(s: Hours) {
  const valid = (t: string) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (!valid(s.start) || !valid(s.end)) return "Укажите время начала и конца.";
  if (s.start === s.end || minutes(s) <= 0)
    return "Конец смены должен быть позже начала. Для полуночи укажите 00:00.";
  return "";
}
export function conflictMessage(s: Shift) {
  return (
    "На " +
    fullDay(s.day) +
    " уже есть смена " +
    hoursLabel(s) +
    " · " +
    locationName(s.shop) +
    ". Выберите другое время."
  );
}
export function changes(d: Data, w: string) {
  const live = within(d.live, w),
    draft = planned(d, w);
  const added = draft.filter((s) => !live.some((b) => b.id === s.id));
  const removed = live.filter((s) => !draft.some((b) => b.id === s.id));
  const edited = draft.filter((s) => live.some((b) => b.id === s.id && different(b, s)));
  return { added, removed, edited, total: added.length + removed.length + edited.length };
}
export function different(s: Shift, b: Shift) {
  return (
    s.who !== b.who ||
    s.day !== b.day ||
    s.shop !== b.shop ||
    s.start !== b.start ||
    s.end !== b.end ||
    (s.mark || "") !== (b.mark || "") ||
    s.note !== b.note
  );
}
export const station = (mark?: string) =>
  mark === "Э" ? "Эспрессо" : mark === "К" ? "Касса" : mark === "Э/К" ? "Обе позиции" : "Без позиции";
export const stationOptions = ["Э", "К", "Э/К", ""];
export const presetHours = (shop: number) => {
  const [start, mid, end] = shops[shop].shiftHours;
  return [
    { start, end: mid },
    { start: mid, end },
  ];
};

// Older rosters embedded a trainee label in the name. Never infer access from it.
export function displayName(raw: string) {
  return raw.trim().replace(/\s+стаж[её]р$/iu, "");
}
export function normalizeSearch(raw: string) {
  return raw.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
}
