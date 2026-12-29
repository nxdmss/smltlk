"use client";
import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { startOfMonth, type View } from "@/lib/schedule";
import { type Duty } from "@/lib/full-shifts";
import { teamMonth, visibleTeam } from "@/lib/team";
import { MonthBar, type DateProps } from "./board";
import { Payroll, type RateGuard } from "./payroll";
import type { Mutate } from "./page";
import { StaffName } from "./ui";
import { MemberDialog } from "./member-dialog";

type Props = DateProps & {
  view: View;
  mutate: Mutate;
  busy: boolean;
  rates: RateGuard;
  editingShift: boolean;
  onShift: (s: Duty) => void;
};

export function Team({ view, focus, setFocus, onShift, editingShift, busy, mutate, rates }: Props) {
  const [payroll, showPayroll] = useState(false);
  const [query, setQuery] = useState("");
  const [pendingOnly, setPending] = useState(false);
  // Keep the account selected while the shift editor is open. Always resolve
  // by ID from the latest view when returning, including after a replacement.
  const [selected, select] = useState<string | null>(null);
  const month = startOfMonth(focus);
  const today = view.now.slice(0, 10);
  const members = useMemo(() => teamMonth(view, month, view.now), [view, month]);
  const active = members.find(({ person }) => person.id === selected);
  const pending = members.filter(({ person }) => !person.skill);
  const filtered = pendingOnly && !!pending.length;
  const people = visibleTeam(filtered ? pending : members, query, { key: "name", descending: false });
  return (
    <div className="crew">
      <div className={"crew-toolbar" + (payroll ? "" : " directory-toolbar")}>
        <div className="crew-heading">
          <h1>Команда</h1>
          <span aria-live="polite">{people.length}</span>
        </div>
        {payroll && (
          <MonthBar
            focus={startOfMonth(today) === month ? today : focus}
            setFocus={(d) => { if (rates.canLeave()) setFocus(d); }}
            today={today}
          />
        )}
        <div className="crew-tabs view-switch" role="group" aria-label="Раздел команды">
          <button type="button" aria-pressed={!payroll} onClick={() => {
            if (payroll && rates.canLeave()) showPayroll(false);
          }}>
            Сотрудники
          </button>
          <button type="button" aria-pressed={payroll} onClick={() => showPayroll(true)}>
            Зарплаты
          </button>
        </div>
        <div className="search">
          <Search aria-hidden="true" />
          <input
            aria-label="Поиск по имени или статусу"
            placeholder="Поиск"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
          />
          {query && (
            <button type="button" aria-label="Сбросить поиск" onClick={() => setQuery("")}>
              <X />
            </button>
          )}
        </div>
        <button
          className="primary"
          type="button"
          disabled={busy}
          onClick={() => select("")}
          aria-label="Добавить сотрудника"
          title="Добавить сотрудника"
        >
          <Plus />
          <span>Сотрудник</span>
        </button>
      </div>
      {pending.length > 0 && (
        <button className="pending-staff" type="button" aria-pressed={filtered}
          onClick={() => { setPending(!filtered); setQuery(""); }}>
          Без статуса · {pending.length}
          {filtered && <X aria-hidden="true" />}
        </button>
      )}
      {payroll ? (
        <Payroll key={month} {...{ view, month, people, members, mutate, busy, rates }}
          onPerson={(p) => select(p.id)} />
      ) : (
        <section className="crew-grid" aria-label="Сотрудники">
          {people.map(({ person }) => (
            <button
              type="button"
              className="crew-tile"
              key={person.id}
              data-skill={person.skill}
              aria-label={"Профиль · " + person.name + " · " + person.job}
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => select(person.id)}
            >
              <StaffName name={person.name} status={person.job} />
            </button>
          ))}
        </section>
      )}
      {!people.length && (
        <p className="muted team-empty" role="status">
          {query ? "Сотрудник не найден" : "В команде пока нет сотрудников"}
        </p>
      )}
      {!editingShift && (active || selected === "") && (
        <MemberDialog
          key={selected}
          member={active}
          {...{ view, focus, setFocus, busy, mutate, onShift }}
          close={() => select(null)}
        />
      )}
    </div>
  );
}
