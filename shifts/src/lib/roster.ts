import { duties, publicDuty, partsOf } from "./full-shifts";
import {
  hoursFor,
  patternChanges,
  patternError,
  retime,
  firstConflict,
  samePattern,
  cleanPattern,
  replacements,
} from "./weekly";
import type { Change, Data, Hours, Person, ProfileRate, Shift, View } from "./schedule";
import {
  monday,
  startOfMonth,
  add,
  shops,
  locationName,
  fullDay,
  byDate,
  hourError,
  validDay,
  within,
  planned,
  reassigned,
  overlap,
  conflictMessage,
  changes,
  different,
  hoursLabel,
  endStamp,
  hasCorrection,
  minutes,
  duration,
  stationOptions,
  displayName,
} from "./schedule";

import { assignmentError, canStaff, sameAssignment, skillNames, staffLabels, validBadge, validSkill } from "./skills";
import { effectiveRates, hourlyRate } from "./pay";
import { applyPlan, cleanPlanPreference } from "./plan-draft";
import { applyReplacement } from "./replace-import";
import { validSheetId } from "./sheet-source";
import { applyImportDraft } from "./import-draft";
import { sheetColors, validSheetColor } from "./sheet-color";
import { Invalid, check, notify } from "./events";
export { Invalid };
import { answerSwap, proposeSwap, proposeTransfer, currentExchanges, removeInvalidSwaps } from "./swaps";

const uid = () => crypto.randomUUID();

export { seed } from "./initial";

// Old notifications contain the street as plain text. Display the shop code
// in both halves of a change notice without rewriting historical records.
const previousAddresses = [
  "ул. Малагусейнова, 23",
  "ул. Гагарина, 32",
  "ул. Гамзата Цадаса, 10Б",
  "пр. Имама Шамиля, 1А",
];
function noticeText(text: string) {
  return previousAddresses.reduce((result, address, i) => result.replaceAll(address, locationName(i)), text);
}

export function project(
  data: Data,
  owner: boolean,
  profile: string,
  admin: boolean,
  version: number,
  now: string,
): View {
  check(!admin || owner, "Нет доступа к управлению.");
  const labels = staffLabels(data.people);
  function profileView(p: Person) {
    const { name, status } = labels.get(p.id)!;
    const { planPreference, ...profile } = p;
    return {
      ...profile, name, job: status, email: "", code: "",
      ...(admin && planPreference ? { planPreference } : {}),
      ...(admin && name !== p.name ? { priorName: p.name } : {}),
    };
  }
  if (admin) {
    return {
      ...data,
      people: data.people.map(profileView),
      swaps: undefined,
      notices: data.notices.filter((n) => n.who === "manager"),
      board: [],
      profile: "",
      version,
      now,
      admin: true,
    };
  }
  const visible = data.live.filter((s) => data.published.includes(monday(s.day)));
  const colors = sheetColors(data.people);
  const board = duties(visible, { patterns: data.patterns }).map((s) => {
    const label = labels.get(s.who);
    return {
      ...publicDuty(s, label?.name || "Сотрудник", s.who === profile, label?.status),
      sheetColor: colors.get(s.who),
    };
  });
  // Purchasing is a separate account. Return only the public schedule.
  if (profile === "buyer") return {
    profile, buyer: true, admin: false, version, now, board,
    patterns: data.patterns, published: data.published,
    live: [], people: [], drafts: {}, notices: [],
  };
  const person = data.people.find((p) => p.id === profile);
  check(person, "Профиль не найден.");
  return {
    live: visible.filter((s) => s.who === profile),
    patterns: data.patterns,
    board,
    profile,
    version,
    now,
    admin: false,
    ...currentExchanges(data, profile, now),
    published: data.published,
    drafts: {},
    notices: data.notices.filter((n) => n.who === profile).map((n) => ({ ...n, text: noticeText(n.text) })),
    people: [profileView(person)],
  };
}
function checkRate(month: string, amount: number) {
  check(
    validDay(month) &&
      startOfMonth(month) === month &&
      Number.isSafeInteger(amount) &&
      amount > 0 &&
      amount <= 999999999,
    "Проверьте месяц и ставку за час.",
  );
}

