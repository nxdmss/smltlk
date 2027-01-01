import {
  add, fullDay, isMorning, minutes, monday, num, shops, validDay,
  type Change, type Data, type Hours, type Person, type Shift,
} from "./schedule";
import { duties } from "./full-shifts";
import { datesInMonth } from "./month-grid";
import { hoursFor, periodSlots } from "./weekly";
import { canStaff } from "./skills";
import { parseRules, planNames, type PlanRule } from "./plan-rules";

type Part = 0 | 1 | 2;
type Slot = Hours & { day: string; shop: number; part: Part; mark: "Э" | "К" };
type Assignment = Slot & { who: string };
type Previous = Map<string, Map<string, Shift>>;
type Draft = Extract<Change, { type: "planDraft" }>;
export type Options = {
  month: string;
  from: string;
  text: string;
  excluded: string[];
  allowFull: boolean;
};
export type Proposal = {
  assignments: Assignment[];
  vacancies: Slot[];
  errors: string[];
  rules: PlanRule[];
  existing: Shift[];
  conflictWithSaved?: boolean;
  change: Draft;
};
type Member = {
  person: Person;
  work: Map<string, Part>;
  requests: Map<string, PlanRule>;
  history: number[];
  minutes: number;
  awayDays: Set<string>;
  evenings: number;
  weekends: number;
  phase: number;
};

// In a dense 3/1 cycle, covering just one day off may put the replacement
// on a fourth consecutive day later. Try exchanging rest days with a peer,
// keeping dates when both already work. These are hints, not assignments.
function* exchangeDays(previous: Previous, team: Map<string, Member>, off: PlanRule) {
  const day = previous.get(off.day)!;
  const duty = day.get(off.who)!;
  const owner = team.get(off.who)!;
  const peers = [...team.values()].filter(m => !m.person.planPreference?.onRequest &&
    !day.has(m.person.id) && m.person.skill === owner.person.skill &&
    !m.work.has(off.day) && m.requests.get(off.day)?.kind !== "off");
  const cost = (m: Member) => locationCost(m.person, duty.shop, false);
  peers.sort((a, b) => cost(a) - cost(b));
  // Bound the extra work per keystroke on mobile.
  for (const { person: { id } } of peers.slice(0, 5)) {
    const swapped = new Map(previous);
    for (const [date, rows] of previous) {
      if (rows.has(off.who) === rows.has(id)) continue;
      const [from, to] = rows.has(id) ? [id, off.who] : [off.who, id];
      const next = new Map(rows);
      next.set(to, rows.get(from)!);
      next.delete(from);
      swapped.set(date, next);
    }
    yield swapped;
  }
}

