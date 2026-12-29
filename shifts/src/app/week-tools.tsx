"use client";
import { useState } from "react";
import { Check, ChevronRight, Plus, Search, Sun, Moon, Pencil } from "lucide-react";
import {
  normalizeSearch,
  type Hours,
  type Shift,
  type View,
  type Person,
  locationName,
  shops,
  hoursLabel,
  monday,
  planned,
  range,
  monthTitle,
  stepMonth,
  startOfMonth,
  duration,
  sum,
  countShifts,
  shortDay,
  endStamp,
} from "@/lib/schedule";
import {
  replacements,
  namesForSlot,
  patternError,
  samePattern,
  retime,
  hoursFor,
  firstConflict,
} from "@/lib/weekly";
import {
  duties,
  partsOf,
  confirmedMinutes,
  fullyConfirmed,
  roleChange,
  roleLabel,
  type Duty,
} from "@/lib/full-shifts";
import { money, payFor } from "@/lib/pay";
import { MonthBar, monthWeeks } from "./board";
import { Arrows, Message, Portrait } from "./ui";
import { type Save, Select, TimeFields } from "./shift-forms";

type Common = { view: View; busy: boolean; error: string; save: Save; week: string };
export function Assignee({ s, week, view, busy, save, error }: Common & { s: Shift }) {
  if (s.id && endStamp(s) > view.now) {
    const slots = partsOf(s);
    const free = replacements(view, slots, week);
    const name = view.people.find((p) => p.id === s.who)?.name;
    return (
      <div className="cover">
        <Message error={error} />
        <div className="cover-caption">
          <b>
            {slots.length === 1 && "Замена · "}
            {name}
          </b>
          <span>
            {shortDay(s.day)}, {s.start}–{s.end}
          </span>
        </div>
        {free.length === 0 && <p className="muted">На это время все заняты.</p>}
        {[true, false].map((clear) => {
          const list = free.filter((option) => option.clear === clear);
          return list.length ? (
            <section key={String(clear)}>
              <small>{clear ? "Свободны весь день" : "Свободны на это время"}</small>
              <div className="name-grid">
                {list.map(({ p, total }) => (
                  <button
                    type="button"
                    key={p.id}
                    disabled={busy}
                    title={p.name + " · на неделе " + duration(total)}
                    onClick={() =>
                      void save(
                        { type: "replace", ids: slots.map((part) => part.id), week, who: p.id },
                        "Замена в черновике",
                      )
                    }
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </section>
          ) : null;
        })}
      </div>
    );
  }
  // The chosen cell already defines the day, location, hours and position.
  const options = namesForSlot(view.people, planned(view, week), s);
  return (
    <>
      <Message error={error} />
      <div className="name-grid">
        {options.map(({ p, conflict }) => {
          const selected = s.who === p.id;
          return (
            <button
              type="button"
              key={p.id}
              aria-pressed={selected}
              disabled={busy || selected || !!conflict}
              title={conflict ? "Уже на смене" : undefined}
              onClick={() =>
                void save(
                  {
                    type: "save",
                    item: { ...s, who: p.id, note: s.id ? "" : s.note },
                    dates: [s.day],
                    week,
                  },
                  "",
                )
              }
            >
              {p.name}
            </button>
          );
        })}
        {!options.length && <p className="muted">Нет сотрудников</p>}
      </div>
    </>
  );
}

export function WeekTime({
  view,
  week,
  shop,
  error,
  save,
  busy,
  onShop,
}: Common & { shop: number; onShop?: (i: number) => void }) {
  const before = hoursFor(view, week, shop);
  const [pair, update] = useState<Hours[]>(before);
  const rows = planned(view, week);
  const after = retime(rows, shop, before, pair, view.now);
  const adjusted = after.filter((s, i) => s !== rows[i]);
  const collision = firstConflict(after, adjusted),
    unchanged = samePattern(before, pair);
  const problem =
    patternError(pair) ||
    (collision
      ? view.people.find((p) => p.id === collision.who)?.name +
        ", " +
        shortDay(collision.day) +
        ". Пересечение со сменой " +
        hoursLabel(collision) +
        " на " +
        locationName(collision.shop) +
        "."
      : "");
  return (
    <form
      className="edit-form timing"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && !unchanged)
          void save({ type: "pattern", shop, week, hours: pair }, "Часы сохранены в черновике");
      }}
    >
      {onShop ? (
        <div className="spread timing-shop">
          <Select label="Точка" value={String(shop)} onChange={(v) => onShop(Number(v))}>
            {shops.map((b, i) => (
              <option value={i} key={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <p>{range(week)}</p>
        </div>
      ) : (
        <p>
          {locationName(shop)} · {range(week)}
        </p>
      )}
      {pair.map((h, k) => (
        <fieldset key={k}>
          <legend>
            {k ? <Moon /> : <Sun />}
            {k ? "Вечер" : "Утро"}
          </legend>
          <TimeFields value={h} onChange={(v) => update(pair.map((b, i) => (k === i ? v : b)))} />
        </fieldset>
      ))}
      <small>
        {unchanged
          ? "Время действует на этой точке всю неделю."
          : adjusted.length
            ? "Новые часы затронут " + countShifts(adjusted.length).replace(/ смена$/, " смену") + "."
            : "Эти часы подставятся в новые смены."}{" "}
        Уже начавшиеся смены и смены с индивидуальным временем сохранятся.
      </small>
      <Message error={problem || error} />
      <button className="primary" disabled={busy || !!problem || unchanged}>
        Сохранить в черновик
      </button>
    </form>
  );
}

export function WeekJump({
  view,
  week,
  onChange,
}: {
  view: View;
  week: string;
  onChange: (day: string) => void;
}) {
  const [base, setBase] = useState(week);
  const today = view.now.slice(0, 10),
    current = monday(today);
  return (
    <div className="week-chooser">
      <div className="spread">
        <h3>{monthTitle(base)}</h3>
        <Arrows unit="месяц" onChange={(n) => setBase(stepMonth(base, n))} />
      </div>
      <div className="menu-list">
        {monthWeeks(base).map((first) => (
          <button key={first} onClick={() => onChange(first)} aria-pressed={week === first}>
            {range(first)}
            {view.drafts[first] ? <small>Черновик</small> : current === first ? <small>Сейчас</small> : null}
            {week === first && <Check />}
          </button>
        ))}
      </div>
      {current !== week && (
        <button className="primary full" onClick={() => onChange(today)}>
          Эта неделя
        </button>
      )}
    </div>
  );
}

export function Team({
  view,
  focus,
  setFocus,
  onPerson,
  addPerson,
  onShift,
}: {
  view: View;
  focus: string;
  setFocus: (d: string) => void;
  onPerson: (p: Person) => void;
  addPerson: () => void;
  onShift: (s: Duty) => void;
}) {
  const [query, setQuery] = useState("");
  const month = startOfMonth(focus);
  const available = duties(
    monthWeeks(focus)
      .flatMap((w) => planned(view, w))
      .filter((s) => startOfMonth(s.day) === month),
    view,
  );
  const people = view.people.filter(
    (p) => !p.archived && normalizeSearch(p.name + " " + p.job).includes(normalizeSearch(query)),
  );
  const [selected, select] = useState("");
  const compactHours = (mins: number) =>
    mins % 60 === 30 ? String(mins / 60).replace(".", ",") + " ч" : duration(mins);
  function personRow(p: Person) {
    const pay = payFor(p, view.live, month, view.now);
    const list = available.filter((s) => s.who === p.id),
      active = p.id === selected;
    return (
      <div key={p.id}>
        <button
          className="team-row team-cols"
          onClick={() => select(active ? "" : p.id)}
          aria-expanded={active}
        >
          <span>
            <Portrait p={p} />
            <span>
              <b>{p.name}</b>
              {!normalizeSearch(p.name).endsWith(" " + normalizeSearch(p.job)) && <small>{p.job}</small>}
            </span>
          </span>
          <span>{compactHours(sum(list))}</span>
          <span>{compactHours(list.reduce((t, s) => t + confirmedMinutes(s), 0))}</span>
          <ChevronRight />
        </button>
        {active && (
          <div className="team-assignments">
            <div className="spread">
              <b>{countShifts(list.length)}</b>
              <button type="button" onClick={() => onPerson(p)}>
                <Pencil />
                Профиль
              </button>
            </div>
            {pay && (
              <div className="spread team-pay">
                <span>{money(pay.rate)}/ч</span>
                <strong>
                  {pay.estimate && "≈ "}
                  {money(pay.earned)}
                </strong>
              </div>
            )}
            {list.map((s) => (
              <button key={s.id} onClick={() => onShift(s)}>
                <span>{shortDay(s.day)}</span>
                <span>
                  {[locationName(s.shop), roleLabel({ mark: s.mark, switchAt: roleChange(s) })]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span>
                  {s.start}–{s.end}
                </span>
                {fullyConfirmed(s) ? <Check /> : <ChevronRight />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="crew">
      <div className="spread crew-heading">
        <h1>Команда</h1>
        <button className="primary" onClick={addPerson}>
          <Plus />
          Сотрудник
        </button>
      </div>
      <div className="crew-toolbar">
        <MonthBar {...{ focus, setFocus, today: view.now.slice(0, 10) }} />
        <label className="search">
          <Search />
          <input
            aria-label="Поиск по имени или должности"
            placeholder="Имя или должность"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              select("");
            }}
          />
        </label>
      </div>
      <div className="team-cols crew-head">
        <span>Сотрудник</span>
        <span>План</span>
        <span>Факт</span>
      </div>
      {!people.length && <p className="soft">Сотрудник не найден</p>}
      {people.map(personRow)}
    </div>
  );
}
