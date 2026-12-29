"use client";
import { useState } from "react";
import { CalendarPlus, CheckCheck, ChevronRight } from "lucide-react";
import {
  type View,
  add,
  days,
  dow,
  monday,
  fullDay,
  locationName,
  prettyDay,
  num,
  startOfMonth,
  monthTitle,
  minutes,
  sum,
  hoursLabel,
  duration,
  countShifts,
  endStamp,
  started,
  weekNames,
  isMorning,
} from "@/lib/schedule";
import {
  duties,
  partsOf,
  confirmedMinutes,
  fullyConfirmed,
  roleChange,
  roleLabel,
  type Duty,
} from "@/lib/full-shifts";
import { Phase, Modal, ShiftInfo, downloadCalendar, Row } from "./ui";
import { ViewSwitch, useTableView } from "./month-sheet";
import { Board, BranchPicker, MonthBar, monthDays, type DateProps } from "./board";

const job = (s: Duty, detailed = false) => roleLabel({ mark: s.mark, switchAt: roleChange(s) }, detailed);
type Props = DateProps & { view: View };
export function Personal({ view, focus, setFocus }: Props) {
  const today = view.now.slice(0, 10),
    month = startOfMonth(focus);
  const layout = useTableView("staff");
  const [shared, setShared] = useState(false),
    [filter, setFilter] = useState("");
  const [pop, setPop] = useState<Duty | "calendar" | "totals" | null>(null);
  const shifts = duties(view.live, view),
    next = shifts.find((s) => endStamp(s) > view.now);
  const mine = shifts.filter((s) => startOfMonth(s.day) === month),
    confirmed = mine.flatMap(partsOf).filter((s) => s.actual);
  const fact = confirmed.map((s) => s.actual!);
  const waiting = mine.flatMap(partsOf).filter((s) => !s.actual && endStamp(s) <= view.now);
  const pub = (d: string) => view.published.includes(monday(d));
  const select = (day: string) => setFocus(day);
  const range = monthDays(focus),
    offset = dow(month),
    cells = days(add(month, -offset), Math.ceil((range.length + offset) / 7) * 7);
  const selected = mine.filter((s) => s.day === focus);
  return (
    <>
      <div className="staff-overview">
        <button type="button" className="next-duty" disabled={!next} onClick={() => next && setPop(next)}>
          {next ? (
            <>
              <span className="next-label">
                <span>{started(next, view.now) ? "Смена сейчас" : "Ближайшая смена"}</span>
                <span>
                  {locationName(next.shop)}
                  {job(next, true) && " · " + job(next, true)}
                </span>
              </span>
              <strong>
                {next.start}–{next.end}
              </strong>
              <span className="next-info">{prettyDay(next.day, today)}</span>
            </>
          ) : (
            <>
              <span className="next-label">Ближайшая смена</span>
              <strong>Пока без смен</strong>
            </>
          )}
        </button>
        <button
          type="button"
          className="monthly-hours"
          onClick={() => setPop("totals")}
          aria-label="Мои часы за месяц"
        >
          <span className="hours-caption">{monthTitle(focus)}</span>
          <span className="hour-numbers">
            <span>
              <small>Смен</small>
              <strong>{mine.length}</strong>
            </span>
            <span>
              <small>По плану</small>
              <strong>{duration(sum(mine))}</strong>
            </span>
            <span>
              <small>Подтверждено</small>
              <strong>{duration(sum(fact))}</strong>
            </span>
          </span>
          <ChevronRight />
        </button>
      </div>
      <div className="staff-controls">
        <div className="staff-period">
          <MonthBar {...{ focus, setFocus, today }} />
          <button
            type="button"
            className="icon calendar-export"
            aria-label="Добавить в календарь"
            title="Добавить в календарь"
            onClick={() => setPop("calendar")}
          >
            <CalendarPlus />
          </button>
        </div>
        <div className="staff-switch">
          <div className="segments">
            <button
              type="button"
              className={!shared ? "active" : ""}
              aria-pressed={!shared}
              onClick={() => setShared(false)}
            >
              Мои смены
            </button>
            <button
              type="button"
              className={shared ? "active" : ""}
              aria-pressed={shared}
              onClick={() => setShared(true)}
            >
              Общий график
            </button>
          </div>
          {shared && (
            <div className="staff-layout">
              <BranchPicker value={filter} choose={setFilter} />
              <ViewSwitch {...layout} />
            </div>
          )}
        </div>
      </div>
      {shared ? (
        <Board table={layout.table} {...{ view, focus, setFocus, filter }} />
      ) : (
        <>
          <div className="own-month">
            {weekNames.map((n) => (
              <div key={n} className="day-head">
                {n}
              </div>
            ))}
            {cells.map((day) => {
              const list = mine.filter((s) => s.day === day),
                outside = startOfMonth(day) !== month;
              return (
                <button
                  key={day}
                  onClick={() => {
                    select(day);
                    if (!outside && list.length === 1) setPop(list[0]);
                  }}
                  className={[
                    day === today ? "today" : "",
                    day === focus ? "chosen" : "",
                    outside ? "outside" : "",
                    !pub(day) ? "no-plan" : "",
                    list.length ? "working" : "",
                  ].join(" ")}
                  aria-label={
                    fullDay(day) +
                    (!outside
                      ? list.length
                        ? ", " + list.map((s) => locationName(s.shop) + " " + hoursLabel(s)).join(", ")
                        : pub(day)
                          ? ", выходной"
                          : ", без графика"
                      : "")
                  }
                >
                  <span className="day-number">{num(day)}</span>
                  {list.map((s) => (
                    <span
                      key={s.id}
                      className={
                        "own-shift " +
                        (s.full
                          ? "all-day"
                          : isMorning(s, view.patterns?.[monday(s.day)]?.[s.shop])
                            ? "opening"
                            : "closing")
                      }
                    >
                      <span>
                        <b>{locationName(s.shop)}</b>
                        <span>
                          {job(s)}
                          {fullyConfirmed(s) && <CheckCheck />}
                        </span>
                      </span>
                      {job(s) && <em>{job(s)}</em>}
                      <strong>
                        {s.start}–{s.end}
                      </strong>
                    </span>
                  ))}
                  {!outside && !pub(day) && <span className="no-data">Нет графика</span>}
                </button>
              );
            })}
          </div>
          <section className={"selected-day " + (selected.length > 1 ? "multiple" : "")}>
            <h3>{prettyDay(focus, today)}</h3>
            {!selected.length ? (
              <p className="soft">{pub(focus) ? "Выходной" : "График пока не опубликован"}</p>
            ) : (
              selected.map((s) => (
                <button key={s.id} className="daily" onClick={() => setPop(s)}>
                  <Phase s={s} pair={view.patterns?.[monday(s.day)]?.[s.shop]} />
                  <div>
                    <b>
                      {hoursLabel(s)} · {locationName(s.shop)}
                    </b>
                    {job(s, true) && <small>{job(s, true)}</small>}
                  </div>
                  <ChevronRight />
                </button>
              ))
            )}
          </section>
        </>
      )}
      {pop === "totals" ? (
        <Modal title={"Мои часы · " + monthTitle(focus).toLowerCase()} onClose={() => setPop(null)}>
          <Row label="По плану">
            {countShifts(mine.length)} · {duration(sum(mine))}
          </Row>
          <Row label="Подтверждено">{duration(sum(fact))}</Row>
          <Row label="На проверке">{duration(sum(waiting))}</Row>
          {mine.length > 0 && (
            <div className="mini-ledger">
              <div>
                <span>Дата</span>
                <span>План</span>
                <span>Факт</span>
              </div>
              {mine.map((s) => (
                <button key={s.id} onClick={() => setPop(s)}>
                  <b>
                    {num(s.day)} · {locationName(s.shop)}
                  </b>
                  <span>{duration(minutes(s))}</span>
                  <span>
                    {confirmedMinutes(s)
                      ? duration(confirmedMinutes(s))
                      : endStamp(s) <= view.now
                        ? "Проверка"
                        : "План"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Modal>
      ) : pop === "calendar" ? (
        <Modal title="Добавить в календарь" onClose={() => setPop(null)} small>
          <Row label={monthTitle(focus)}>{countShifts(mine.length)}</Row>
          <p className="note">
            Откройте файл в календаре телефона или компьютера. После изменения графика скачайте его заново.
          </p>
          <button
            className="primary full"
            disabled={!mine.length}
            onClick={() => {
              downloadCalendar(mine);
              setPop(null);
            }}
          >
            <CalendarPlus />
            Скачать .ics
          </button>
        </Modal>
      ) : pop ? (
        <Modal title={pop.full ? "Полная смена" : "Моя смена"} small onClose={() => setPop(null)}>
          <ShiftInfo item={pop} now={view.now} pair={view.patterns?.[monday(pop.day)]?.[pop.shop]} />
          <button
            className="primary full"
            onClick={() => {
              downloadCalendar([pop]);
              setPop(null);
            }}
          >
            <CalendarPlus />
            Добавить в календарь
          </button>
        </Modal>
      ) : null}
    </>
  );
}
