"use client";
import { useMemo, useState } from "react";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { startOfMonth, type View } from "@/lib/schedule";
import { type Duty } from "@/lib/full-shifts";
import { groupTeam, teamMonth, visibleTeam } from "@/lib/team";
import { MonthBar, type DateProps } from "./board";
import { Payroll } from "./payroll";
import type { Mutate } from "./page";
import { StaffName } from "./ui";
import { MemberDialog } from "./member-dialog";

type Props = DateProps & {
  view: View;
  mutate: Mutate;
  busy: boolean;
  editingShift: boolean;
  payroll: boolean;
  onPayroll: (show: boolean) => void;
  onShift: (s: Duty) => void;
};

export function Team({ view, focus, setFocus, onShift, editingShift, busy, mutate, payroll, onPayroll }: Props) {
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
  const people = visibleTeam(filtered ? pending : members, query, { key: "name", descending: false }, !payroll);
  return (
    <div className="crew">
      <div className={"crew-toolbar" + (payroll ? "" : " directory-toolbar")}>
        <div className="crew-heading">
          <h1>Команда</h1>
          <span aria-live="polite">{people.length}</span>
        </div>
        <div className="crew-tabs view-switch" role="group" aria-label="Раздел команды">
          <button type="button" aria-pressed={!payroll} onClick={() => onPayroll(false)}>
            Сотрудники
          </button>
          <button type="button" aria-pressed={payroll} onClick={() => onPayroll(true)}>
            Зарплаты
          </button>
        </div>
        {payroll && (
          <MonthBar
            focus={startOfMonth(today) === month ? today : focus}
            setFocus={setFocus}
            today={today}
          />
        )}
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
          Без допуска · {pending.length}
          {filtered && <X aria-hidden="true" />}
        </button>
      )}
      {payroll ? (
        <Payroll key={month} {...{ view, month, people, members }} onPerson={(p) => select(p.id)} />
      ) : (
        <section className="crew-directory" aria-label="Сотрудники">
          {groupTeam(people).map(group => (
            <CrewGroup key={group.key + "/" + filtered + "/" + query} group={group} busy={busy} select={select} />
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

function CrewGroup({ group, busy, select }: {
  group: ReturnType<typeof groupTeam>[number];
  busy: boolean;
  select: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const grid = "crew-" + group.key;
  return (
    <section className="crew-group" data-group={group.key} aria-label={group.title}>
      <h2>
        <button type="button" aria-expanded={expanded} aria-controls={grid} onClick={() => setExpanded(!expanded)}>
          {group.title}
          <span>{group.members.length}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </h2>
      <div id={grid} className="crew-grid" hidden={!expanded}>
        {group.members.map(({ person }) => (
          <button type="button" className="crew-tile" key={person.id}
            data-skill={person.skill} data-badge={person.badge}
            aria-label={"Профиль · " + person.name + " · " + person.job}
            aria-haspopup="dialog" disabled={busy} onClick={() => select(person.id)}>
            <StaffName name={person.name} status={person.job} />
          </button>
        ))}
      </div>
    </section>
  );
}
