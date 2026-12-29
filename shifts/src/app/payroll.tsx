"use client";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Pencil } from "lucide-react";
import { duration, fullDay, shortDay, type View } from "@/lib/schedule";
import { type DraftRate, money, payrollHours, payrollPreview, rateInput, rateDates } from "@/lib/pay";
import type { TeamMember } from "@/lib/team";
import type { Mutate } from "./page";

export type RateGuard = { setDirty: (dirty: boolean) => void; canLeave: () => boolean };

type Props = {
  view: View;
  month: string;
  members: TeamMember[];
  people: TeamMember[];
  focusId: string;
  mutate: Mutate;
  busy: boolean;
  rates: RateGuard;
};

function hours(mins: number) {
  return mins % 60 === 30 ? String(mins / 60).replace(".", ",") + " ч" : duration(mins);
}

export function Payroll({ view, month, members, people, focusId, mutate, busy, rates }: Props) {
  const [edits, setEdits] = useState(new Map<string, DraftRate>());
  const [error, setError] = useState("");
  const [detail, expand] = useState("");
  const target = useRef<HTMLInputElement>(null);
  const worked = useMemo(() => payrollHours(view, month, view.now), [view, month]);
  const { total, rows, entries, errors } = payrollPreview(
    members.map((m) => m.person),
    worked,
    month,
    edits,
  );
  const dirty = entries.length > 0 || errors.length > 0;
  const { setDirty } = rates;
  useEffect(() => {
    if (!dirty) return;
    setDirty(true);
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      setDirty(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, setDirty]);
  useLayoutEffect(() => {
    if (!focusId) return;
    const input = target.current;
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center" });
  }, [focusId]);
  function edit(id: string, text: string, saved: number | undefined) {
    setError("");
    setEdits((prev) => {
      const next = new Map(prev);
      if (text === rateInput(saved)) next.delete(id);
      else next.set(id, { text, previous: saved ?? null });
      return next;
    });
  }
  function reset() {
    setEdits(new Map());
    setError("");
  }
  async function save() {
    if (busy || errors.length || !entries.length) return;
    try {
      if (await mutate({ type: "rates", month, entries }, "Ставки сохранены")) reset();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const known = members.length - total.missing;
  const firstChange = entries.map((e) => e.from ?? month).sort()[0] ?? month;
  return (
    <section className="payroll" aria-label="Зарплаты команды за месяц">
      <div className="pay-summary">
        <div>
          <span>
            {dirty ? "Предпросмотр" : known && total.missing ? "Итого по ставкам" : "Итого за месяц"}
          </span>
          <strong>{known ? (total.estimate ? "≈ " : "") + money(total.earned) : "–"}</strong>
        </div>
        <div>
          <span>Подтверждено</span>
          <strong>{known ? money(total.confirmed) : "–"}</strong>
        </div>
        <div>
          <span>На проверке</span>
          <strong>{known ? money(total.pending) : "–"}</strong>
        </div>
      </div>
      <div className="pay-caption">
        <span>
          {!known
            ? "Введите ставки в столбце ₽/ч"
            : total.estimate
              ? "≈ Часть часов пока по графику"
              : "Учтены подтверждённые часы"}
        </span>
        {total.missing > 0 && <b>Без ставки · {total.missing}</b>}
      </div>
      <table className="pay-table" aria-label="Ставки и заработок">
        <thead>
          <tr>
            <th scope="col">Сотрудник</th>
            <th scope="col">
              <span>
                Ставка, ₽/ч <Pencil aria-hidden="true" />
              </span>
            </th>
            <th scope="col">Подтверждено</th>
            <th scope="col">На проверке</th>
            <th scope="col">Отработано</th>
            <th scope="col">Заработано</th>
          </tr>
        </thead>
        <tbody>
          {people.map(({ person: { id, name } }, index) => {
            const { pay, time, periods, planPay } = rows.get(id)!;
            const all = time.actual + time.pending;
            const open = detail === id;
            const toggle = () => expand(open ? "" : id);
            const inputId = "rate-" + id;
            return (
              <Fragment key={id}>
                <tr className="pay-row" data-open={open}>
                  <th scope="row">
                    <label htmlFor={inputId}>
                      {name}
                      <small>{duration(all)}</small>
                    </label>
                  </th>
                  <td>
                    {periods.map(({ key, from, saved, text, issue, changed }, i) => {
                      const suffix = periods.length > 1 ? "с " + shortDay(from) : "";
                      const next = periods[i + 1]?.key ?? people[index + 1]?.person.id;
                      return (
                        <Fragment key={key}>
                          {suffix && <span className="rate-start">{suffix}</span>}
                          <input
                            ref={!i && focusId === id ? target : undefined}
                            type="text"
                            inputMode="decimal"
                            maxLength={10}
                            id={"rate-" + key}
                            enterKeyHint={next ? "next" : "done"}
                            autoComplete="off"
                            disabled={busy}
                            aria-label={("Ставка, ₽/ч · " + name + " " + suffix).trim()}
                            aria-invalid={!!issue}
                            data-changed={changed}
                            value={text}
                            placeholder="–"
                            onChange={(e) => edit(key, e.target.value, saved)}
                            onFocus={(e) => e.target.select()}
                            onBlur={() => {
                              if (!issue && !changed && text !== rateInput(saved))
                                edit(key, rateInput(saved), saved);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") edit(key, rateInput(saved), saved);
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (issue) return;
                                if (next) document.getElementById("rate-" + next)?.focus();
                                else e.currentTarget.blur();
                              }
                            }}
                          />
                        </Fragment>
                      );
                    })}
                  </td>
                  <td>{time.actual ? hours(time.actual) : "–"}</td>
                  <td>{time.pending ? hours(time.pending) : "–"}</td>
                  <td>{hours(all)}</td>
                  <td>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={"Расчёт · " + name}
                      aria-describedby={"sum-" + id}
                      onClick={toggle}
                    >
                      <span id={"sum-" + id}>
                        {pay ? (pay.estimate ? "≈ " : "") + money(pay.earned) : "–"}
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                {open && (
                  <tr className="pay-math">
                    <td colSpan={6}>
                      <div>
                        {(time.plan !== all || (pay && planPay !== pay.earned)) && (
                          <>
                            <span>План на месяц · {duration(time.plan)}</span>
                            <b>{planPay !== null ? money(planPay) : "–"}</b>
                          </>
                        )}
                        <span>Подтверждено · {duration(time.actual)}</span>
                        <b>{pay ? money(pay.confirmed) : "–"}</b>
                        {time.pending > 0 && (
                          <>
                            <span>На проверке · {duration(time.pending)}</span>
                            <b>{pay ? "≈ " + money(pay.pending) : "–"}</b>
                          </>
                        )}
                        {pay ? (
                          <>
                            <span>
                              {periods.map((p) => (
                                <span className="rate-math" key={p.key}>
                                  {periods.length > 1 ? rateDates(p) + " · " : ""}
                                  {duration(p.time.actual + p.time.pending)}
                                  {p.rate !== undefined && " × " + money(p.rate) + "/ч"}
                                </span>
                              ))}
                            </span>
                            <strong>
                              {pay.estimate && "≈ "}
                              {money(pay.earned)}
                            </strong>
                          </>
                        ) : (
                          <small>Укажите ставку за час для расчёта.</small>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {dirty && (
        <div className="save-rates">
          {(errors.length > 0 || error) && <p role="alert">{errors[0] || error}</p>}
          <div>
            <span>
              С {fullDay(firstChange)} {firstChange.slice(0, 4)}
            </span>
            <button type="button" disabled={busy} onClick={reset}>
              Отменить
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => void save()}
              disabled={busy || !!errors.length}
            >
              <Check aria-hidden="true" /> Сохранить{entries.length > 1 ? " · " + entries.length : ""}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