function changeRates(d: Data, { month, entries }: Extract<Change, { type: "rates" }>) {
  // At most one monthly rate plus five Mondays saved by the previous version.
  check(
    Array.isArray(entries) && entries.length > 0 && entries.length <= 6 * d.people.length,
    "Укажите ставки.",
  );
  const people = new Map(d.people.filter((p) => !p.archived).map((p) => [p.id, p]));
  const seen = new Set<string>();
  const modified = new Map<Person, Record<string, number>>();
  // Validate the entire batch before committing. Only existing changes can
  // be edited inside the month. New rates always start on the first.
  for (const entry of entries) {
    const person = people.get(entry?.id);
    check(person, "Проверьте список сотрудников.");
    checkRate(month, entry.amount);
    const rates = modified.get(person) ?? effectiveRates(person);
    const from = entry.from ?? month;
    check(
      from === month || (validDay(from) && startOfMonth(from) === month && Object.hasOwn(rates, from)),
      "Проверьте дату ставки.",
    );
    const key = person.id + "/" + from;
    check(!seen.has(key), "Ставка указана дважды.");
    seen.add(key);
    check(
      (hourlyRate(person, from) ?? null) === entry.previous,
      "Ставка уже изменилась. Проверьте сумму у сотрудника " + person.name + ".",
    );
    rates[from] = entry.amount;
    modified.set(person, rates);
  }
  for (const [person, rates] of modified) person.rates = rates;
}

