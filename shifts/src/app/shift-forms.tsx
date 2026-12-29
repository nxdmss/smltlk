"use client";
import { useState, type ReactNode } from "react";
import { Check, Trash2, ChevronDown } from "lucide-react";
import {
  type Hours,
  type Shift,
  type Change,
  type View,
  type Person,
  shops,
  dow,
  monday,
  fullDay,
  hoursLabel,
  hourError,
  overlap,
  endStamp,
  planned,
  days,
  startOfMonth,
  monthTitle,
  num,
  weekNames,
  range,
  stationOptions,
  station,
  conflictMessage,
  minutes,
  duration,
} from "@/lib/schedule";
import { readRate, hourlyRate, rateInput } from "@/lib/pay";
import { hoursFor } from "@/lib/weekly";
import { Message, Row, Phase } from "./ui";

export type Save = (c: Change, message: string) => Promise<void>;
export function Select({
  children,
  value,
  onChange,
  label,
}: {
  children: ReactNode;
  value: string;
  onChange: (s: string) => void;
  label: string;
}) {
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <ChevronDown />
    </div>
  );
}
function TimeField({
  label,
  value,
  onInput,
}: {
  label: string;
  value: string;
  onInput: (t: string) => void;
}) {
  function format(raw: string, finish = false) {
    const digits = raw.replace(/[^0-9]/g, "").slice(0, 4);
    if (!digits) return "";
    if (digits.length === 4) return digits.slice(0, 2) + ":" + digits.slice(2);
    if (finish) {
      if (/^\d{1,2}:\d{1,2}$/.test(raw)) {
        const [h, m] = raw.split(":");
        return h.padStart(2, "0") + ":" + m.padStart(2, "0");
      }
      if (digits.length <= 2) return digits.padStart(2, "0") + ":00";
      return "0" + digits[0] + ":" + digits.slice(1);
    }
    return raw.replace(/[^0-9:]/g, "").slice(0, 5);
  }
  return (
    <label>
      {label}
      <input
        type="text"
        placeholder="ЧЧ:ММ"
        inputMode="numeric"
        required
        autoComplete="off"
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onInput(format(e.target.value))}
        onBlur={(e) => onInput(format(e.target.value, true))}
      />
    </label>
  );
}
export function TimeFields({ value, onChange }: { value: Hours; onChange: (t: Hours) => void }) {
  return (
    <div className="pair">
      <TimeField
        label="Начало"
        value={value.start}
        onInput={(start) => onChange({ start, end: value.end })}
      />
      <TimeField label="Конец" value={value.end} onInput={(end) => onChange({ start: value.start, end })} />
    </div>
  );
}
type FormProps = { save: Save; busy: boolean; error: string };
export function Edit({
  monthLimit,
  s,
  view,
  w,
  save,
  busy,
  error,
}: FormProps & { s: Shift; view: View; w: string; monthLimit?: string }) {
  const presets = (i: number) => hoursFor(view, w, i);
  const [item, setItem] = useState({ ...s }),
    [deleting, setDeleting] = useState(false);
  const eligible = endStamp(s) <= view.now && view.live.some((x) => x.id === s.id);
  const [fact, setFact] = useState(!!s.actual || eligible),
    [actual, setActual] = useState<Hours>(s.actual || { start: s.start, end: s.end });
  const draft = !!view.drafts[w],
    person = view.people.find((p) => p.id === s.who)!;
  const clash = planned(view, w).find(
    (b) => overlap(item, b) || (b.actual && overlap(item, { ...b, ...b.actual })),
  );
  const warning = hourError(item) || (clash ? conflictMessage(clash) : "");
  const actualError = hourError(actual);
  if (deleting)
    return (
      <>
        <p className="soft">
          {person.name} · {fullDay(s.day)}, {hoursLabel(s)}
        </p>
        <p>Убрать смену из графика? Сотрудник увидит изменения после публикации.</p>
        <Message error={error} />
        <div className="form-actions">
          <button className="secondary" onClick={() => setDeleting(false)}>
            Назад
          </button>
          <button
            className="danger"
            disabled={busy}
            onClick={() => void save({ type: "delete", id: s.id, week: w }, "Смена убрана из черновика")}
          >
            Удалить
          </button>
        </div>
      </>
    );
  return (
    <>
      {eligible && !s.actual && (
        <div className="segments form-toggle">
          <button className={!fact ? "active" : ""} onClick={() => setFact(false)}>
            По графику
          </button>
          <button className={fact ? "active" : ""} onClick={() => setFact(true)}>
            Фактические часы
          </button>
        </div>
      )}
      {fact ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save({ type: "confirm", id: s.id, hours: actual }, "Часы подтверждены");
          }}
        >
          <div className="detail-head">
            <Phase s={s} pair={view.patterns?.[w]?.[s.shop]} />
            <div>
              <h3>{person.name}</h3>
              <span>
                {fullDay(s.day)}, {hoursLabel(s)}
              </span>
            </div>
          </div>
          {s.note && <p className="note">{s.note}</p>}
          {draft ? (
            <p className="soft">Чтобы изменить часы, опубликуйте или отмените правки этой недели.</p>
          ) : (
            <>
              <TimeFields value={actual} onChange={setActual} />
              {!actualError && <Row label="Отработано">{duration(minutes(actual))}</Row>}
              <Message error={actualError || error} />
              <button className="primary full" disabled={!!actualError || busy}>
                <Check />
                Подтвердить часы
              </button>
              {s.actual && (
                <button
                  type="button"
                  className="secondary full"
                  disabled={busy}
                  onClick={() => void save({ type: "confirm", id: s.id, hours: null }, "Подтверждение снято")}
                >
                  Снять подтверждение
                </button>
              )}
            </>
          )}
        </form>
      ) : s.actual ? (
        <div>
          <p className="soft">
            {person.name} · {fullDay(s.day)}, {hoursLabel(s)}
          </p>
          <p className="note">
            Часы уже подтверждены. Чтобы редактировать график, снимите подтверждение во вкладке «Фактические
            часы».
          </p>
        </div>
      ) : (
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!warning)
              void save({ type: "save", item, week: w, dates: [item.day] }, "Сохранено в черновик");
          }}
        >
          <div className="field">
            Сотрудник
            <Select label="Сотрудник" value={item.who} onChange={(who) => setItem({ ...item, who })}>
              {view.people
                .filter((p) => !p.archived || p.id === s.who)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </div>
          <div className="field">
            <div className="spread">
              <span>День смены</span>
              <small>{monthLimit ? monthTitle(monthLimit) : range(w, true)}</small>
            </div>
            <div className="pick-days light-days">
              {days(w)
                .filter((d) => !monthLimit || startOfMonth(d) === monthLimit)
                .map((day) => (
                  <button
                    type="button"
                    key={day}
                    aria-pressed={item.day === day}
                    onClick={() => setItem({ ...item, day })}
                  >
                    {weekNames[dow(day)]}
                    <b>{num(day)}</b>
                  </button>
                ))}
            </div>
          </div>
          <div className="field">
            Точка
            <Select
              label="Точка"
              value={String(item.shop)}
              onChange={(v) => {
                const p = presets(item.shop).findIndex((t) => t.start === item.start && t.end === item.end);
                setItem({
                  ...item,
                  shop: +v,
                  ...(p >= 0 ? presets(+v)[p] : {}),
                });
              }}
            >
              {shops.map((b, i) => (
                <option key={b.id} value={i}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="field">
            Позиция
            <Select value={item.mark || ""} label="Позиция" onChange={(mark) => setItem({ ...item, mark })}>
              {stationOptions.map((v) => (
                <option key={v} value={v}>
                  {station(v)}
                </option>
              ))}
            </Select>
          </div>
          <TimeFields value={item} onChange={(t) => setItem({ ...item, ...t })} />
          <label>
            Комментарий
            <input
              placeholder="Необязательно"
              maxLength={180}
              value={item.note}
              onChange={(e) => setItem({ ...item, note: e.target.value })}
            />
          </label>
          <Message error={warning || error} />
          <div className="form-actions">
            <button
              type="button"
              className="icon remove"
              aria-label="Удалить смену"
              onClick={() => setDeleting(true)}
            >
              <Trash2 />
            </button>
            <button className="primary grow" disabled={!!warning || busy}>
              Сохранить в черновик
              {!warning ? " · " + duration(minutes(item)) : ""}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
export function Profile({ p, focus, save, busy, error }: FormProps & { p: Person; focus: string }) {
  const week = monday(focus),
    month = startOfMonth(focus);
  const from = month > week && p.rates?.[month] !== undefined ? month : week;
  const previous = hourlyRate(p, from);
  const [field, setField] = useState(rateInput(previous));
  const value = readRate(field);
  const invalid = (field !== "" || previous !== undefined) && !value;
  const [person, set] = useState({ ...p });
  return (
    <form
      className="edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        const rate =
          value && value !== previous
            ? { ...(from === week ? { week } : { month }), amount: value }
            : undefined;
        void save({ type: "person", person, rate }, "Сотрудник сохранён");
      }}
    >
      <label>
        Имя
        <input
          required
          minLength={2}
          maxLength={52}
          value={person.name}
          onChange={(e) => set({ ...person, name: e.target.value })}
        />
      </label>
      <label>
        Должность
        <input
          required
          maxLength={36}
          value={person.job}
          onChange={(e) => set({ ...person, job: e.target.value })}
        />
      </label>
      <label>
        Ставка, ₽/ч
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          placeholder="Не указана"
          value={field}
          onChange={(e) => setField(e.target.value)}
        />
        <small>
          Новая ставка действует с {fullDay(from)} {from.slice(0, 4)}.
        </small>
      </label>
      <label>
        {p.hasPin ? "Новый код" : "Код сотрудника"}
        <input
          required={!p.id}
          type="password"
          autoComplete="new-password"
          pattern="[0-9]{3}"
          inputMode="numeric"
          placeholder={p.hasPin ? "Оставить прежний" : p.id ? "Без кода вход отключён" : "Три цифры"}
          value={person.code}
          maxLength={3}
          onChange={(e) => set({ ...person, code: e.target.value.replace(/[^0-9]/g, "") })}
        />
      </label>
      <Message error={invalid ? "Укажите положительную ставку, до двух знаков после запятой." : error} />
      <button className="primary" disabled={busy || invalid}>
        Сохранить
      </button>
    </form>
  );
}
