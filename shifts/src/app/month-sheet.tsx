"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Grid2X2, Table2, Sun, Moon, Plus, Star } from "lucide-react";
import {
  dow,
  fullDay,
  hoursLabel,
  locationName,
  monthTitle,
  normalizeSearch,
  num,
  startOfMonth,
  weekNames,
  type PublicShift,
  type View,
} from "@/lib/schedule";
import { attendanceLabel, roleLabel, type Duty } from "@/lib/full-shifts";
import { monthGrid, weekdayClass, type SheetEntry } from "@/lib/month-grid";
import { sheetStyle } from "@/lib/sheet-color";
import { enableSheetZoom } from "./sheet-zoom";

export function useTableView(area: "admin" | "staff" | "buyer") {
  const key = "st-layout-" + area;
  const [table, update] = useState(() => {
    try {
      return localStorage.getItem(key) === "table";
    } catch {
      return false;
    }
  });
  function select(next: boolean) {
    update(next);
    try {
      localStorage.setItem(key, next ? "table" : "tiles");
    } catch {}
  }
  return { table, select };
}

export function ViewSwitch({ table, select }: ReturnType<typeof useTableView>) {
  return (
    <div className="view-switch schedule-views" role="group" aria-label="Вид графика">
      <button
        type="button"
        aria-label="Плитки"
        title="Плитки"
        aria-pressed={!table}
        onClick={() => select(false)}
      >
        <Grid2X2 />
        <span>Плитки</span>
      </button>
      <button
        type="button"
        aria-label="Таблица"
        title="Таблица"
        aria-pressed={table}
        onClick={() => select(true)}
      >
        <Table2 />
        <span>Таблица</span>
      </button>
    </div>
  );
}

// Labels from the server distinguish namesakes by role and, when needed,
// by number. Keep those distinctions even without a second line on a tile.
export function useShiftName(view: View) {
  const ambiguous = useMemo(() => {
    const roles = new Map<string, string>();
    const duplicates = new Set<string>();
    function remember(name: string, status = "") {
      const key = normalizeSearch(name);
      const role = status.split(" · ")[0];
      if (roles.has(key) && roles.get(key) !== role) duplicates.add(key);
      roles.set(key, role);
    }
    if (view.admin) view.people.forEach(p => remember(p.name, p.job));
    else view.board.forEach(s => remember(s.name, s.status));
    return duplicates;
  }, [view.admin, view.people, view.board]);

  return (name: string, status = "") => {
    const [role, number] = status.split(" · ");
    const senior = role === "Старший бариста";
    const clarify = ambiguous.has(normalizeSearch(name)) && !senior && role !== "Бариста";
    return <b className="shift-name">
      {name}{number && " №" + number}
      {clarify && <span className="shift-hint"> {role === "Кассир" ? "кас." : role}</span>}
      {senior && <Star aria-hidden="true" fill="currentColor" />}
    </b>;
  };
}

type Props = {
  view: View;
  focus: string;
  branch: number;
  busy?: boolean;
  onEdit?: (s: Duty) => void;
  onDetail?: (s: PublicShift) => void;
};
export function MonthSheet({ view, focus, branch, busy, onEdit, onDetail }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const shiftName = useShiftName(view);
  const month = startOfMonth(focus),
    today = view.now.slice(0, 10);
  const { dates, groups, changed } = useMemo(() => monthGrid(view, month, branch), [view, month, branch]);
  useEffect(() => {
    if (box.current) return enableSheetZoom(box.current);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const cell = el.querySelector<HTMLElement>('[aria-current="date"]')?.getBoundingClientRect();
    const side = el.querySelector(".sheet-corner")?.getBoundingClientRect().width ?? 0;
    el.scrollTop = 0;
    el.scrollLeft = cell
      ? el.scrollLeft + cell.left - el.getBoundingClientRect().left + (cell.width - el.clientWidth - side) / 2
      : 0;
  }, [month, today]);
  function spot(entry: SheetEntry) {
    const job = roleLabel(entry);
    const correction = entry.duty && attendanceLabel(entry.duty);
    const label = [
      fullDay(entry.day),
      locationName(entry.shop),
      entry.vacant ? "Назначить" : entry.name,
      entry.status,
      hoursLabel(entry),
      roleLabel(entry, true),
      correction,
    ]
      .filter(Boolean)
      .join(" · ");
    const kind = entry.vacant ? " open" : entry.full ? " long" : "";
    return (
      <button
        type="button"
        className={"sheet-spot" + kind + (entry.mine ? " mine" : "") + (correction ? " corrected" : "")}
        style={entry.sheetColor ? sheetStyle(entry.sheetColor) : undefined}
        aria-label={label}
        title={label}
        onClick={() => (entry.duty ? onEdit?.(entry.duty) : onDetail?.(entry))}
        disabled={busy}
      >
        {entry.vacant ? <Plus /> : shiftName(entry.name, entry.status)}
        {job && <small>{job.replaceAll(" ", "")}</small>}
      </button>
    );
  }
  return (
    <div
      className="sheet-scroll"
      ref={box}
      tabIndex={0}
      role="region"
      aria-label={"Таблица смен · " + monthTitle(focus)}
    >
      <table className="shift-sheet" aria-label={monthTitle(focus)}>
        <thead>
          <tr>
            <th className="sheet-corner" colSpan={2}>
              Точка
            </th>
            {dates.map((day) => (
              <th
                key={day}
                scope="col"
                className={"sheet-date" + weekdayClass(day) + (changed.has(day) ? " pending" : "")}
                aria-current={day === today ? "date" : undefined}
              >
                <time dateTime={day}>
                  <span>{weekNames[dow(day)]}</span> <b>{num(day)}</b>
                </time>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ place, depth, columns, sections }) => (
          <tbody key={place.id}>
            {Array.from({ length: depth * 2 }, (_, i) => (
              <tr key={i}>
                {i === 0 && (
                  <th className="sheet-place" rowSpan={depth * 2} scope="rowgroup">
                    {place.name}
                  </th>
                )}
                {i % depth === 0 && (
                  <th
                    className={"sheet-period " + (i ? "late" : "early")}
                    rowSpan={depth}
                    aria-label={i ? "Вечер" : "Утро"}
                    title={i ? "Вечер" : "Утро"}
                  >
                    {i ? <Moon /> : <Sun />}
                  </th>
                )}
                {columns.map((col, j) => {
                  const cell = col[i];
                  if (!cell) return null;
                  const day = dates[j];
                  const active = sections[j].published;
                  return (
                    <td
                      key={day}
                      rowSpan={cell.span}
                      className={
                        "sheet-cell" +
                        weekdayClass(day) +
                        (i === depth ? " handover" : "") +
                        (!active ? " offline-day" : "") +
                        (day === today ? " current-day" : "")
                      }
                      title={!active ? "График пока не опубликован" : undefined}
                    >
                      {cell.entry ? (
                        spot(cell.entry)
                      ) : !active ? (
                        <span aria-label="Нет публикации">·</span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
