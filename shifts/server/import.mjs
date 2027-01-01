import { readFileSync, statSync } from "node:fs";
import {
  validDay,
  validBadge,
  validSkill,
  cleanPlanPreference,
  validSheetColor,
  monday,
  hourError,
  shops,
  stationOptions,
  patternError,
  seed,
  moscowNow,
} from "./domain.mjs";

function check(value) {
  if (!value)
    throw new Error("Проверьте файл smalltalk-roster.json. Нужен свежий экспорт из админки Small Talk.");
}
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const text = (x, len) => typeof x === "string" && x.length <= len;
const validId = (x) => text(x, 90) && /^[a-zA-Z0-9_-]+$/.test(x);
const validWeek = (w) => validDay(w) && monday(w) === w;
function times(h) {
  check(obj(h) && !hourError(h));
  return { start: h.start, end: h.end };
}
function patterns(value = {}) {
  check(obj(value));
  const result = {};
  for (const [w, locations] of Object.entries(value)) {
    check(validWeek(w) && obj(locations));
    result[w] = {};
    for (const [shop, pair] of Object.entries(locations)) {
      check(/^[0-3]$/.test(shop) && Array.isArray(pair) && pair.length === 2 && !patternError(pair));
      result[w][shop] = pair.map(times);
    }
  }
  return result;
}
export function imported(json) {
  check(
    obj(json) &&
      json.format === "smalltalk-roster-v1" &&
      Number.isSafeInteger(json.version) &&
      json.version > 0,
  );
  const x = json.roster;
  check(
    obj(x) &&
      Array.isArray(x.people) &&
      x.people.length > 0 &&
      x.people.length <= 100 &&
      Array.isArray(x.published) &&
      x.published.every(validWeek) &&
      obj(x.drafts),
  );
  const ids = new Set();
  const people = x.people.map((p) => {
    check(
      obj(p) &&
        validId(p.id) &&
        !ids.has(p.id) &&
        p.id !== "manager" &&
        text(p.name, 52) &&
        p.name.trim() &&
        text(p.job, 36) &&
        p.job.trim() &&
        (p.skill === undefined || validSkill(p.skill)) &&
        (p.badge === undefined || validBadge(p.badge, p.skill)) &&
        (p.sheetColor === undefined || validSheetColor(p.sheetColor)) &&
        (p.archived === true || p.archived == null),
    );
    const planPreference = cleanPlanPreference(p.planPreference);
    ids.add(p.id);
    return {
      id: p.id,
      name: p.name,
      job: p.job,
      ...(p.skill ? { skill: p.skill } : {}),
      ...(p.badge ? { badge: p.badge } : {}),
      ...(planPreference ? { planPreference } : {}),
      ...(p.sheetColor ? { sheetColor: p.sheetColor.toUpperCase() } : {}),
      code: "",
      email: "",
      ...(p.archived ? { archived: true } : {}),
    };
  });
  check(people.some((p) => p.id === "p0" && !p.archived));
  function rows(list, week) {
    check(Array.isArray(list));
    const used = new Set();
    return list.map((s) => {
      check(
        obj(s) &&
          validId(s.id) &&
          !used.has(s.id) &&
          ids.has(s.who) &&
          validDay(s.day) &&
          (!week || monday(s.day) === week) &&
          Number.isInteger(s.shop) &&
          shops[s.shop] &&
          stationOptions.includes(s.mark ?? "") &&
          text(s.note, 180) &&
          (s.absent == null || (s.absent === true && !s.actual)),
      );
      used.add(s.id);
      return {
        id: s.id,
        day: s.day,
        shop: s.shop,
        who: s.who,
        mark: s.mark ?? "",
        note: s.note,
        ...times(s),
        ...(s.actual ? { actual: times(s.actual) } : {}),
        ...(s.absent ? { absent: true } : {}),
      };
    });
  }
  const drafts = {};
  for (const [w, list] of Object.entries(x.drafts)) {
    check(validWeek(w));
    drafts[w] = rows(list, w);
  }
  return {
    layout: 4,
    people,
    published: x.published,
    live: rows(x.live),
    drafts,
    patterns: patterns(x.patterns),
    draftPatterns: patterns(x.draftPatterns),
    notices: [],
  };
}
export function loadSchedule(file) {
  if (!file) return { data: seed(moscowNow()), source: "Пустой график" };
  check(statSync(file).size <= 8 * 1024 * 1024);
  const payload = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  return { data: imported(payload), source: "Перенос из закрытого сайта, версия " + payload.version };
}
