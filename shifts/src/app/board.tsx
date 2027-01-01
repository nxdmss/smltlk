"use client";
import { useEffect, useRef, useState } from "react";
import {
  station,
  type PublicShift,
  type View,
  add,
  days,
  dow,
  fullDay,
  locationName,
  hoursLabel,
  duration,
  minutes,
  isMorning,
  monday,
  monthTitle,
  num,
  shops,
  startOfMonth,
  stepMonth,
  weekNames,
} from "@/lib/schedule";
import { MonthSheet, useShiftName } from "./month-sheet";
import { datesInMonth } from "@/lib/month-grid";
import { roleLabel } from "@/lib/full-shifts";
import { Arrows, Modal, Row } from "./ui";

export type DateProps = { focus: string; setFocus: (d: string) => void };
type BoardProps = DateProps & { view: View; filter: number; table?: boolean };
export const monthDays = datesInMonth;
export const monthWeeks = (d: string) => Array.from(new Set(monthDays(d).map(monday)));
export function MonthBar({ focus, setFocus, today, showToday = true }: DateProps & { today: string; showToday?: boolean }) {
  return (
    <div className="month-bar">
      <h2>{monthTitle(focus)}</h2>
      <Arrows
        unit="месяц"
        onChange={(i) => {
          const next = stepMonth(focus, i);
          setFocus(next === startOfMonth(today) ? today : next);
        }}
      />
      {showToday && focus !== today && (
        <button className="return" onClick={() => setFocus(today)}>
          Сегодня
        </button>
      )}
    </div>
  );
}
export function BranchPicker({ value, choose }: { value: number; choose: (v: number) => void }) {
  return (
    <div className="location-tabs" aria-label="Точки" role="group">
      {shops.map((s, i) => (
        <button type="button" aria-pressed={i === value} key={s.id} onClick={() => choose(i)}>
          {locationName(i)}
        </button>
      ))}
      <button type="button" aria-pressed={value === -1} onClick={() => choose(-1)}>
        Все<span> точки</span>
      </button>
    </div>
  );
}
export function Board({ view, focus, setFocus, filter, table }: BoardProps) {
  const [detail, setDetail] = useState<PublicShift | null>(null);
  const shiftName = useShiftName(view);
  const today = view.now.slice(0, 10),
    month = startOfMonth(focus);
  const range = monthDays(focus);
  const sections = shops.map((_, i) => i).filter((i) => filter < 0 || i === filter);
  const bySlot = new Map<string, PublicShift[]>();
  for (const entry of view.board) {
    if (startOfMonth(entry.day) !== month) continue;
    const k = entry.day + ":" + entry.shop;
    const list = bySlot.get(k) ?? [];
    list.push(entry);
    bySlot.set(k, list);
  }
  const ribbon = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = ribbon.current,
      elem = r?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (r && elem) r.scrollLeft = elem.offsetLeft - r.clientWidth / 2 + elem.offsetWidth / 2;
    const body = scroll.current,
      active = body?.querySelector<HTMLElement>("[data-active=true]");
    if (body && active) {
      const head = body.querySelector("thead")?.offsetHeight || 0;
      const bottom = body.scrollHeight - body.clientHeight;
      let top = active.offsetTop - head;
      if (top > bottom) {
        const edge = Array.from(body.querySelectorAll<HTMLElement>("tbody tr"))
          .reverse()
          .find((row) => row.offsetTop - head <= bottom + 1);
        top =
          edge && active.offsetTop + active.offsetHeight <= edge.offsetTop - head + body.clientHeight
            ? edge.offsetTop - head
            : bottom;
      }
      body.scrollTop = top;
    }
  }, [focus, filter, table]);
  function tile(p: PublicShift, period: "am" | "pm" | "full") {
    const label = [
      locationName(p.shop),
      fullDay(p.day),
      period === "full" ? "Полная смена" : period === "am" ? "Утро" : "Вечер",
      p.name,
      p.status,
      hoursLabel(p),
      roleLabel(p, true),
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        type="button"
        className={"assignment " + (period === "full" ? "full-day" : period) + (p.mine ? " mine" : "")}
        key={[p.name, p.status, p.start].join("/")}
        aria-label={label}
        title={label}
        onClick={() => setDetail(p)}
      >
        {shiftName(p.name, p.status)}
        {roleLabel(p) && <em>{roleLabel(p)}</em>}
      </button>
    );
  }
  function slots(day: string, shop: number) {
    const people = bySlot.get(day + ":" + shop) ?? [];
    const pair = view.patterns?.[monday(day)]?.[shop];
    const full = people.filter((p) => p.full);
    const single = people
      .filter((p) => !p.full)
      .sort((a, b) => Number(b.mark === "Э") - Number(a.mark === "Э"));
    if (!people.length) return <div className="day-empty">Нет смен</div>;
    return (
      <div className="pair-slots">
        {single.length > 0 &&
          (["am", "pm"] as const).map((period) => {
            const half = single.filter((p) => isMorning(p, pair) === (period === "am"));
            return (
              <div className="spot" key={period}>
                {half.map((p) => tile(p, period))}
              </div>
            );
          })}
        {full.map((p) => tile(p, "full"))}
      </div>
    );
  }
  return (
    <section className={"board " + (filter >= 0 ? "filtered" : "")}>
      {table ? (
        <MonthSheet
          view={view}
          focus={focus}
          branch={filter}
          onDetail={setDetail}
        />
      ) : (
        <>
          <div className="day-ribbon" ref={ribbon}>
            {range.map((day) => (
              <button
                key={day}
                aria-label={fullDay(day)}
                aria-current={day === today ? "date" : undefined}
                aria-pressed={day === focus}
                onClick={() => setFocus(day)}
                className={day === today ? "today" : ""}
              >
                <span>{weekNames[dow(day)]}</span>
                <b>{num(day)}</b>
              </button>
            ))}
          </div>
          <div className="roster-window" ref={scroll}>
            <table className="roster-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  {sections.map((i) => (
                    <th key={i}>
                      <div className="branch-title">{locationName(i)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {range.map((day) => {
                  const visible = view.published.includes(monday(day));
                  return (
                    <tr
                      key={day}
                      className={
                        (day === today ? "today " : "") +
                        (day === focus ? "chosen-day " : "") +
                        (dow(day) === 0 ? "monday" : "")
                      }
                      data-active={day === focus}
                    >
                      <th>
                        <button onClick={() => setFocus(day)}>
                          <b>{num(day)}</b>
                          {weekNames[dow(day)]}
                        </button>
                      </th>
                      {visible ? (
                        sections.map((i) => <td key={i}>{slots(day, i)}</td>)
                      ) : (
                        <td colSpan={sections.length} className="unpublished">
                          График пока не опубликован
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="phone-board">
            {view.published.includes(monday(focus)) ? (
              sections.map((i) => (
                <section key={i}>
                  <div className="branch-title">{locationName(i)}</div>
                  {slots(focus, i)}
                </section>
              ))
            ) : (
              <p className="soft">На {fullDay(focus)} график ещё не опубликован.</p>
            )}
          </div>
        </>
      )}
      {detail && (
        <Modal title={detail.mine ? "Моя смена" : detail.name} onClose={() => setDetail(null)} small>
          {detail.status && <Row label="Статус">{detail.status}</Row>}
          <Row label="Дата">{fullDay(detail.day)}</Row>
          <Row label="Точка">{locationName(detail.shop)}</Row>
          <Row label="Время">{hoursLabel(detail)}</Row>
          {detail.full && <Row label="Полная смена">{duration(minutes(detail))}</Row>}
          {detail.switchAt ? (
            <>
              <Row label={detail.start + "–" + detail.switchAt.start}>{station(detail.mark)}</Row>
              <Row label={detail.switchAt.start + "–" + detail.end}>{station(detail.switchAt.mark)}</Row>
            </>
          ) : (
            detail.mark && <Row label="Позиция">{station(detail.mark)}</Row>
          )}
        </Modal>
      )}
    </section>
  );
}
