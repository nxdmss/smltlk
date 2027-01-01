import { type Duty, duties, partsOf, publicDuty, roleChange, roleLabel } from "./full-shifts";
import { check, notify } from "./events";
import {
  type Change,
  type Data,
  type Exchange,
  type Transfer,
  type PendingSwap,
  type Shift,
  type SwapChoice,
  fullDay,
  hoursLabel,
  locationName,
  monday,
  reassigned,
  started,
} from "./schedule";
import { canStaff, caption, staffLabels } from "./skills";
import { collision } from "./weekly";

type Pair = [Duty, Duty | null];
const summary = (s: Duty) =>
  [fullDay(s.day), locationName(s.shop), hoursLabel(s), roleLabel({ mark: s.mark, switchAt: roleChange(s) })]
    .filter(Boolean)
    .join(" · ");

function signature(s: Duty) {
  return JSON.stringify(partsOf(s).map((p) => [p.id, p.who, p.day, p.shop, p.start, p.end, p.mark || ""]));
}
function index(data: Data, now: string) {
  const staff = new Map(data.people.filter((p) => !p.archived).map((p) => [p.id, p]));
  const labels = staffLabels(data.people);
  const counts = new Map<string, number>();
  for (const { name } of labels.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  const people = new Map<string, string>();
  for (const id of staff.keys()) {
    const label = labels.get(id)!;
    people.set(id, counts.get(label.name) === 1 ? label.name : caption(label));
  }
  function qualified(id: string, duty: Duty) {
    return partsOf(duty).every((part) => canStaff(staff.get(id), part.mark));
  }
  const weeks = new Set(data.published);
  const rows = data.live.filter((s) => weeks.has(monday(s.day)) && s.day >= now.slice(0, 10));
  const shifts = new Map(
    duties(rows, { patterns: data.patterns })
      .filter((s) => people.has(s.who) && !started(s, now) && !partsOf(s).some((p) => p.absent || !!p.actual))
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
    return (
      a.who !== b.who && !identical &&
      qualified(a.who, b) && qualified(b.who, a) &&
      fits(a, b) && fits(b, a)
    );
  }
  // A transfer is to a colleague with the entire date off at every shop.
  // Check drafts separately so an uncommitted edit cannot cancel a request.
  function dayOff(a: Duty, recipient: string, includeDraft = false) {
    return (
      recipient !== a.who &&
      qualified(recipient, a) &&
      !assignments.has(a.day + recipient) &&
      (!includeDraft || !data.drafts[monday(a.day)]?.some((r) => r.day === a.day && r.who === recipient))
    );
  }
  function current(s: PendingSwap): Pair | null {
    const a = shifts.get(s.give);
    if (!a || a.who !== s.from) return null;
    if (s.take === null) return signature(a) === s.signature && dayOff(a, s.to) ? [a, null] : null;
    const b = shifts.get(s.take);
    if (!b || b.who !== s.to || signature(a) + signature(b) !== s.signature || !allowed(a, b)) return null;
    return [a, b];
  }
  const draftShifts = new Map<string, Map<string, Duty>>();
  function unchanged(a: Duty, b?: Duty) {
    const w = monday(a.day),
      draft = data.drafts[w];
    if (!draft) return true;
    if (!draftShifts.has(w)) draftShifts.set(w, new Map(duties(draft, data).map((d) => [d.id, d])));
    const copy = draftShifts.get(w)!.get(a.id);
    return (
      copy &&
      signature(copy) === signature(a) &&
      !partsOf(copy).some((p, i) => p.absent || p.actual || p.note !== partsOf(a)[i].note) &&
      (!b || fits(a, b, draft))
    );
  }
  function choice(s: Duty, profile: string): SwapChoice {
    const label = labels.get(s.who)!;
    return { ...publicDuty(s, label.name, s.who === profile, label.status), id: s.id };
  }
  return { people, labels, shifts, allowed, current, unchanged, choice, dayOff };
}

function source(data: Data, profile: string, give: string, now: string, accounts: ReadonlySet<string>) {
  const book = index(data, now);
  const a = book.shifts.get(give);
  check(a && a.who === profile && accounts.has(profile), "Выберите свою будущую смену.");
  const reserved = new Set(
    (data.swaps ?? []).filter((s) => book.current(s)).flatMap((s) => [s.give, s.take]),
  );
  check(!reserved.has(give), "По этой смене уже есть предложение.");
  return { a, book, reserved };
}

function eligible(data: Data, profile: string, give: string, now: string, accounts: ReadonlySet<string>) {
  const { a, book, reserved } = source(data, profile, give, now, accounts);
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
  check(b, "Обмен недоступен. Проверьте занятость и допуски обоих сотрудников.");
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

function recipients(data: Data, profile: string, give: string, now: string, accounts: ReadonlySet<string>) {
  const { a, book } = source(data, profile, give, now, accounts);
  check(book.unchanged(a), "Смену сейчас меняет администратор. Повторите после публикации.");
  const list = [...book.people].filter(([id]) => accounts.has(id) && book.dayOff(a, id, true));
  return { a, list, labels: book.labels };
}

export function transferOptions(
  data: Data,
  profile: string,
  give: string,
  now: string,
  accounts: ReadonlySet<string>,
) {
  const { list } = recipients(data, profile, give, now, accounts);
  return list.map(([, name]) => name).sort((a, b) => a.localeCompare(b, "ru"));
}

// Only the public label goes to the phone. Labels are assigned over the
// complete roster before filtering. The endpoint requires the same version.
export function transferCandidates(...args: Parameters<typeof recipients>) {
  const { list, labels } = recipients(...args);
  return list.map(([id]) => labels.get(id)!).sort((a, b) => caption(a).localeCompare(caption(b), "ru"));
}

export function proposeTransfer(
  data: Data,
  profile: string,
  give: string,
  recipient: string,
  now: string,
  accounts: ReadonlySet<string>,
) {
  const { a, list, labels } = recipients(data, profile, give, now, accounts);
  // Older clients send a bare name. Never use it to pick between namesakes,
  // even when one of the two happens to be free or qualified.
  const matches = list.filter(([id, name]) => caption(labels.get(id)!) === recipient || name === recipient);
  check(matches.length === 1, "Нужен коллега с выходным и допуском к этой позиции.");
  data.swaps ??= [];
  data.swaps.unshift({
    id: crypto.randomUUID(),
    give: a.id,
    take: null,
    from: a.who,
    to: matches[0][0],
    signature: signature(a),
    seen: false,
  });
}

// Keep one-way requests separate so already-open clients never render them as
// a swap. Both projections expose only published duty details to participants.
export function currentExchanges(data: Data, profile: string, now: string) {
  const exchanges: Exchange[] = [],
    transfers: Transfer[] = [];
  const mine = data.swaps?.filter((s) => s.from === profile || s.to === profile);
  if (mine?.length) {
    const book = index(data, now);
    for (const s of mine) {
      const pair = book.current(s);
      if (!pair) continue;
      const [a, b] = pair;
      const incoming = s.to === profile;
      const base = { id: s.id, incoming, seen: !incoming || s.seen };
      if (b)
        exchanges.push({
          ...base,
          mine: book.choice(incoming ? b : a, profile),
          other: book.choice(incoming ? a : b, profile),
        });
      else
        transfers.push({
          ...base,
          slot: book.choice(a, profile),
          colleague: book.people.get(incoming ? s.from : s.to)!,
        });
    }
  }
  return { exchanges, transfers };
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
        s.take === null ? "Передача смены отменена" : "Обмен отменён",
        (book.people.get(other) ?? "Коллега") + " · Изменился график, допуск или смена уже началась.",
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
  check(pair, "Проверьте время, график и допуски к сменам.");
  const [a, b] = pair;
  if (c.action === "accept") {
    check(
      b
        ? book.unchanged(a, b) && book.unchanged(b, a)
        : book.unchanged(a) && book.dayOff(a, request.to, true),
      "График сейчас меняет администратор. Повторите после публикации.",
    );
    // Keep an unrelated draft in sync. Publishing it must not undo consent.
    const owners = new Map<string, string>();
    for (const part of partsOf(a)) owners.set(part.id, request.to);
    if (b) for (const part of partsOf(b)) owners.set(part.id, a.who);
    const reassign = (s: Shift) => {
      const who = owners.get(s.id);
      return who ? reassigned(s, who) : s;
    };
    data.live = data.live.map(reassign);
    const weeks = new Set([monday(a.day)]);
    if (b) weeks.add(monday(b.day));
    for (const w of weeks) if (data.drafts[w]) data.drafts[w] = data.drafts[w].map(reassign);
    const from = book.people.get(request.from)!,
      to = book.people.get(request.to)!;
    if (b) {
      notify(
        data,
        "manager",
        "Сотрудники обменялись сменами",
        from + " · " + summary(b) + "\n" + to + " · " + summary(a),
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
      const off = !data.live.some((s) => s.who === a.who && s.day === a.day);
      notify(data, "manager", "Смена передана", from + " → " + to + "\n" + summary(a), now);
      notify(
        data,
        request.from,
        "Смена передана · " + to,
        off ? fullDay(a.day) + " у вас выходной." : summary(a),
        now,
      );
      notify(data, request.to, "Смена принята · " + from, summary(a), now);
    }
  } else {
    const cancel = c.action === "cancel";
    notify(
      data,
      cancel ? request.to : request.from,
      cancel ? "Предложение отозвано" : b ? "Обмен отклонён" : "Передача смены отклонена",
      book.people.get(profile) + " · " + summary(a) + (b ? " ↔ " + summary(b) : ""),
      now,
    );
  }
  data.swaps = data.swaps!.filter((s) => s.id !== request.id);
}