// Rectangular minimum-cost matching (Hungarian algorithm). Each row is a vacant
// position. Extra columns represent unfilled positions when nobody is eligible.
function match(costs: number[][], miss: number[]) {
  const rows = costs.length, staff = costs[0]?.length ?? 0, cols = staff + rows;
  const u = Array(rows + 1).fill(0), v = Array(cols + 1).fill(0);
  const owner = Array(cols + 1).fill(0), way = Array(cols + 1).fill(0);
  for (let i = 1; i <= rows; i++) {
    owner[0] = i;
    const min = Array(cols + 1).fill(Infinity), seen = Array(cols + 1).fill(false);
    let col = 0;
    do {
      seen[col] = true;
      const row = owner[col];
      let delta = Infinity, next = 0;
      for (let j = 1; j <= cols; j++) {
        if (seen[j]) continue;
        const cost = (j <= staff ? costs[row - 1][j - 1] : miss[row - 1]) - u[row] - v[j];
        if (cost < min[j]) {
          min[j] = cost;
          way[j] = col;
        }
        if (min[j] < delta) {
          delta = min[j];
          next = j;
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (seen[j]) {
          u[owner[j]] += delta;
          v[j] -= delta;
        } else min[j] -= delta;
      }
      col = next;
    } while (owner[col]);
    do {
      const prev = way[col];
      owner[col] = owner[prev];
      col = prev;
    } while (col);
  }
  const picked = Array<number>(rows).fill(-1);
  for (let j = 1; j <= staff; j++) if (owner[j]) picked[owner[j] - 1] = j - 1;
  return picked;
}

function partOf(s: Shift, pair: Hours[]): Part {
  return s.start === pair[0].start && s.end === pair[1].end ? 2 : isMorning(s, pair) ? 0 : 1;
}
const requested = { first: 0, second: 1, full: 2 } as const;

function fits(rule: PlanRule, slot: Slot) {
  return rule.kind !== "off" && requested[rule.kind] === slot.part &&
    (rule.shop === undefined || rule.shop === slot.shop);
}

// A pinned location is an eligibility constraint. A primary location takes
// precedence over the *preferred* rest phase, never over actual rest limits.
// The lighter preference breaks close ties without displacing primary staff.
function locationCost(person: Person, shop: number, preserveCycle: boolean) {
  const pref = person.planPreference;
  if (pref?.shop === undefined || pref.shop === shop) return 0;
  if (pref.priority === "only") return Infinity;
  return pref.priority === "primary" ? (preserveCycle ? 600 : 3500) : 90;
}

// Keep the chosen working days, hours and coverage. Within each simultaneous
// group, rotate necessary trips without disturbing the next day's rest limits.
function balanceLocations(assignments: Assignment[], team: Map<string, Member>, previous: Previous) {
  const periods = new Map<string, Assignment[]>();
  // The trial emits days in order. Count each trip before choosing the next one.
  for (const slot of assignments) {
    const key = [slot.day, slot.part, slot.start, slot.end].join("/");
    const group = periods.get(key) ?? [];
    group.push(slot);
    periods.set(key, group);
  }
  for (const group of periods.values()) {
    const workers = group.map(s => team.get(s.who)!);
    if (!group.some((s, i) => locationCost(workers[i].person, s.shop, false))) continue;
    // The original matching is feasible, so no empty slots are needed. Weight
    // priorities above a month of trips, then keep the original pick on ties.
    const weight = group.length + 1;
    const picks = match(group.map(s => workers.map(m => {
      const rule = m.requests.get(s.day);
      if ((rule && !fits(rule, s)) || !canStaff(m.person, s.mark)) return Infinity;
      const location = locationCost(m.person, s.shop, false);
      const away = location ? m.awayDays.size : 0;
      const old = previous.get(s.day)?.get(m.person.id);
      const moved = old && (s.shop !== old.shop || s.mark !== old.mark) ? 32 : 0;
      return (location * weight + moved + away) * weight + Number(s.who !== m.person.id);
    })), group.map(() => Infinity));
    picks.forEach((j, i) => {
      const m = workers[j], s = group[i];
      s.who = m.person.id;
      const home = m.person.planPreference?.shop;
      if (home !== undefined && home !== s.shop) m.awayDays.add(s.day);
    });
  }
}

// Seed four rest-day groups, distributing the two qualifications separately.
// A specific day off is a hard exclusion even if it breaks the repeating cycle.
function setPhases(team: Member[], dates: string[], offset: number) {
  const total = [0, 0, 0, 0], espresso = [0, 0, 0, 0];
  const byShop = shops.map(() => [0, 0, 0, 0]);
  const home = ({ person: { planPreference: pref } }: Member) =>
    pref?.priority === "only" || pref?.priority === "primary" ? pref.shop : undefined;
  const order = team.slice(offset).concat(team.slice(0, offset)).filter(m => !m.person.planPreference?.onRequest);
  order.sort((a, b) => b.requests.size - a.requests.size ||
    Number(home(b) !== undefined) - Number(home(a) !== undefined) ||
    Number(b.person.skill === "barista") - Number(a.person.skill === "barista"));
  for (const m of order) {
    const skilled = m.person.skill === "barista";
    const shop = home(m);
    let best = Infinity;
    for (let k = 0; k < 4; k++) {
      let cost = 8 * total[k] + (skilled ? 5 * espresso[k] : 0);
      if (shop !== undefined) cost += 7 * byShop[shop][k];
      for (let i = k; i < dates.length; i += 4) {
        const rule = m.requests.get(dates[i]);
        if (rule) cost += rule.kind === "off" ? -30 : 30;
        if (m.work.has(dates[i])) cost += 20;
      }
      if (cost < best) {
        best = cost;
        m.phase = k;
      }
    }
    total[m.phase]++;
    if (skilled) espresso[m.phase]++;
    if (shop !== undefined) byShop[shop][m.phase]++;
  }
}

function trial(base: Member[], dates: string[], open: Slot[][], data: Data, allowFull: boolean,
  offset: number, preserveCycle: boolean, previous?: Previous) {
  const team = base.map(m => ({ ...m, work: new Map(m.work) }));
  setPhases(team, dates, offset);
  const assignments: Assignment[] = [], vacancies: Slot[] = [];
  let penalty = 0;
  for (const [index, day] of dates.entries()) {
    const saved = previous?.get(day);
    const before = [1, 2, 3].map(n => add(day, -n)), after = [1, 2, 3].map(n => add(day, n));
    const weekend = new Date(day).getUTCDay() % 6 === 0;
    const candidates = team.flatMap(member => {
      const { work, requests } = member;
      const rule = requests.get(day);
      if (work.has(day) || rule?.kind === "off" || (member.person.planPreference?.onRequest && !rule)) return [];
      function occupied(d: string) {
        const future = requests.get(d);
        return work.has(d) || (future && future.kind !== "off");
      }
      const run = (days: string[]) => days.findIndex(d => !occupied(d));
      const prev = run(before), next = run(after);
      if (prev === -1 || next === -1 || prev + next >= 3) return [];
      const yesterday = work.get(before[0]);
      const tomorrow = work.get(after[0]);
      const nextRule = requests.get(after[0])?.kind;
      const first = yesterday === undefined || yesterday === 0;
      const second = (tomorrow === undefined || tomorrow === 1) && nextRule !== "first" && nextRule !== "full";
      return [{ member, rule, first, second }];
    });
    let slots = open[index].slice();
    const pairs = shops.map((_, shop) => hoursFor(data, monday(day), shop));
    function paired(s: Slot) {
      const pair = pairs[s.shop];
      return pair[0].end === pair[1].start &&
        slots.find(x => x.shop === s.shop && x.mark === s.mark && x.part !== s.part);
    }
    const fullSlot = (s: Slot): Slot => ({
      ...s, part: 2, start: pairs[s.shop][0].start, end: pairs[s.shop][1].end,
    });
    const assigned = new Map<Member, Slot>();
    function cost(c: typeof candidates[number], s: Slot) {
      const { member: m, rule } = c;
      if ((s.part !== 1 && !c.first) || (s.part !== 0 && !c.second) ||
        !canStaff(m.person, s.mark) || (rule && !fits(rule, s))) return Infinity;
      // The profile takes precedence over past assignments. Keep history as a
      // tie-breaker, e.g. when a regular's primary location is already full.
      const familiar = m.history[s.shop] / Math.max(1, ...m.history);
      // In the repair pass, try to keep the previous occupants. This is
      // always weaker than an explicit request, a vacancy or a hard limit.
      const old = saved?.get(m.person.id);
      const retain = old && old.shop === s.shop && old.mark === s.mark &&
        (old.start === s.start || old.end === s.end);
      return locationCost(m.person, s.shop, preserveCycle)
        - (retain ? 12000 : old ? 2600 : 0)
        + (rule ? -1000000 : 0) + (index % 4 === m.phase ? 2000 : 0)
        + Math.round(m.minutes / 10) + (s.part === 1 ? m.evenings * 5 : 0)
        + (weekend ? m.weekends * 16 : 0) + Math.round((1 - familiar) * 32)
        + (s.mark === "К" && m.person.skill === "barista" ? 14 : 0);
    }
    // Reserve explicitly requested full days before matching individual halves.
    const fullRequests = candidates.filter(c => c.rule?.kind === "full");
    if (fullRequests.length) {
      const full = slots.filter(s => s.part === 0 && paired(s)).map(fullSlot);
      // An unrestricted full day should not take the only shop available
      // to someone who explicitly requested a first or second shift there.
      const reserved = candidates.filter(c => c.rule && c.rule.kind !== "full");
      const picks = match(full.map(s => fullRequests.map(c => {
        const demand = reserved.filter(r => {
          const pref = r.member.person.planPreference;
          const shop = r.rule!.shop ?? (pref?.priority === "only" ? pref.shop : undefined);
          return shop === s.shop && canStaff(r.member.person, s.mark);
        });
        return cost(c, s) + demand.length * 10000;
      })), full.map(() => 100000));
      picks.forEach((j, i) => {
        if (j < 0) return;
        const slot = full[i];
        assigned.set(fullRequests[j].member, slot);
        slots = slots.filter(s => s.shop !== slot.shop || s.mark !== slot.mark);
      });
    }
    const picks = match(slots.map(s => candidates.map(c => cost(c, s))),
      slots.map(s => {
        // With few people, cover one half of each pair before using a second
        // person on it. An uncovered pair cannot later become a full day.
        const firstHalf = allowFull && s.part === 0 && paired(s);
        return (s.mark === "Э" ? 110000 : 100000) + (firstHalf ? 30000 : 0);
      }));
    picks.forEach((j, i) => {
      if (j >= 0) assigned.set(candidates[j].member, slots[i]);
    });
    picks.forEach((j, i) => {
      if (j >= 0) return;
      const slot = slots[i];
      // Only extend a newly assigned half on this same shop and position.
      const other = allowFull && paired(slot);
      const peer = other && picks[slots.indexOf(other)];
      if (typeof peer === "number" && peer >= 0 && Number.isFinite(cost(candidates[peer], fullSlot(slot)))) {
        assigned.set(candidates[peer].member, fullSlot(slot));
      } else vacancies.push(slot);
    });
    for (const [m, slot] of assigned) {
      m.minutes += minutes(slot);
      m.work.set(day, slot.part);
      if (slot.part !== 0) m.evenings++;
      if (weekend) m.weekends++;
      assignments.push({ ...slot, who: m.person.id });
      if (index % 4 === m.phase) penalty += 10;
      if (slot.part === 2) penalty += 1000;
      const pref = m.person.planPreference;
      if (pref?.shop !== undefined && pref.shop !== slot.shop) penalty += pref.priority === "primary" ? 120 : 20;
      if (m.history[slot.shop] < Math.max(...m.history)) penalty++;
    }
  }
  const loads = team.filter(m => !m.person.planPreference?.onRequest).map(m => m.minutes);
  if (loads.length) penalty += Math.round((Math.max(...loads) - Math.min(...loads)) / 10);
  return { assignments, vacancies, score: vacancies.length * 100000 + penalty };
}

export function propose(data: Data, now: string, options: Options, removed: Shift[] = []): Proposal {
  const { month, from, text, excluded, allowFull } = options;
  const change: Draft = { type: "planDraft", month, people: [], slots: [] };
  const existing: Shift[] = [];
  const { rules, errors } = parseRules(text, data.people, month);
  const empty: Proposal = { change, assignments: [], vacancies: [], existing, errors, rules };
  if (!validDay(from) || from.slice(0, 7) !== month.slice(0, 7) || from < now.slice(0, 10)) {
    errors.push("Выберите дату в этом месяце не раньше сегодняшнего дня.");
    return empty;
  }
  const dates = datesInMonth(month).filter(d => d >= from);
  const team = new Map<string, Member>();
  for (const p of data.people) {
    if (!p.archived && p.badge !== "management" && p.skill && !excluded.includes(p.id)) {
      team.set(p.id, { person: p, history: shops.map(() => 0), minutes: 0, evenings: 0, weekends: 0,
        phase: 0, work: new Map(), requests: new Map(), awayDays: new Set() });
    }
  }
  const first = add(month, -31), end = add(dates[dates.length - 1], 3);
  const byDay = new Map<string, Shift[]>();
  // Index once. A draft week replaces its published copy, including deletions.
  for (const row of data.live) {
    if (row.day >= first && row.day <= end && !data.drafts[monday(row.day)]) existing.push(row);
  }
  for (const week of Object.keys(data.drafts)) {
    if (week <= end && add(week, 6) >= first) existing.push(...data.drafts[week]);
  }
  for (const s of existing) {
    const rows = byDay.get(s.day) ?? [];
    rows.push(s);
    byDay.set(s.day, rows);
    const m = team.get(s.who);
    if (!m) continue;
    const part = partOf(s, hoursFor(data, monday(s.day), s.shop));
    const prev = m.work.get(s.day);
    m.work.set(s.day, prev === undefined || prev === part ? part : 2);
    if (s.day < from && !s.absent) m.history[s.shop]++;
    if (s.day.startsWith(month.slice(0, 7)) && !s.absent) {
      m.minutes += minutes(s.actual ?? s);
      const home = m.person.planPreference?.shop;
      if (home !== undefined && home !== s.shop) m.awayDays.add(s.day);
      if (part !== 0) m.evenings++;
      if (new Date(s.day).getUTCDay() % 6 === 0 && prev === undefined) m.weekends++;
    }
  }
  const names = planNames(data.people);
  const required: PlanRule[] = [];
  for (const rule of rules) {
    const m = team.get(rule.who);
    const label = names.get(rule.who) + " · " + fullDay(rule.day);
    if (rule.day < from) errors.push(label + " вне расчёта. Измените начальную дату.");
    else if (!m && data.people.some(p => p.id === rule.who && p.badge === "management")) {
      errors.push(label + ". Сотрудники УК не участвуют в расчёте. Назначьте смену вручную.");
    } else if (!m) errors.push(label + ". Проверьте состав и статус сотрудника.");
    else if (m.work.has(rule.day)) {
      const saved = duties(byDay.get(rule.day) ?? [], data).filter(s => s.who === rule.who);
      const same = saved.length === 1 && (rule.shop === undefined || rule.shop === saved[0].shop) &&
        (rule.kind !== "full" || saved[0].full);
      if (rule.kind === "off" || requested[rule.kind] !== m.work.get(rule.day) || !same) {
        empty.conflictWithSaved = true;
        errors.push(label + ". Уже есть другая смена. Измените её вручную или исправьте правило.");
      }
    } else if (rule.shop !== undefined && m.person.planPreference?.priority === "only" &&
      rule.shop !== m.person.planPreference.shop) {
      errors.push(label + ". В профиле разрешена только " + shops[m.person.planPreference.shop!].name + ". Исправьте пожелание или точку в профиле.");
    } else {
      m.requests.set(rule.day, rule);
      if (rule.kind !== "off") required.push(rule);
    }
  }
  if (!team.size) errors.push("Выберите сотрудников с допуском в разделе «Состав».");
  if (errors.length) return empty;
  const open = dates.map(day => {
    const vacant: Slot[] = [];
    const rows = byDay.get(day) ?? [];
    const week = monday(day);
    for (let shop = 0; shop < shops.length; shop++) {
      const pair = hoursFor(data, week, shop);
      for (const part of [0, 1] as const) {
        if (day + "T" + pair[part].start <= now) continue;
        for (const slot of periodSlots(rows, shop, day, part, pair).empty) {
          vacant.push({ day, shop, part, mark: slot.mark as "Э" | "К", ...pair[part] });
        }
      }
    }
    return vacant;
  });
  const members = [...team.values()];
  const previous: Previous = new Map();
  for (const row of removed) {
    const day = previous.get(row.day) ?? new Map<string, Shift>();
    day.set(row.who, row);
    previous.set(row.day, day);
  }
  function run(offset: number, preserveCycle = false, hint?: Previous) {
    const result = trial(members, dates, open, data, allowFull, offset, preserveCycle, hint);
    const missing = required.filter(r => !result.assignments.some(a => a.who === r.who && a.day === r.day && fits(r, a)));
    const unchanged = previous.size ? result.assignments.filter(a => {
      const old = previous.get(a.day)?.get(a.who);
      return old && old.start === a.start && old.end === a.end && old.shop === a.shop && old.mark === a.mark;
    }).length : 0;
    return { ...result, missing, unchanged, score: result.score + missing.length * 100000000 - unchanged * 100 };
  }
  let best = run(0);
  for (let i = 1; i < Math.min(4, members.length); i++) {
    const next = run(Math.floor(i * members.length / 4));
    if (next.score < best.score) best = next;
  }
  // Several employees can share a primary shop. Moving their days off together
  // may leave a later day short, so compare a second pass that favours 3/1.
  if ((best.vacancies.length || best.missing.length) &&
      members.some(m => m.person.planPreference?.priority === "primary")) {
    for (let i = 0; i < Math.min(4, members.length); i++) {
      const next = run(Math.floor(i * members.length / 4), true);
      if (next.score < best.score) best = next;
    }
  }
  if (previous.size) {
    for (let i = 0; i < Math.min(4, members.length); i++) {
      const next = run(Math.floor(i * members.length / 4), false, previous);
      if (next.score < best.score) best = next;
    }
    const off = rules.find(r => r.kind === "off" && previous.get(r.day)?.has(r.who));
    if (off && (removed.length - best.unchanged > dates.length / 2 || best.assignments.some(a => a.part === 2))) {
      for (const swapped of exchangeDays(previous, team, off)) {
        const next = run(0, false, swapped);
        if (next.score < best.score) best = next;
      }
    }
  }
  const { assignments, vacancies, missing } = best;
  for (const rule of missing) {
    errors.push(names.get(rule.who) + " · " + fullDay(rule.day) + ". Не удалось выполнить правило. Проверьте отдых, допуск и свободные места.");
  }
  if (errors.length) return empty;
  balanceLocations(assignments, team, previous);
  change.people = [...new Set(assignments.map(s => s.who))];
  if (change.people.some(id => team.get(id)?.person.planPreference?.onRequest)) change.requestText = text;
  change.slots = assignments.map(s => [num(s.day), s.shop, s.part, s.mark, change.people.indexOf(s.who)]);
  return { change, assignments, vacancies, existing, errors, rules };
}
