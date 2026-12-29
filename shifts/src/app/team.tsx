"use client";
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Pencil, Plus, Search, X } from "lucide-react";
import {
  type Person,
  type View,
  countShifts,
  duration,
  fullDay,
  isMorning,
  locationName,
  monday,
  num,
  shortDay,
  startOfMonth,
  dow,
} from "@/lib/schedule";
import { type Duty, attendanceLabel, roleChange, roleLabel } from "@/lib/full-shifts";
import { hoursFor } from "@/lib/weekly";
import { money, employeeMonth } from "@/lib/pay";
import { teamMonth, visibleTeam, type TeamMember, type TeamSort } from "@/lib/team";
import { StaffName } from "./ui";
import { MonthBar, monthDays, type DateProps } from "./board";
import { Payroll, type RateGuard } from "./payroll";
import type { Mutate } from "./page";

type Props = DateProps & {
  view: View;
  mutate: Mutate;
  busy: boolean;
  rates: RateGuard;
  onPerson: (p: Person) => void;
  addPerson: () => void;
  onShift: (s: Duty) => void;
};

const columns = { name: "Сотрудник", count: "Смен", plan: "План", actual: "Факт" };
function compactHours(mins: number) {
  if (!mins) return <span className="team-none">–</span>;
  return mins % 30
    ? duration(mins).replace(/ (ч|мин)/g, "\u00a0$1")
    : String(mins / 60).replace(".", ",") + " ч";
}
function phase(view: View, s: Duty) {
  return s.full ? "whole" : isMorning(s, hoursFor(view, monday(s.day), s.shop)) ? "am" : "pm";
}

function DayStrip({ list, dates, view }: { list: Duty[]; dates: string[]; view: View }) {
  const slots = new Map<string, Duty[]>();
  for (const shift of list) {
    const parts = slots.get(shift.day) ?? [];
    parts.push(shift);
    slots.set(shift.day, parts);
  }
  return (
    <div className="team-days">
      {dates.map((day) => {
        const dayList = slots.get(day);
        const info = dayList?.map((s) => locationName(s.shop) + " · " + s.start + "–" + s.end).join(" / ");
        return (
          <span
            key={day}
            className={dow(day) === 0 ? "week-start" : ""}
            data-info={fullDay(day) + " · " + (info ?? "Нет смен")}
          >
            {dayList?.map((s) => (
              <i key={s.id} className={phase(view, s)} />
            ))}
          </span>
        );
      })}
    </div>
  );
}

