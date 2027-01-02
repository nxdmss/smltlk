"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import {
  type Person,
  type View,
  dow,
  duration,
  fullDay,
  hoursLabel,
  isMorning,
  locationName,
  monday,
  num,
  startOfMonth,
  weekNames,
} from "@/lib/schedule";
import { type Duty, attendanceLabel, roleChange, roleLabel } from "@/lib/full-shifts";
import { hoursFor } from "@/lib/weekly";
import { employeeMonth, money } from "@/lib/pay";
import { compactHours, type TeamMember } from "@/lib/team";
import { autoSheetColor } from "@/lib/sheet-color";
import type { Mutate } from "./page";
import { sheetPeople } from "@/lib/sheet-people";
import { Profile, type Save } from "./shift-forms";
import { MonthBar, monthDays, type DateProps } from "./board";
import { Modal } from "./ui";

type Props = DateProps & {
  view: View;
  member?: TeamMember;
  onShift: (s: Duty) => void;
  busy: boolean;
  mutate: Mutate;
  close: () => void;
};

const empty: Person = { id: "", name: "", job: "Без статуса", email: "", code: "" };

function MemberMonth({ member, view, focus, setFocus, onShift }: Required<
  Pick<Props, "member" | "view" | "focus" | "setFocus" | "onShift">
>) {
  const month = startOfMonth(focus);
  const today = view.now.slice(0, 10);
  const { pay } = employeeMonth(member.person, view, month, view.now);
  const dates = monthDays(month);
  function slot(s: Duty) {
    const pair = hoursFor(view, monday(s.day), s.shop);
    const phase = s.full ? "whole" : isMorning(s, pair) ? "am" : "pm";
    const role = { mark: s.mark, switchAt: roleChange(s) };
    const correction = attendanceLabel(s);
    const label = [fullDay(s.day), locationName(s.shop), hoursLabel(s), roleLabel(role, true), correction]
      .filter(Boolean).join(" · ");
    return (
      <button key={s.id} type="button" className={"member-duty " + phase}
        aria-label={label} title={label} onClick={() => onShift(s)}>
        <span>
          <b>{locationName(s.shop)}</b>
          {correction && <Pencil aria-hidden="true" />}
        </span>
        {roleLabel(role) && <span>{roleLabel(role).replaceAll(" ", "")}</span>}
        <span className="member-time">{s.start}–{s.end}</span>
      </button>
    );
  }
  return (
    <section className="member-month" aria-label="График сотрудника">
      <MonthBar focus={startOfMonth(today) === month ? today : focus} {...{ setFocus, today }} />
      <dl className="member-totals">
        <div><dt>Смен</dt><dd>{member.count}</dd></div>
        <div><dt>План</dt><dd title={duration(member.plan)}>{compactHours(member.plan)}</dd></div>
        <div><dt>Факт</dt><dd title={duration(member.actual)}>{compactHours(member.actual)}</dd></div>
        <div><dt>Заработано</dt><dd>{pay ? money(pay.earned) : "—"}</dd></div>
      </dl>
      {member.count ? (
        <div className="member-days">
          {weekNames.map((day) => <span key={day}>{day}</span>)}
          {dates.map((day, i) => (
            <div key={day} style={i === 0 ? { gridColumnStart: dow(day) + 1 } : undefined}>
              <time dateTime={day} aria-current={day === today ? "date" : undefined}>{num(day)}</time>
              {member.list.filter((s) => s.day === day).map(slot)}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted team-empty">В этом месяце смен нет</p>
      )}
    </section>
  );
}

export function MemberDialog({ member, view, focus, setFocus, onShift, mutate, busy, close }: Props) {
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const month = startOfMonth(focus);
  const canLeave = () => !busy && (!dirty || window.confirm("Выйти без сохранения изменений профиля?"));
  const save: Save = async (change, message) => {
    setError("");
    try {
      if (await mutate(change, message)) close();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal title={member ? "Профиль" : "Новый сотрудник"} onClose={() => { if (canLeave()) close(); }}>
      <div className={member ? "member-overview" : undefined}>
        <Profile
          key={month}
          p={member?.person ?? empty}
          sheetName={member && sheetPeople(view.people).labels.get(member.person.id)}
          automatic={autoSheetColor(member ? view.people.findIndex((p) => p.id === member.person.id) : view.people.length)}
          {...{ month, save, busy, error, setDirty }}
        />
        {member && (
          <MemberMonth
            {...{ member, view, focus }}
            setFocus={(day) => {
              if (!canLeave()) return;
              setError("");
              setFocus(day);
            }}
            onShift={(shift) => { if (canLeave()) onShift(shift); }}
          />
        )}
      </div>
    </Modal>
  );
}
