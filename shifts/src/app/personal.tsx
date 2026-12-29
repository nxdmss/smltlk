"use client";
import { useState } from "react";
import { CalendarPlus, CheckCheck, ChevronRight, ArrowLeftRight, ArrowRight } from "lucide-react";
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
import { Offer, ExchangeCard } from "./exchanges";
import { money, employeeMonth, rateDates } from "@/lib/pay";
import type { Mutate } from "./page";
import { Phase, Modal, ShiftInfo, downloadCalendar, Row } from "./ui";
import { ViewSwitch, useTableView } from "./month-sheet";
import { Board, BranchPicker, MonthBar, monthDays, type DateProps } from "./board";

const job = (s: Duty, detailed = false) => roleLabel({ mark: s.mark, switchAt: roleChange(s) }, detailed);
type Props = DateProps & { view: View; busy: boolean; mutate: Mutate };
export function Personal({ view, focus, setFocus, busy, mutate }: Props) {
  const today = view.now.slice(0, 10),
    month = startOfMonth(focus);
  const layout = useTableView("staff");
  const [shared, setShared] = useState(false),
    [filter, setFilter] = useState("");
  const [pop, setPop] = useState<Duty | "calendar" | "totals" | null>(null);
  const [offering, offer] = useState<"swap" | "transfer" | null>(null);
  const { pay, time, periods, planPay } = employeeMonth(view.people[0], view, month, view.now);
  const shifts = duties(view.live, view),
    next = shifts.find((s) => endStamp(s) > view.now);
  const mine = shifts.filter((s) => startOfMonth(s.day) === month);
  const pub = (d: string) => view.published.includes(monday(d));
  const select = (day: string) => setFocus(day);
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
              <small>Смен</small>
              <strong>{mine.length}</strong>
            </span>
            <span>
              <small>По плану</small>
              <strong>{duration(time.plan)}</strong>
            </span>
            <span>
              <small>Подтверждено</small>
              <strong>{duration(time.actual)}</strong>
            </span>
          </span>
          <span className="earned">
            <span>
              Зарплата за месяц
              {pay && (
                <span className="own-rate">
                  {duration(time.actual + time.pending)}
                  {pay.rate !== undefined ? " × " + money(pay.rate) + "/ч" : " · разные ставки"}
                </span>
              )}
            </span>
            {pay ? (
              <b>
                {pay.estimate && "≈ "}
                {money(pay.earned)}
              </b>
            ) : (
              <small>Ставка не указана</small>
            )}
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
        <Modal title="Мои часы и зарплата" onClose={() => setPop(null)}>
          <div className="pay-period">
            <MonthBar
              focus={startOfMonth(today) === month ? today : focus}
              setFocus={setFocus}
              today={today}
            />
          </div>
          <section className="pay-detail">
            {planPay !== null && (time.plan !== time.actual + time.pending || planPay !== pay?.earned) && (
              <Row label={"План · " + duration(time.plan)}>{money(planPay)}</Row>
            )}
            {pay &&
              periods.map(({ key, rate, time: part, from, last }) => (
                <Row
                  key={key}
                  label={
                    (periods.length === 1 ? "" : rateDates({ from, last }) + " · ") +
                    duration(part.actual + part.pending)
                  }
                >
                  {rate === undefined ? "Без ставки" : "× " + money(rate) + "/ч"}
                </Row>
              ))}
            {pay ? (
              <>
                <Row label={"Подтверждено · " + duration(time.actual)}>{money(pay.confirmed)}</Row>
                {pay.estimate && (
                  <Row label={"На проверке · " + duration(time.pending)}>≈ {money(pay.pending)}</Row>
                )}
                <Row label="За месяц">
                  {pay.estimate && "≈ "}
                  {money(pay.earned)}
                </Row>
                {pay.estimate && (
                  <small>Пока часы на проверке, для завершённых смен берём время по графику.</small>
                )}
              </>
            ) : (
              <>
                <Row label="Подтверждено">{duration(time.actual)}</Row>
                <Row label="На проверке">{duration(time.pending)}</Row>
                <p className="note">Для расчёта нужна ставка за час.</p>
              </>
            )}
          </section>
          <h3 className="pay-month">
            {countShifts(mine.length)} · {duration(time.plan)} по плану
          </h3>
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
      ) : active && offering && !exchange ? (
        <Offer
          mode={offering}
          give={active.id}
          {...{ view, busy, mutate }}
          close={closeDuty}
          back={() => offer(null)}
        />
      ) : active ? (
        <Modal title={active.full ? "Полная смена" : "Моя смена"} small onClose={closeDuty}>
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
              {!started(active, view.now) && !partsOf(active).some((s) => s.actual) && (
                <div className="duty-actions">
                  <button type="button" className="primary" disabled={busy} onClick={() => offer("transfer")}>
                    <ArrowRight /> Отдать смену
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => offer("swap")}>
                    <ArrowLeftRight /> Обменяться
                  </button>
                </div>
              )}
              <button
                className="duty-calendar"
                onClick={() => {
                  downloadCalendar([active]);
                  setPop(null);
                }}
              >
                <CalendarPlus />
                Добавить в календарь
              </button>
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
