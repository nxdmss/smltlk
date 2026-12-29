import { type Duty, duties, partsOf, publicDuty, roleChange, roleLabel } from "./full-shifts";
import { check, notify } from "./events";
import {
  type Change,
  type Data,
  type Exchange,
  type PendingSwap,
  type Shift,
  type SwapChoice,
  fullDay,
  hoursLabel,
  locationName,
  monday,
  started,
  displayName,
} from "./schedule";
import { collision } from "./weekly";

type Pair = [Duty, Duty];
const summary = (s: Duty) =>
  [fullDay(s.day), locationName(s.shop), hoursLabel(s), roleLabel({ mark: s.mark, switchAt: roleChange(s) })]
    .filter(Boolean)
    .join(" · ");

function signature(s: Duty) {
  return JSON.stringify(partsOf(s).map((p) => [p.id, p.who, p.day, p.shop, p.start, p.end, p.mark || ""]));
}
function index(data: Data, now: string) {
  const people = new Map(data.people.filter((p) => !p.archived).map((p) => [p.id, displayName(p.name)]));
  const weeks = new Set(data.published);
  const rows = data.live.filter((s) => weeks.has(monday(s.day)) && s.day >= now.slice(0, 10));
  const shifts = new Map(
    duties(rows, { patterns: data.patterns })
      .filter((s) => people.has(s.who) && !started(s, now) && !partsOf(s).some((p) => !!p.actual))
      .map((s) => [s.id, s]),
  );
  const assignments = new Map<string, Shift[]>();
  for (const s of rows) {
    const key = s.day + s.who;
    const list = assignments.get(key) ?? [];
    list.push(s);
    assignments.set(key, list);
  }
  function fits(a: Duty, b: Duty, draft?: Shift[]) {
    const others = draft ?? assignments.get(a.day + b.who) ?? [];
    const receiving = { ...a, who: b.who };
    return !others.some((r) => !partsOf(b).some((p) => p.id === r.id) && collision(receiving, r));
  }
  function allowed(a: Duty, b: Duty) {
    const identical =
      a.day === b.day &&
      a.start === b.start &&
      a.end === b.end &&
      a.shop === b.shop &&
      a.mark === b.mark &&
      JSON.stringify(roleChange(a)) === JSON.stringify(roleChange(b));
    return a.who !== b.who && !identical && fits(a, b) && fits(b, a);
  }
  function current(s: PendingSwap): Pair | null {
    const a = shifts.get(s.give),
      b = shifts.get(s.take);
    if (
      !a ||
      !b ||
      a.who !== s.from ||
      b.who !== s.to ||
      signature(a) + signature(b) !== s.signature ||
      !allowed(a, b)
    )
      return null;
    return [a, b];
  }
  const draftShifts = new Map<string, Map<string, Duty>>();
  function unchanged(a: Duty, b: Duty) {
    const w = monday(a.day),
      draft = data.drafts[w];
    if (!draft) return true;
    if (!draftShifts.has(w)) draftShifts.set(w, new Map(duties(draft, data).map((d) => [d.id, d])));
    const copy = draftShifts.get(w)!.get(a.id);
    return (
      copy &&
      signature(copy) === signature(a) &&
      !partsOf(copy).some((p, i) => p.actual || p.note !== partsOf(a)[i].note) &&
      fits(a, b, draft)
    );
  }
  function choice(s: Duty, profile: string): SwapChoice {
    return { ...publicDuty(s, people.get(s.who)!, s.who === profile), id: s.id };
  }
  return { people, shifts, allowed, current, unchanged, choice };
}

function eligible(data: Data, profile: string, give: string, now: string, accounts: ReadonlySet<string>) {
  const book = index(data, now);
  const a = book.shifts.get(give);
  check(a && a.who === profile && accounts.has(profile), "Выберите свою будущую смену.");
  const reserved = new Set(
    (data.swaps ?? []).filter((s) => book.current(s)).flatMap((s) => [s.give, s.take]),
  );
  check(!reserved.has(give), "По этой смене уже есть предложение.");
  const choices = [...book.shifts.values()].filter(
    (b) =>
      accounts.has(b.who) &&
      !reserved.has(b.id) &&
      book.allowed(a, b) &&
      book.unchanged(a, b) &&
      book.unchanged(b, a),
  );
  return { a, choices, book };
}

