"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { Pencil, ChevronRight, ArrowLeftRight, ArrowRight, Ellipsis, CalendarCheck2 } from "lucide-react";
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
  attendanceLabel,
  roleChange,
  roleLabel,
  type Duty,
} from "@/lib/full-shifts";
import { Offer, ExchangeCard } from "./exchanges";
import { money, employeeMonth, rateDates } from "@/lib/pay";
import type { Shortcut } from "./navigation";
import type { Mutate } from "./page";
import { Phase, Modal, ShiftInfo, Row } from "./ui";
import { ViewSwitch, useTableView } from "./month-sheet";
import { Board, BranchPicker, MonthBar, monthDays, type DateProps } from "./board";

const job = (s: Duty, detailed = false) => roleLabel({ mark: s.mark, switchAt: roleChange(s) }, detailed);
type Props = DateProps & { view: View; busy: boolean; mutate: Mutate; scheduleJump: number; shortcut?: Shortcut };

function BoardPeriod({ focus, setFocus, today, layout }: DateProps & {
  today: string;
  layout?: ReturnType<typeof useTableView>;
}) {
  const [more, setMore] = useState(false);
  return <div className="staff-period">
    <MonthBar {...{ focus, setFocus, today }} showToday={!layout} />
    {layout && <>
      <button type="button" className="icon week-more" aria-label="Вид графика"
        title="Вид графика" onClick={() => setMore(true)}>
        <Ellipsis />
      </button>
      {more && <Modal title="Вид графика" small onClose={() => setMore(false)}>
        <ViewSwitch table={layout.table} select={next => {
          layout.select(next);
          setMore(false);
        }} />
        {focus !== today && <div className="menu-list week-options">
          <button type="button" onClick={() => { setFocus(today); setMore(false); }}>
            <CalendarCheck2 /> Сегодня
          </button>
        </div>}
      </Modal>}
    </>}
  </div>;
}

export function SharedSchedule({ view, focus, setFocus }: DateProps & { view: View }) {
  const [filter, setFilter] = useState(-1);
  const layout = useTableView(view.buyer ? "buyer" : "staff");
  return <div className="staff-overview" aria-label="Общий график">
    <div className="staff-controls">
      <BoardPeriod {...{focus, setFocus, layout}} today={view.now.slice(0, 10)} />
      <div className="staff-layout">
        <BranchPicker value={filter} choose={setFilter} />
      </div>
    </div>
    <Board table={layout.table} {...{view, focus, setFocus, filter}} />
  </div>;
}

