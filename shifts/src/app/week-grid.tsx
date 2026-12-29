"use client";
import { StaffName } from "./ui";
import { Plus, Pencil } from "lucide-react";
import {
  type View,
  type Shift,
  days,
  monday,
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
import { assignments, hoursFor, periodTiles } from "@/lib/weekly";
import { duties, attendanceLabel, roleChange, roleLabel, partsOf, type Duty } from "@/lib/full-shifts";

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
  const pair = hoursFor(view, week, shop),
    today = view.now.slice(0, 10),
    place = locationName(shop);
  const staff = new Map(view.people.map((p) => [p.id, p]));
  const before = new Map(
    view.live.filter((s) => s.shop === shop && monday(s.day) === week).map((s) => [s.id, s]),
  );
  const shifts = rows.filter((s) => s.shop === shop);
  const full = duties(shifts, view).filter((s) => s.full);
  const fullIds = new Set(full.flatMap(partsOf).map((s) => s.id));

  function tile(s: Duty, period?: number) {
    const { name = "Сотрудник", job: status } = staff.get(s.who) ?? {};
    const job = { mark: s.mark, switchAt: roleChange(s) };
    const correction = attendanceLabel(s);
    const changed =
      before.size > 0 &&
      partsOf(s).some((part) => {
        const prev = before.get(part.id);
        return !prev || different(part, prev);
      });
    const label = [
      place,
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
        disabled={busy}
        onClick={() => onChoose(s)}
      >
        <StaffName name={name} status={status} />
        {correction && <Pencil aria-hidden="true" />}
        <span className="role-letter">{roleLabel(job) || "?"}</span>
      </button>
    );
  }

  function period(day: string, k: number) {
    const { items, vacancy } = periodTiles(assignments(shifts, shop, day, k, pair), fullIds);
    function empty(mark: "Э" | "К") {
      if (vacancy !== "" && vacancy !== mark) return null;
      const slot = { id: "", day, shop, ...pair[k], who: "", mark, note: "" };
      return (
        <button
          key={mark}
          type="button"
          className="week-spot vacant"
          aria-label={["Назначить", place, fullDay(day), periods[k], station(mark)].join(" · ")}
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
    <section className="weekly-place" aria-label={"Неделя · " + place}>
      <div className="week-columns">
        {all && <h2 className="location-strip">{place}</h2>}
        {days(week).map((day) => (
          <div key={day} className="week-day" aria-current={day === today ? "date" : undefined}>
            <time className="day-label" dateTime={day}>
              <strong>{num(day)}</strong>
              <span className="day-full">{longDays[dow(day)]}</span>
              <span className="day-abbr">{weekNames[dow(day)]}</span>
            </time>
            <div className="day-tiles">
              {period(day, 0)}
              {period(day, 1)}
              {full.filter((s) => s.day === day).map((s) => tile(s))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