export function swapOptions(
  data: Data,
  profile: string,
  give: string,
  now: string,
  accounts: ReadonlySet<string>,
) {
  const { choices, book } = eligible(data, profile, give, now, accounts);
  return choices.map((s) => book.choice(s, profile));
}

export function proposeSwap(
  data: Data,
  profile: string,
  give: string,
  take: string,
  now: string,
  accounts: ReadonlySet<string>,
) {
  const { a, choices } = eligible(data, profile, give, now, accounts);
  const b = choices.find((s) => s.id === take);
  check(b, "Обмен недоступен. Проверьте занятость и выберите другую смену.");
  data.swaps ??= [];
  data.swaps.unshift({
    id: crypto.randomUUID(),
    give: a.id,
    take: b.id,
    from: a.who,
    to: b.who,
    signature: signature(a) + signature(b),
    seen: false,
  });
}

// The only requests visible to a staff member are their own. Never send
// another person's notes, actual hours, rate, credentials or profile.
export function currentExchanges(data: Data, profile: string, now: string): Exchange[] {
  const mine = data.swaps?.filter((s) => s.from === profile || s.to === profile);
  if (!mine?.length) return [];
  const book = index(data, now);
  return mine.flatMap((s) => {
    const pair = book.current(s);
    if (!pair) return [];
    const incoming = s.to === profile;
    return [
      {
        id: s.id,
        incoming,
        seen: !incoming || s.seen,
        mine: book.choice(pair[incoming ? 1 : 0], profile),
        other: book.choice(pair[incoming ? 0 : 1], profile),
      },
    ];
  });
}

export function removeInvalidSwaps(data: Data, now: string) {
  if (!data.swaps?.length) return;
  const book = index(data, now);
  data.swaps = data.swaps.filter((s) => {
    if (book.current(s)) return true;
    for (const [id, other] of [
      [s.from, s.to],
      [s.to, s.from],
    ]) {
      notify(
        data,
        id,
        "Обмен отменён",
        (book.people.get(other) ?? "Коллега") + " · Смена изменилась или уже началась.",
        now,
      );
    }
    return false;
  });
}

export function answerSwap(data: Data, profile: string, c: Extract<Change, { type: "answer" }>, now: string) {
  const request = data.swaps?.find((s) => s.id === c.id);
  check(
    request &&
      (c.action === "cancel"
        ? request.from === profile
        : (c.action === "accept" || c.action === "decline") && request.to === profile),
    "Предложение недоступно.",
  );
  const book = index(data, now);
  const pair = book.current(request);
  check(pair, "Смены изменились или уже начались.");
  const [a, b] = pair;
  if (c.action === "accept") {
    check(
      book.unchanged(a, b) && book.unchanged(b, a),
      "Эти смены сейчас меняет администратор. Повторите после публикации.",
    );
    // Apply just the two agreed assignments. Preserve unrelated edits in
    // either weekly draft so a later publish cannot silently undo a swap.
    const owners = new Map<string, string>();
    for (const part of partsOf(a)) owners.set(part.id, b.who);
    for (const part of partsOf(b)) owners.set(part.id, a.who);
    const reassign = (s: Shift) => {
      const who = owners.get(s.id);
      return who ? { ...s, who, note: "" } : s;
    };
    data.live = data.live.map(reassign);
    for (const w of new Set([monday(a.day), monday(b.day)])) {
      if (data.drafts[w]) data.drafts[w] = data.drafts[w].map(reassign);
    }
    notify(
      data,
      "manager",
      "Сотрудники обменялись сменами",
      book.people.get(a.who) + " · " + summary(b) + "\n" + book.people.get(b.who) + " · " + summary(a),
      now,
    );
    for (const [before, after] of [
      [a, b],
      [b, a],
    ]) {
      notify(
        data,
        before.who,
        "Обмен состоялся · " + book.people.get(after.who),
        "Ваша новая смена · " + summary(after),
        now,
      );
    }
  } else {
    const cancel = c.action === "cancel";
    notify(
      data,
      cancel ? b.who : a.who,
      cancel ? "Предложение отозвано" : "Обмен отклонён",
      book.people.get(profile) + " · " + summary(a) + " ↔ " + summary(b),
      now,
    );
  }
  data.swaps = data.swaps!.filter((s) => s.id !== request.id);
}
