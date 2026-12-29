"use client";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { duration, shortDay, type View, type Person } from "@/lib/schedule";
import { money, payrollHours, payrollPreview, rateInput, rateDates } from "@/lib/pay";
import { StaffName } from "./ui";
import { compactHours, type TeamMember } from "@/lib/team";

type Props = {
  view: View;
  month: string;
  members: TeamMember[];
  people: TeamMember[];
  onPerson: (p: Person) => void;
};

export function Payroll({ view, month, members, people, onPerson }: Props) {
  const [detail, expand] = useState("");
  const { total, rows } = useMemo(() => payrollPreview(
    members.map((m) => m.person),
    payrollHours(view, month, view.now),
    month,
    new Map(),
  ), [view, members, month]);
  const known = members.length - total.missing;
  return (
    <section className="payroll" aria-label="Зарплаты команды за месяц">
      <div className="pay-summary">
        <div>
          <span>
            {known && total.missing ? "Итого по ставкам" : "Итого за месяц"}
          </span>
          <strong>{known ? money(total.earned) : "–"}</strong>
        </div>
        <div>
          <span>План на месяц</span>
          <strong>{known ? money(total.planPay) : "–"}</strong>
        </div>
        <div>
          <span>Отработано</span>
          <strong>{compactHours(total.actual)}</strong>
        </div>
      </div>
      {total.missing > 0 && (
        <div className="pay-caption">
          <span>{known ? "В суммы входят сотрудники со ставкой" : "Ставка задаётся в карточке сотрудника"}</span>
          <b>Без ставки · {total.missing}</b>
        </div>
      )}
      <table className="pay-table" aria-label="Ставки и заработок">
        <thead>
          <tr>
            <th scope="col">Сотрудник</th>
            <th scope="col">Ставка, ₽/ч</th>
            <th scope="col">Часы по плану</th>
            <th scope="col">Сумма по плану</th>
            <th scope="col">Отработано</th>
            <th scope="col">Заработано</th>
          </tr>
        </thead>
        <tbody>
          {people.map(({ person }) => {
            const { id, name } = person;
            const { pay, time, periods, planPay } = rows.get(id)!;
            const all = time.actual;
            const open = detail === id;
            const toggle = () => expand(open ? "" : id);
            return (
              <Fragment key={id}>
                <tr className="pay-row" data-open={open}>
                  <th scope="row">
                    <button className="profile-link" type="button"
                      aria-label={"Профиль · " + name + " · " + person.job}
                      aria-haspopup="dialog"
                      onClick={() => onPerson(person)}>
                      <StaffName name={name} status={person.job} />
                      <small>{duration(all)}</small>
                    </button>
                  </th>
                  <td>
                    {periods.map(({ key, from, rate }) => (
                      <span className="pay-rate" key={key}>
                        {periods.length > 1 && <span className="rate-start">с {shortDay(from)}</span>}
                        {rateInput(rate) || "–"}
                      </span>
                    ))}
                  </td>
                  <td>{time.plan ? compactHours(time.plan) : "–"}</td>
                  <td>{planPay !== null ? money(planPay) : "–"}</td>
                  <td>{compactHours(all)}</td>
                  <td>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={"Расчёт · " + name}
                      aria-describedby={"sum-" + id}
                      onClick={toggle}
                    >
                      <span id={"sum-" + id}>{pay ? money(pay.earned) : "–"}</span>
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
                        {pay ? (
                          <>
                            <span>
                              {periods.map((p) => (
                                <span className="rate-math" key={p.key}>
                                  {periods.length > 1 ? rateDates(p) + " · " : ""}
                                  {duration(p.time.actual)}
                                  {p.rate !== undefined && " × " + money(p.rate) + "/ч"}
                                </span>
                              ))}
                            </span>
                            <strong>{money(pay.earned)}</strong>
                          </>
                        ) : (
                          <small>Ставка не указана. Нажмите на имя сотрудника, чтобы её задать.</small>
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
    </section>
  );
}
