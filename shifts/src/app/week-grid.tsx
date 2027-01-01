"use client";
import { useShiftName } from "./month-sheet";
import { Plus, Pencil } from "lucide-react";
import {
  type View,
  type Shift,
  within,
  fullDay,
  locationName,
  weekNames,
  longDays,
  dow,
  num,
  station,
  hoursLabel,
  different,
} from "@/lib/schedule";
import type { periodSlots } from "@/lib/weekly";
import { weekGrid } from "@/lib/week-grid";
import { attendanceLabel, roleChange, roleLabel, partsOf, type Duty } from "@/lib/full-shifts";

type Props = {
  view: View;
  week: string;
  rows: Shift[];
  shop: number;
  all: boolean;
  onChoose: (s: Duty) => void;
  busy: boolean;
};

const periods = ["Утро", "Вечер"];

export function WeekGrid({ view, week, rows, shop, all, onChoose, busy }: Props) {
  const today = view.now.slice(0, 10);
  const matrix = shop < 0;
  const { locations, dates } = weekGrid(view, week, rows, shop);
  const shiftName = useShiftName(view);
  const staff = new Map(view.people.map((p) => [p.id, p]));
  const live = within(view.live, week);
  const before = new Map(live.map((s) => [s.id, s]));
  const published = new Set(live.map((s) => s.shop));

  function tile(s: Duty, period?: number) {
    const { name = "Сотрудник", job: status } = staff.get(s.who) ?? {};
    const job = { mark: s.mark, switchAt: roleChange(s) };
    const correction = attendanceLabel(s);
    const changed =
      published.has(s.shop) &&
      partsOf(s).some((part) => {
        const prev = before.get(part.id);
        return !prev || different(part, prev);
      });
    const label = [
      locationName(s.shop),
      fullDay(s.day),
      period === undefined ? "Полная смена" : periods[period],
      name,
      status,
      hoursLabel(s),
      roleLabel(job, true) || station(),
      correction,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        type="button"
        key={s.id}
        className={"week-spot" + (s.full ? " week-full" : "") + (changed ? " changed" : "")}
        aria-label={label}
        title={label}
        disabled={busy}
        onClick={() => onChoose(s)}
      >
        {shiftName(name, status)}
        {correction && <Pencil aria-hidden="true" />}
        <span className="role-letter">{roleLabel(job) || "?"}</span>
      </button>
    );
  }

  function period({ items, empty: slots }: ReturnType<typeof periodSlots>, k: number) {
    function empty(mark: "Э" | "К") {
      const slot = slots.find((s) => s.mark === mark);
      if (!slot) return null;
      return (
        <button
          key={mark}
          type="button"
          className="week-spot vacant"
          aria-label={[
            "Назначить", locationName(slot.shop), fullDay(slot.day), periods[k], station(mark),
          ].join(" · ")}
          disabled={busy}
          onClick={() => onChoose(slot)}
        >
          <Plus />
          <span className="role-letter">{mark}</span>
        </button>
      );
    }
    return (
      <div key={k} className={"period-slots " + (k ? "pm" : "am")}>
        {empty("Э")}
        {items.map((s) => tile(s, k))}
        {empty("К")}
      </div>
    );
  }

  return (
    <section
      className={matrix ? "week-columns week-matrix" : "week-columns weekly-place"}
      aria-label={"Неделя · " + (matrix ? "Все точки" : locationName(shop))}
      role={matrix ? "table" : undefined}
    >
      {matrix ? (
        <div className="week-heading" role="row">
          <span role="columnheader">День</span>
          {locations.map((i) => <span key={i} role="columnheader">{locationName(i)}</span>)}
        </div>
      ) : all && <h2 className="location-strip">{locationName(shop)}</h2>}
      {dates.map(({ day, cells }) => (
        <div
          key={day}
          className="week-day"
          role={matrix ? "row" : undefined}
          aria-current={day === today ? "date" : undefined}
        >
          <div className="day-label" role={matrix ? "rowheader" : undefined}>
            <time dateTime={day}><strong>{num(day)}</strong></time>
            <span className="day-full">{longDays[dow(day)]}</span>
            <span className="day-abbr">{weekNames[dow(day)]}</span>
          </div>
          {cells.map((cell) => (
            <div key={cell.shop} className="day-tiles" role={matrix ? "cell" : undefined}>
              {cell.periods.map(period)}
              {cell.full.map((s) => tile(s))}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