export function Personal({ view, focus, setFocus, busy, mutate, scheduleJump, shortcut }: Props) {
  const today = view.now.slice(0, 10),
    month = startOfMonth(focus);
  const layout = useTableView("staff");
  const [shared, setShared] = useState(false),
    [filter, setFilter] = useState(-1);
  const [pop, setPop] = useState<Duty | "day" | "totals" | null>(null);
  const [offering, offer] = useState<"swap" | "transfer" | null>(null);
  const selectedDay = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!scheduleJump) return;
    setPop(null);
    offer(null);
    setFilter(-1);
    setShared(false);
    // Let the workspace reveal the month before checking a late-month date.
    const frame = requestAnimationFrame(() => selectedDay.current?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [scheduleJump]);
  useLayoutEffect(() => {
    if (shortcut?.to === "shared") setShared(true);
    if (shortcut?.to === "mine") {
      offer(null);
      setPop("totals");
    }
  }, [shortcut]);
  const { pay, time, periods } = employeeMonth(view.people[0], view, month, view.now);
  const shifts = duties(view.live, view),
    next = shifts.find((s) => endStamp(s) > view.now);
  const mine = shifts.filter((s) => startOfMonth(s.day) === month);
  const history = mine
    .filter((s) => partsOf(s).some((part) => endStamp(part) <= view.now))
    .map((shift) => ({ shift, worked: confirmedMinutes(shift, view.now) }));
  const workedCount = history.filter(({ worked }) => worked > 0).length;
  const pub = (d: string) => view.published.includes(monday(d));
  const range = monthDays(focus),
    offset = dow(month),
    cells = days(add(month, -offset), Math.ceil((range.length + offset) / 7) * 7);
  const selected = mine.filter((s) => s.day === focus);
  const active = typeof pop === "object" && pop ? shifts.find((s) => s.id === pop.id) : undefined;
  const exchange =
    active &&
    (view.exchanges?.find((s) => s.mine.id === active.id) ??
      view.transfers?.find((s) => !s.incoming && s.slot.id === active.id));
  function closeDuty() {
    offer(null);
    setPop(null);
  }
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
        <div className="staff-controls">
          <BoardPeriod {...{ focus, setFocus, today }} layout={shared ? layout : undefined} />
          {shared && (
            <div className="staff-layout">
              <BranchPicker value={filter} choose={setFilter} />
            </div>
          )}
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
          </div>
        </div>
        {shared ? (
          <Board table={layout.table} {...{ view, focus, setFocus, filter }} />
        ) : (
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
                  ref={day === focus ? selectedDay : null}
                  aria-current={day === today ? "date" : undefined}
                  onClick={() => {
                    setFocus(day);
                    if (list.length === 1) setPop(list[0]);
                    else if (list.length > 1) setPop("day");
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
                          {attendanceLabel(s) && <Pencil aria-label={attendanceLabel(s)} />}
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
        )}
        <button
          type="button"
          className="monthly-hours"
          onClick={() => setPop("totals")}
          aria-label={
            "Часы и зарплата за " +
            monthTitle(month).toLowerCase() +
            (pay ? ", " + money(pay.earned) : ", ставка не указана")
          }
        >
          <span className="hours-caption">{monthTitle(focus)}</span>
          <span className="hour-numbers">
            <span>
              <small>Смен отработано</small>
              <strong>{workedCount}</strong>
            </span>
            <span>
              <small>Часов</small>
              <strong>{duration(time.actual)}</strong>
            </span>
          </span>
          <span className="earned">
            <span>
              Зарплата за месяц
              {pay && (
                <span className="own-rate">
                  {duration(time.actual)}
                  {pay.rate !== undefined ? " × " + money(pay.rate) + "/ч" : " · разные ставки"}
                </span>
              )}
            </span>
            {pay ? <b>{money(pay.earned)}</b> : <small>Ставка не указана</small>}
          </span>
          <ChevronRight />
        </button>
      </div>
      {pop === "day" ? (
        <Modal title={prettyDay(focus, today)} small onClose={closeDuty}>
          {selected.map((s) => (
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
          ))}
        </Modal>
      ) : pop === "totals" ? (
        <Modal live title="Мои часы и зарплата" onClose={() => setPop(null)}>
          <div className="pay-period">
            <MonthBar
              focus={startOfMonth(today) === month ? today : focus}
              setFocus={setFocus}
              today={today}
            />
          </div>
          <section className="pay-detail">
            {pay &&
              periods.filter((p) => periods.length === 1 || p.time.actual > 0).map(({ key, rate, time: part, from, last }) => (
                <Row
                  key={key}
                  label={
                    (periods.length === 1 ? "" : rateDates({ from, last }) + " · ") + duration(part.actual)
                  }
                >
                  {rate === undefined ? "Без ставки" : "× " + money(rate) + "/ч"}
                </Row>
              ))}
            {pay ? (
              <Row label="За месяц">{money(pay.earned)}</Row>
            ) : (
              <>
                <Row label="Отработано">{duration(time.actual)}</Row>
                <p className="note">Для расчёта нужна ставка за час.</p>
              </>
            )}
          </section>
          <h3 className="pay-month">Отработано · {countShifts(workedCount)}</h3>
          {history.length > 0 && (
            <div className="mini-ledger">
              <div>
                <span>Дата</span>
                <span>Отработано</span>
              </div>
              {history.map(({ shift: s, worked }) => (
                <button key={s.id} onClick={() => setPop(s)}>
                  <b>
                    {num(s.day)} · {locationName(s.shop)}
                  </b>
                  <span>{worked > 0 ? duration(worked) : "Невыход"}</span>
                </button>
              ))}
            </div>
          )}
        </Modal>
      ) : active && offering && !exchange ? (
        <Offer
          mode={offering}
          give={active.id}
          {...{ view, busy, mutate }}
          close={closeDuty}
          back={() => offer(null)}
        />
      ) : active ? (
        <Modal live={!exchange} title={active.full ? "Полная смена" : "Моя смена"} small onClose={closeDuty}>
          {exchange ? (
            <ExchangeCard
              {...{
                exchange,
                busy,
                mutate: async (change, message) => {
                  const done = await mutate(change, message);
                  if (done) closeDuty();
                  return done;
                },
              }}
            />
          ) : (
            <>
              <ShiftInfo
                item={active}
                now={view.now}
                pair={view.patterns?.[monday(active.day)]?.[active.shop]}
              />
              {!started(active, view.now) && !partsOf(active).some((s) => s.actual || s.absent) && (
                <div className="duty-actions">
                  <button type="button" className="primary" disabled={busy} onClick={() => offer("transfer")}>
                    <ArrowRight /> Отдать смену
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => offer("swap")}>
                    <ArrowLeftRight /> Обменяться
                  </button>
                </div>
              )}
            </>
          )}
        </Modal>
      ) : pop ? (
        <Modal title="Смена изменилась" small onClose={closeDuty}>
          <p>Откройте актуальную смену в графике.</p>
        </Modal>
      ) : null}
    </>
  );
}