function staffChange(d: Data, form: Person, rate?: ProfileRate) {
  check(
    form && typeof form.name === "string" && typeof form.email === "string",
    "Проверьте поля профиля.",
  );
  const previous = d.people.find((p) => p.id === form.id);
  // An older client can omit the field. Only an explicit empty string resets it.
  const color = form.sheetColor === undefined ? previous?.sheetColor : form.sheetColor;
  check(color === undefined || color === "" || validSheetColor(color), "Проверьте цвет в таблице.");
  const name = displayName(form.name),
    email = form.email.trim().toLowerCase() || previous?.email || "",
    skill = form.skill === undefined ? previous?.skill : form.skill;
  check(skill === undefined || validSkill(skill), "Выберите статус сотрудника.");
  // Legacy forms omit badges. Demoting a barista also removes the senior label.
  const inherited = previous?.badge === "senior" && skill !== "barista" ? undefined : previous?.badge;
  const badge = form.badge === undefined ? inherited : form.badge;
  check(badge === undefined || badge === "" || validBadge(badge, skill), "Проверьте отметку сотрудника.");
  check(name.length >= 2 && name.length <= 52 && !/\s/.test(name), "Укажите только имя.");
  check(
    !email || (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 180),
    "Проверьте почту сотрудника.",
  );
  check(!email || !d.people.some((p) => p.email === email && p.id !== form.id), "Эта почта уже занята.");
  // The card displays only a first name. Editing the location must not erase a
  // legacy full name or trainee suffix used to tell namesakes apart.
  const sameLabels = previous && skill === previous.skill &&
    name === displayName(previous.name).split(/\s+/)[0];
  const person: Person = {
    id: form.id || uid(),
    name: sameLabels ? previous.name : name,
    code: "",
    email,
    skill,
    job: sameLabels ? previous.job : skill ? skillNames[skill] : "Без статуса",
  };
  if (badge) person.badge = badge;
  // Older clients omit this field. Sending {} explicitly clears it.
  const preference = cleanPlanPreference(
    form.planPreference === undefined ? previous?.planPreference : form.planPreference,
  );
  if (preference) person.planPreference = preference;
  if (previous?.rates) person.rates = { ...previous.rates };
  if (color) person.sheetColor = color.toUpperCase();
  if (rate !== undefined) {
    check(rate && typeof rate === "object", "Проверьте ставку за час.");
    if ("entries" in rate) {
      // Older months can contain several periods. The card can only edit this person's rates.
      changeRates({ ...d, people: [person] }, { type: "rates", month: rate.month, entries: rate.entries });
    } else {
      checkRate(rate.month, rate.amount);
      person.rates = { ...effectiveRates(person), [rate.month]: rate.amount };
    }
  }
  if (!form.id) {
    check(d.people.length < 100, "До 100 сотрудников в команде.");
    d.people.push(person);
  } else {
    const index = d.people.findIndex((p) => p.id === form.id);
    check(index >= 0 && !d.people[index].archived, "Сотрудник не найден.");
    d.people[index] = person;
  }
}
function details(s: Shift) {
  return (
    fullDay(s.day) + ", " + hoursLabel(s) + (s.mark ? " · " + s.mark : "") + " · " + locationName(s.shop)
  );
}
function discard(d: Data, w: string) {
  delete d.drafts[w];
  if (d.draftPatterns) delete d.draftPatterns[w];
}
// Do not invalidate published assignments on rollout or after a demotion.
// Re-check new placements in old drafts as well as direct editor requests.
function checkAssignments(d: Data, rows: Shift[], before: Shift[], now: string) {
  const people = new Map(d.people.map((p) => [p.id, p]));
  const live = new Map(before.map((s) => [s.id, s]));
  for (const s of rows) {
    const prev = live.get(s.id);
    if ((prev && sameAssignment(prev, s)) || endStamp(s) <= now) continue;
    const person = people.get(s.who);
    if (!canStaff(person, s.mark)) {
      const label = staffLabels(d.people).get(s.who);
      throw new Invalid([label?.name, label?.status, fullDay(s.day), assignmentError(person)].join(" · "));
    }
  }
}
function publish(d: Data, w: string, now: string) {
  const before = within(d.live, w),
    after = d.drafts[w] ?? [];
  check(d.drafts[w] || !d.published.includes(w), "Нет изменений для публикации.");
  checkAssignments(d, after, before, now);
  const changedDays: string[] = [];
  for (const s of before) {
    const changed = after.find((b) => b.id === s.id && b.who === s.who);
    if (!changed || different(s, changed)) changedDays.push(changed?.day ?? s.day);
    if (!changed) notify(d, s.who, "Смена отменена", details(s), now, s.day);
    else if (different(s, changed))
      notify(
        d,
        s.who,
        "Смена изменена",
        "Было " + details(s) + ". Теперь " + details(changed) + (changed.note ? ". " + changed.note : ""),
        now,
        changed.day,
      );
  }
  for (const s of after)
    if (!before.some((b) => b.id === s.id && b.who === s.who)) {
      changedDays.push(s.day);
      notify(d, s.who, "Новая смена", details(s), now, s.day);
    }
  const firstDay = changedDays.sort()[0] ?? (patternChanges(d, w).length ? w : undefined);
  d.live = [...d.live.filter((s) => monday(s.day) !== w), ...after].sort(byDate);
  if (!d.published.includes(w)) d.published.push(w);
  if (d.draftPatterns?.[w]) {
    const final = cleanPattern({ ...d.patterns?.[w], ...d.draftPatterns[w] });
    d.patterns ??= {};
    if (Object.keys(final).length) d.patterns[w] = final;
    else delete d.patterns[w];
  }
  discard(d, w);
  return firstDay;
}
// A draft can cover the end of one month and the beginning of another.
// Publish only the visible side, then keep the other side as a draft.
function publishMonth(d: Data, first: string, now: string) {
  check(validDay(first) && first === startOfMonth(first), "Выберите месяц.");
  const inside = (s: Shift) => startOfMonth(s.day) === first;
  const plans: { w: string; next: Shift[]; original: Shift[] }[] = [];
  for (const [w, original] of Object.entries(d.drafts)) {
    const before = within(d.live, w);
    const complete = startOfMonth(w) === first && startOfMonth(add(w, 6)) === first;
    const c = changes(d, w);
    const moves = new Set(c.edited.map((s) => s.id));
    if (
      ![...c.added, ...c.removed, ...c.edited, ...before.filter((s) => moves.has(s.id))].some(inside) &&
      !(complete && patternChanges(d, w).length)
    )
      continue;
    if (!complete) {
      check(
        !patternChanges(d, w).length &&
          !c.edited.some((s) => inside(s) !== inside(before.find((b) => b.id === s.id)!)),
        "В неделе на границе месяцев изменены общие часы или дата перенесена между месяцами. Опубликуйте эту неделю в плитках.",
      );
    }
    const next = [...before.filter((s) => !inside(s)), ...original.filter(inside)].sort(byDate);
    const collision = firstConflict(next, next);
    check(!collision, "Смены на границе месяца пересекаются. Проверьте неделю в плитках.");
    plans.push({ w, next, original });
  }
  check(plans.length, "Нет правок для публикации.");
  const days: string[] = [];
  for (const { w, next, original } of plans) {
    d.drafts[w] = next;
    const day = publish(d, w, now);
    if (day) days.push(day);
    d.drafts[w] = original;
    if (!changes(d, w).total) discard(d, w);
  }
  return days.sort()[0];
}
export function applyChange(
  d: Data,
  c: Change,
  profile: string,
  owner: boolean,
  now: string,
  accounts: ReadonlySet<string> = new Set(),
) {
  let publishedDay;
  if (c.type === "offer" || c.type === "transfer" || c.type === "answer") {
    check(
      !owner && d.people.some((p) => p.id === profile && !p.archived),
      "Обмен доступен только сотрудникам.",
    );
    if (c.type === "offer") proposeSwap(d, profile, c.give, c.take, now, accounts);
    else if (c.type === "transfer") proposeTransfer(d, profile, c.give, c.recipient, now, accounts);
    else answerSwap(d, profile, c, now);
  } else {
    publishedDay = changeSchedule(d, c, profile, owner, now);
  }
  // Planning and importing must not affect published exchanges or inboxes.
  if (c.type !== "replaceImport" && c.type !== "sheetSource" && c.type !== "importDraft" && c.type !== "planDraft" && c.type !== "clearPlan" && c.type !== "planPriority")
    removeInvalidSwaps(d, now);
  return publishedDay;
}