function Details({
  member,
  view,
  focus,
  onShift,
  onRate,
}: Pick<Props, "view" | "focus" | "onShift"> & { member: TeamMember; onRate: () => void }) {
  const { person, list } = member;
  const { pay } = employeeMonth(person, view, focus, view.now);
  return (
    <div className="team-assignments">
      <div className="team-detail-head">
        <div className="team-pay">
          <button type="button" className="edit-rate" onClick={onRate}>
            {!pay ? "Указать ставку" : pay.rate === undefined ? "Ставки" : money(pay.rate) + "/ч"}
          </button>
          {pay && <strong title="Заработано за месяц">{money(pay.earned)}</strong>}
        </div>
      </div>
      {!list.length && <p className="muted">В этом месяце смен нет</p>}
      <div className="team-shifts">
        {list.map((s) => (
          <button type="button" key={s.id} className={phase(view, s)} onClick={() => onShift(s)}>
            <b>
              {shortDay(s.day)}
              {attendanceLabel(s) && <Pencil aria-label={attendanceLabel(s)} />}
            </b>
            <span>{locationName(s.shop)}</span>
            <span>
              {s.start}–{s.end}
            </span>
            <span>{roleLabel({ mark: s.mark, switchAt: roleChange(s) }).replaceAll(" ", "")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Team({ view, focus, setFocus, onPerson, addPerson, onShift, busy, mutate, rates }: Props) {
  // null shows shifts. A person id opens the wage sheet at their rate.
  const [payroll, showPayroll] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [pendingOnly, setPending] = useState(false);
  const [selected, select] = useState("");
  const directory = useRef<HTMLDivElement>(null);
  const activeRow = useRef<HTMLTableRowElement>(null);
  useLayoutEffect(() => {
    if (selected) activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const [sort, setSort] = useState<TeamSort>({ key: "name", descending: false });
  const month = startOfMonth(focus),
    today = view.now.slice(0, 10);
  const dates = useMemo(() => monthDays(month), [month]);
  const members = useMemo(() => teamMonth(view, month, view.now), [view, month]);
  const pending = members.filter(({ person }) => !person.skill);
  const filtered = pendingOnly && !!pending.length;
  const people = visibleTeam(filtered ? pending : members, query,
    payroll === null ? sort : { key: "name", descending: false });
  const changeQuery = (q: string) => {
    setQuery(q);
    select("");
  };
  const sortHeader = (key: keyof typeof columns) => {
    const active = sort.key === key;
    const Icon = sort.descending ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        className={"column-" + key}
        aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
      >
        <button
          type="button"
          onClick={() => {
            setSort({ key, descending: active ? !sort.descending : key !== "name" });
            select("");
            if (directory.current && directory.current.getBoundingClientRect().top < 0) {
              directory.current.scrollIntoView({ block: "start" });
            }
          }}
        >
          {columns[key]}
          {active && <Icon aria-hidden="true" />}
        </button>
      </th>
    );
  };
  return (
    <div className="crew" ref={directory}>
      <div className="crew-toolbar">
        <div className="crew-heading">
          <h1>Команда</h1>
          <span aria-live="polite">{people.length}</span>
        </div>
        <MonthBar
          focus={startOfMonth(today) === month ? today : focus}
          setFocus={(d) => {
            if (rates.canLeave()) {
              if (payroll !== null) showPayroll("");
              setFocus(d);
            }
          }}
          today={today}
        />
        <div className="crew-tabs view-switch" role="group" aria-label="Раздел команды">
          <button
            type="button"
            aria-pressed={payroll === null}
            onClick={() => {
              if (payroll !== null && rates.canLeave()) showPayroll(null);
            }}
          >
            Смены
          </button>
          <button
            type="button"
            aria-pressed={payroll !== null}
            onClick={() => {
              if (payroll === null) {
                select("");
                showPayroll("");
              }
            }}
          >
            Зарплаты
          </button>
        </div>
        <div className="search">
          <Search aria-hidden="true" />
          <input
            aria-label="Поиск по имени или статусу"
            placeholder="Поиск"
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") changeQuery("");
            }}
          />
          {query && (
            <button type="button" aria-label="Сбросить поиск" onClick={() => changeQuery("")}>
              <X />
            </button>
          )}
        </div>
        <button
          className="primary"
          type="button"
          onClick={addPerson}
          aria-label="Добавить сотрудника"
          title="Добавить сотрудника"
        >
          <Plus />
          <span>Сотрудник</span>
        </button>
      </div>
      {pending.length > 0 && (
        <button className="pending-staff" type="button" aria-pressed={filtered}
          onClick={() => { setPending(!filtered); changeQuery(""); }}>
          Без статуса · {pending.length}
          {filtered && <X aria-hidden="true" />}
        </button>
      )}
      {payroll !== null ? (
        <Payroll key={month} {...{ view, month, people, members, mutate, busy, rates, onPerson }} focusId={payroll} />
      ) : (
        <table className="team-list" aria-label="Смены и часы сотрудников за месяц">
          <thead>
            <tr>
              {sortHeader("name")}
              {sortHeader("count")}
              {sortHeader("plan")}
              {sortHeader("actual")}
              <th className="team-month" scope="col" aria-label="Дни месяца">
                <div className="team-days">
                  {dates.map((day) => (
                    <span
                      key={day}
                      className={dow(day) === 0 ? "week-start" : ""}
                      aria-current={day === today ? "date" : undefined}
                    >
                      {num(day)}
                    </span>
                  ))}
                </div>
              </th>
              <th className="team-chevron" aria-label="Подробности" />
            </tr>
          </thead>
          <tbody>
            {people.map((member) => {
              const { person: p, count, plan, actual, list } = member;
              const active = selected === p.id;
              return (
                <Fragment key={p.id}>
                  <tr
                    className="team-row"
                    ref={active ? activeRow : null}
                    data-active={active}
                    onClick={() => select(active ? "" : p.id)}
                  >
                    <th scope="row">
                      <button
                        type="button"
                        className="profile-link"
                        aria-label={"Профиль · " + p.name + " · " + p.job}
                        onClick={(e) => { e.stopPropagation(); onPerson(p); }}
                      >
                        <StaffName name={p.name} status={p.job} />
                      </button>
                    </th>
                    <td title={countShifts(count)}>{count}</td>
                    <td className="team-planned" title={duration(plan)}>
                      {compactHours(plan)}
                    </td>
                    <td title={actual ? duration(actual) : "Нет отработанных часов"}>
                      {compactHours(actual)}
                    </td>
                    <td className="team-month" aria-hidden="true">
                      <DayStrip {...{ list, dates, view }} />
                    </td>
                    <td className="team-chevron">
                      <button type="button" aria-label={"Смены · " + p.name + " · " + p.job}
                        aria-expanded={active} aria-controls={active ? "team-details" : undefined}>
                        <ChevronRight aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                  {active && (
                    <tr id="team-details">
                      <td colSpan={6}>
                        <Details
                          {...{ member, view, focus, onShift }}
                          onRate={() => {
                            select("");
                            showPayroll(p.id);
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      {!people.length && (
        <p className="muted team-empty" role="status">
          {query ? "Сотрудник не найден" : "В команде пока нет сотрудников"}
        </p>
      )}
    </div>
  );
}
