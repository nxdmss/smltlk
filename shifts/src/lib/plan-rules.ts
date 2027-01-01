import {
  type Person, displayName, month as monthIndex, monthNames, months, monthTitle, normalizeSearch,
  shops, shortMonths, validDay,
} from "./schedule";

export type PlanRule = {
  who: string;
  day: string;
  kind: "off" | "first" | "second" | "full";
  shop?: number;
};

const normalize = (s: string) => normalizeSearch(s).replace(/\s+/g, " ").replace(/№\s+/g, "№");

export function planNames(people: Person[]): Map<string, string> {
  const names = new Map<string, string>();
  const groups = new Map<string, Person[]>();
  for (const p of people) {
    if (p.archived) continue;
    const name = displayName(p.name);
    names.set(p.id, name);
    const key = normalize(name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  for (const group of groups.values()) {
    if (group.length > 1) {
      group.forEach((p, i) => names.set(p.id, names.get(p.id) + " №" + (i + 1)));
    }
  }
  return names;
}

function nameIndex(people: Person[], names: Map<string, string>) {
  const index = new Map<string, Set<string>>();
  for (const p of people) {
    const label = names.get(p.id);
    if (!label) continue;
    for (const raw of [label, p.name, p.priorName]) {
      if (!raw) continue;
      for (const key of [normalize(raw), normalize(displayName(raw))]) {
        if (!index.has(key)) index.set(key, new Set());
        index.get(key)!.add(p.id);
      }
    }
  }
  // Prefer a complete name or a numbered label over the shared short name.
  return [...index].sort(([a], [b]) => b.length - a.length);
}

const kinds: [PlanRule["kind"], RegExp][] = [
  ["off", /(?:^| )(?:вых\.?|выходн(?:ой|ые)|отдых)(?= |$)/],
  ["first", /(?:^| )(?:первая|1-я|утро|утром)(?: смена)?(?= |$)/],
  ["second", /(?:^| )(?:вторая|2-я|вечер|вечером)(?: смена)?(?= |$)/],
  ["full", /(?:^| )(?:полная(?: смена)?|полный день|весь день)(?= |$)/],
];

function parseDate(value: string, month: string) {
  const match = /^(\d{1,2})(?:\.(\d{1,2})(?:\.(\d{4}))?| ([а-я]+)\.?)?$/.exec(value.trim());
  if (!match) return;
  const [, d, m, year, word] = match;
  const index = monthIndex(month);
  if (m && +m !== index + 1) return;
  if (year && year !== month.slice(0, 4)) return;
  if (word && !["числа", "число", months[index], shortMonths[index], normalize(monthNames[index])].includes(word)) return;
  const day = month.slice(0, 8) + d.padStart(2, "0");
  if (validDay(day)) return Number(d);
}

function parseDates(text: string, month: string) {
  const days = new Set<string>();
  for (const item of text.split(",")) {
    const ends = item.split(/[-–—]/);
    const start = parseDate(ends[0], month);
    const end = ends.length === 1 ? start : parseDate(ends[1], month);
    if (!start || !end || ends.length > 2 || start > end) return;
    for (let d = start; d <= end; d++) days.add(month.slice(0, 8) + String(d).padStart(2, "0"));
  }
  return [...days];
}

export function parseRules(text: string, people: Person[], month: string): { rules: PlanRule[]; errors: string[] } {
  if (!validDay(month) || !month.endsWith("-01")) return { rules: [], errors: ["Выберите месяц графика."] };
  const names = planNames(people);
  const index = nameIndex(people, names);
  const rules = new Map<string, PlanRule>();
  const errors: string[] = [];
  for (const row of text.split(/[\n;]/)) {
    const line = normalize(row);
    if (!line) continue;
    const fail = (message: string) => errors.push("«" + row.trim() + "». " + message);
    const match = index.find(([name]) => line === name || line.startsWith(name + " "));
    if (!match) {
      fail("Укажите имя из списка команды в начале строки.");
      continue;
    }
    const [who, ...others] = [...match[1]];
    if (others.length) {
      fail("Уточните сотрудника. " + [who, ...others].map(id => names.get(id)).join(" / "));
      continue;
    }
    let rest = line.slice(match[0].length).trim();
    const shift = kinds.find(([, pattern]) => pattern.test(rest));
    if (!shift) {
      fail("Укажите «выходной», «первая», «вторая» или «полная».");
      continue;
    }
    const [kind, pattern] = shift;
    rest = rest.replace(pattern, "").trim();
    const place = /(?:^| )(?:st|ст)\s*[-–]?\s*(\d+)(?= |$)/.exec(rest);
    const shop = place ? Number(place[1]) - 1 : undefined;
    if (shop !== undefined && (!shops[shop] || kind === "off")) {
      fail(kind === "off" ? "Для выходного уберите точку." : "Укажите точку от ST-1 до ST-" + shops.length + ".");
      continue;
    }
    if (place) rest = rest.replace(place[0], "").trim();
    const days = parseDates(rest, month);
    if (!days) {
      fail("Проверьте даты за выбранный месяц («" + monthTitle(month) + "»). Пример записи — 9, 12–14.");
      continue;
    }
    for (const day of days) {
      const key = who + "/" + day;
      const other = rules.get(key);
      if (other && (other.kind !== kind || (other.shop !== undefined && shop !== undefined && other.shop !== shop))) {
        fail("Противоречивые пожелания на " + Number(day.slice(8)) + " " + months[monthIndex(month)] + ".");
      } else if (shop !== undefined) {
        rules.set(key, { who, day, kind, shop });
      } else if (!other) {
        rules.set(key, { who, day, kind });
      }
    }
  }
  return { rules: [...rules.values()], errors };
}