function changeSchedule(
  d: Data,
  c: Exclude<Change, { type: "offer" | "transfer" | "answer" }>,
  profile: string,
  owner: boolean,
  now: string,
) {
  if (c.type === "seen") {
    for (const n of d.notices) if (n.who === (owner ? "manager" : profile)) n.seen = true;
    if (!owner) for (const s of d.swaps ?? []) if (s.to === profile) s.seen = true;
    return;
  }
  check(owner, "Изменять график может только администратор.");
  if (c.type === "sheetSource") {
    if (c.id === null) delete d.sheetSource;
    else {
      check(validSheetId(c.id), "Проверьте ссылку на таблицу.");
      d.sheetSource = c.id;
    }
    return;
  }
  if (c.type === "replaceImport") return applyReplacement(d, c, now, uid);
  if (c.type === "importDraft") return applyImportDraft(d, c, now, uid);
  if (c.type === "planPriority") {
    const person = d.people.find(p => p.id === c.who);
    check(
      person && !person.archived && validSkill(person.skill) && person.badge !== "management",
      "Сотрудник недоступен для автографика.",
    );
    const current = person.planPreference;
    check(current?.shop !== undefined && current.shop === c.shop, "Проверьте точку в карточке сотрудника.");
    person.planPreference = cleanPlanPreference({ ...current, priority: c.priority });
    return;
  }
  if (c.type === "planDraft" || c.type === "clearPlan") return applyPlan(d, c, now, uid);
  if (c.type === "publishMonth") return publishMonth(d, c.month, now);
  if (c.type === "weeks") {
    check(
      (c.action === "publish" || c.action === "discard") &&
        Array.isArray(c.weeks) &&
        c.weeks.length >= 1 &&
        c.weeks.length <= 6 &&
        new Set(c.weeks).size === c.weeks.length,
      "Выберите недели.",
    );
    for (const w of c.weeks) check(validDay(w) && monday(w) === w && d.drafts[w], "Черновик уже изменён.");
    if (c.action === "publish") return c.weeks.map(w => publish(d, w, now)).sort()[0];
    for (const w of c.weeks) discard(d, w);
    return;
  }
  if (c.type === "rates") return changeRates(d, c);
  if (c.type === "person") return staffChange(d, c.person, c.rate);
  if (c.type === "confirm") {
    const s = d.live.find((v) => v.id === c.id);
    check(
      s && d.published.includes(monday(s.day)) && endStamp(s) <= now,
      "Изменить часы можно после окончания опубликованной смены.",
    );
    const draft = d.drafts[monday(s.day)];
    const copy = draft?.find((item) => item.id === s.id);
    check(!draft || (copy && !different(s, copy)), "Сначала опубликуйте или отмените правки этой смены.");
    const absent = c.hours === "absent";
    let override: Hours | undefined;
    if (c.hours !== null && c.hours !== "absent") {
      check(c.hours && typeof c.hours === "object", "Проверьте время.");
      const error = hourError(c.hours);
      check(!error, error);
      if (c.hours.start !== s.start || c.hours.end !== s.end)
        override = { start: c.hours.start, end: c.hours.end };
    }
    const test = { ...s, ...override };
    if (!absent) {
      check(endStamp(test) <= now, "Укажите уже отработанное время.");
      const conflict = (b: Shift) => !b.absent && overlap(test, { ...b, ...b.actual });
      check(!d.live.some(conflict), "Это время пересекается с другой сменой.");
      check(!draft?.some(conflict), "Это время пересекается со сменой в черновике.");
    }
    // A later publish of an unrelated draft must not undo the exception.
    for (const row of [s, copy]) {
      if (!row) continue;
      delete row.actual;
      delete row.absent;
      if (absent) row.absent = true;
      else if (override) row.actual = { ...override };
    }
    notify(
      d,
      s.who,
      absent ? "Отмечен невыход" : override ? "Часы изменены" : "Часы восстановлены по графику",
      fullDay(s.day) +
        " · " +
        locationName(s.shop) +
        " · " +
        hoursLabel(test) +
        " · " +
        duration(absent ? 0 : minutes(test)),
      now,
    );
    return;
  }
  const w = c.week;
  check(validDay(w) && monday(w) === w, "Выберите неделю.");
  if (c.type === "discard") {
    discard(d, w);
    return;
  }
  if (c.type === "publish") return publish(d, w, now);
  let rows = planned(d, w).slice();
  if (c.type === "replace") {
    check(Array.isArray(c.ids) && c.ids.length >= 1 && c.ids.length <= 2, "Выберите смену.");
    const slots = rows.filter((s) => c.ids.includes(s.id));
    check(
      slots.length === c.ids.length && slots.every((s) => !s.actual && !s.absent && endStamp(s) > now),
      "Смена недоступна для замены.",
    );
    if (slots.length === 2) {
      check(
        duties(rows, d).some((s) => s.parts && partsOf(s).every((part) => c.ids.includes(part.id))),
        "Полная смена изменилась.",
      );
    }
    check(
      replacements(d, slots, w).some(({ p }) => p.id === c.who),
      "Сотрудник занят или нет допуска к этой позиции.",
    );
    rows = rows.map((s) => (c.ids.includes(s.id) ? reassigned(s, c.who) : s));
  } else if (c.type === "pattern") {
    check(Number.isInteger(c.shop) && shops[c.shop], "Выберите точку.");
    const error = patternError(c.hours);
    check(!error, error);
    const pair = c.hours.map((t) => ({ start: t.start, end: t.end }));
    const adjusted = retime(rows, c.shop, hoursFor(d, w, c.shop), pair, now);
    const conflict = firstConflict(
      adjusted,
      adjusted.filter((s, i) => s !== rows[i]),
    );
    if (conflict) throw new Invalid(conflictMessage(conflict));
    for (const [i, s] of adjusted.entries()) if (s !== rows[i]) delete s.autoPlanned;
    rows = adjusted;
    const pattern = { ...d.draftPatterns?.[w], [c.shop]: pair };
    if (samePattern(hoursFor(d, w, c.shop, true), pair)) delete pattern[c.shop];
    d.draftPatterns ??= {};
    if (Object.keys(pattern).length) d.draftPatterns[w] = pattern;
    else delete d.draftPatterns[w];
  } else if (c.type === "copy") {
    check(rows.length === 0, "Скопировать можно только в пустую неделю.");
    const from = within(d.live, add(w, -7)).filter((s) => !d.people.find((p) => p.id === s.who)?.archived);
    check(from.length, "На прошлой неделе нет опубликованных смен.");
    rows = from.map((s) => {
      const copy = { ...s, day: add(s.day, 7), id: uid() };
      delete copy.actual;
      delete copy.absent;
      delete copy.autoPlanned;
      return copy;
    });
    checkAssignments(d, rows, [], now);
    const source = add(w, -7);
    const pattern: NonNullable<Data["patterns"]>[string] = {};
    for (let i = 0; i < shops.length; i++) {
      const before = hoursFor(d, source, i, true),
        after = d.draftPatterns?.[w]?.[i] ?? before;
      if (!samePattern(before, after)) rows = retime(rows, i, before, after, "");
      if (!samePattern(after, hoursFor(d, w, i, true))) pattern[i] = after;
    }
    const conflict = firstConflict(rows, rows);
    if (conflict) throw new Invalid(conflictMessage(conflict));
    if (Object.keys(pattern).length) {
      d.draftPatterns ??= {};
      d.draftPatterns[w] = pattern;
    }
  } else if (c.type === "save" || c.type === "delete") {
    const id = c.type === "save" ? c.item.id : c.id,
      prev = rows.find((s) => s.id === id);
    check(!id || prev, "Смена не найдена.");
    check(!prev || !hasCorrection(prev), "Сначала верните часы по графику.");
    rows = rows.filter((s) => s.id !== id);
    if (c.type === "save") {
      const { who, shop, start, end, note, mark = "" } = c.item;
      check(typeof mark === "string" && stationOptions.includes(mark), "Выберите обозначение.");
      check(
        d.people.some(
          (p) =>
            p.id === who &&
            (!p.archived ||
              (prev?.who === who && c.dates?.length === 1 && c.dates[0] === prev.day && prev.shop === shop)),
        ) &&
          Number.isInteger(shop) &&
          shops[shop],
        "Выберите сотрудника и точку.",
      );
      check(typeof note === "string" && note.length <= 180, "Слишком длинная заметка.");
      const error = hourError({ start, end });
      check(!error, error);
      check(
        Array.isArray(c.dates) && c.dates.length >= 1 && c.dates.length <= (id ? 1 : 7),
        "Выберите дни смены.",
      );
      const additions: Shift[] = [];
      for (const day of c.dates) {
        check(validDay(day) && monday(day) === w, "День вне выбранной недели.");
        const s: Shift = { id: id || uid(), who, shop, start, end, mark, note: note.trim(), day };
        const other = rows.find((b) => overlap(s, b) || (b.actual && overlap(s, { ...b, ...b.actual })));
        if (other) throw new Invalid(conflictMessage(other));
        rows.push(s);
        additions.push(s);
      }
      checkAssignments(d, additions, within(d.live, w), now);
    }
  } else throw new Invalid("Неизвестное действие.");
  d.drafts[w] = rows.sort(byDate);
  if (!changes(d, w).total && !patternChanges(d, w).length) discard(d, w);
}
