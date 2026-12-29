"use client";
import { useState } from "react";
import { Check, Sun, Moon } from "lucide-react";
import {
  type Hours,
  type Shift,
  type View,
  locationName,
  shops,
  hoursLabel,
  monday,
  planned,
  range,
  monthTitle,
  stepMonth,
  duration,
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
import { partsOf } from "@/lib/full-shifts";
import { monthWeeks } from "./board";
import { Arrows, Message, StaffName } from "./ui";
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
        {free.length === 0 && <p className="muted">Нет свободных сотрудников с нужным допуском.</p>}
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
                    <StaffName name={p.name} status={p.job} />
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
              <StaffName name={p.name} status={p.job} />
            </button>
          );
        })}
        {!options.length && <p className="muted">Нет сотрудников с допуском. Назначьте статус в разделе «Команда».</p>}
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
