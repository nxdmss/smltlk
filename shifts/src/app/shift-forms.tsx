"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Trash2, ChevronDown } from "lucide-react";
import {
  type Hours,
  type Shift,
  type Change,
  type View,
  type Person,
  type PlanPreference,
  shops,
  dow,
  fullDay,
  hoursLabel,
  hourError,
  overlap,
  endStamp,
  locationName,
  different,
  hasCorrection,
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
import { canStaff, assignmentError, sameAssignment, skillNames, staffStatus } from "@/lib/skills";
import { type DraftRate, payrollPreview, rateDates } from "@/lib/pay";
import { getStaffCode, issuePassword } from "./api";
import { PasswordDialog } from "./password-dialog";
import { hoursFor, sameHours } from "@/lib/weekly";
import { Message, Row, Phase } from "./ui";
import { SheetColor } from "./sheet-color";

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
  const eligible =
    endStamp(s) <= view.now &&
    view.published.includes(w) &&
    view.live.some((x) => x.id === s.id && !different(s, x));
  const corrected = hasCorrection(s);
  const [fact, setFact] = useState(eligible);
  const [absent, setAbsent] = useState(!!s.absent);
  const [actual, setActual] = useState<Hours>(s.actual ?? { start: s.start, end: s.end });
  const changed = absent !== !!s.absent || (!absent && !sameHours(actual, s.actual ?? s));
  const person = view.people.find((p) => p.id === s.who)!;
  const clash = planned(view, w).find(
    (b) => overlap(item, b) || (b.actual && overlap(item, { ...b, ...b.actual })),
  );
  const chosen = view.people.find((p) => p.id === item.who);
  const allowed = canStaff(chosen, item.mark) || endStamp(item) <= view.now ||
    view.live.some((prev) => sameAssignment(prev, item));
  const warning = hourError(item) || (clash ? conflictMessage(clash) : "") ||
    (!allowed ? assignmentError(chosen) : "");
  const actualError = absent
    ? ""
    : hourError(actual) ||
      (endStamp({ ...s, ...actual }) > view.now ? "Укажите уже отработанное время." : "");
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
      {eligible && !corrected && (
        <div className="segments form-toggle">
          <button className={fact ? "active" : ""} onClick={() => setFact(true)}>
            Часы
          </button>
          <button className={!fact ? "active" : ""} onClick={() => setFact(false)}>
            График
          </button>
        </div>
      )}
      {fact ? (
        <form
          className="attendance"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !changed || actualError) return;
            const hours = absent ? "absent" : sameHours(actual, s) ? null : actual;
            void save(
              { type: "confirm", id: s.id, hours },
              absent ? "Отмечен невыход" : hours ? "Часы изменены" : "Часы по графику",
            );
          }}
        >
          <div className="detail-head">
            <Phase s={s} pair={view.patterns?.[w]?.[s.shop]} />
            <div>
              <h3>
                {person.name} · {locationName(s.shop)}
              </h3>
              <span>
                {fullDay(s.day)} · {hoursLabel(s)}
              </span>
            </div>
          </div>
          {s.note && <p className="note">{s.note}</p>}
          {!absent && <TimeFields value={actual} onChange={setActual} />}
          <div className="attendance-line">
            <label>
              <input
                type="checkbox"
                checked={absent}
                disabled={busy}
                onChange={(e) => setAbsent(e.target.checked)}
              />
              Невыход
            </label>
            {!actualError && <strong>{absent ? "0 ч" : duration(minutes(actual))}</strong>}
          </div>
          <Message error={actualError || error} />
          <button type="submit" className="primary full" disabled={!changed || !!actualError || busy}>
            Сохранить
          </button>
          {corrected && (
            <button
              type="button"
              className="secondary full"
              disabled={busy}
              onClick={() => void save({ type: "confirm", id: s.id, hours: null }, "Часы по графику")}
            >
              Вернуть по графику
            </button>
          )}
        </form>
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
                  <option key={p.id} value={p.id}
                    disabled={p.id !== s.who && endStamp(item) > view.now && !canStaff(p, item.mark)}>
                    {p.name} · {p.job}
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
const priorities = {
  prefer: ["Желательно", "Из нескольких подходящих смен расчёт предпочтёт эту точку."],
  primary: ["Основная", "В первую очередь здесь. При нехватке людей возможна подмена на другой точке."],
  only: ["Только здесь", "Расчёт не поставит сотрудника на другую точку даже при нехватке людей."],
};

function ProfileLocation({ value = {}, onChange }: {
  value?: PlanPreference;
  onChange: (value: PlanPreference) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { shop, priority, onRequest } = value;
  const summary = [priority && priorities[priority][0], onRequest && "По датам"].filter(Boolean).join(" · ");
  return (
    <div className="field profile-location">
      <div className="location-heading">
        <span>Точка для расчёта</span>
        <button type="button" className="location-more" aria-expanded={expanded}
          aria-label="Правила назначения смен" onClick={() => setExpanded(!expanded)}>
          {summary || "Правила"} <ChevronDown />
        </button>
      </div>
      <div className="location-choices" role="group" aria-label="Точка для расчёта">
        <button type="button" aria-pressed={shop === undefined}
          onClick={() => onChange(onRequest ? { onRequest } : {})}>Любая</button>
        {shops.map((place, index) => (
          <button type="button" key={place.id} aria-pressed={shop === index}
            onClick={() => onChange({ ...value, shop: index, priority: priority ?? "primary" })}>
            {place.name}
          </button>
        ))}
      </div>
      {expanded && <div className="location-rules">
        {priority && <>
          <div className="location-choices" role="group" aria-label="Приоритет точки">
            {(["prefer", "primary", "only"] as const).map(key => (
              <button type="button" key={key} aria-pressed={priority === key}
                onClick={() => onChange({ ...value, priority: key })}>{priorities[key][0]}</button>
            ))}
          </div>
          <p>{priorities[priority][1]}</p>
        </>}
        <label>
          <input type="checkbox" checked={!!onRequest}
            onChange={e => onChange({ ...value, onRequest: e.target.checked || undefined })} />
          Только по указанным датам
        </label>
        {onRequest && <p>Вне цикла 3/1. Для выхода укажите имя, смену и дату в «Пожеланиях».</p>}
      </div>}
    </div>
  );
}

export function Profile({ p, automatic, month, save, busy, error, setDirty }: FormProps & {
  p: Person;
  automatic: string;
  month: string;
  setDirty: (changed: boolean) => void;
}) {
  const [edits, setEdits] = useState(new Map<string, DraftRate>());
  const { rows, entries, errors } = payrollPreview([p], new Map(), month, edits);
  const { periods } = rows.get(p.id)!;
  const [person, set] = useState({ ...p });
  const [savedCode, setSavedCode] = useState<string | null | undefined>(p.hasPin ? undefined : null);
  const [issued, setIssued] = useState<boolean>();
  const [issuedPassword, setIssuedPassword] = useState("");
  const [manual, setManual] = useState(false);
  const [savedPassword, setSavedPassword] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [accessError, setAccessError] = useState("");
  async function generate() {
    if (issuing || !p.hasPin || changed) return;
    if (issued && !window.confirm("Заменить пароль? Все устройства сотрудника выйдут из аккаунта.")) return;
    setIssuing(true);
    setSavedPassword(false);
    setAccessError("");
    setIssuedPassword("");
    try {
      const result = await issuePassword(p.id);
      setIssuedPassword(result.password);
      setIssued(true);
    } catch {
      setAccessError("Не удалось получить пароль. Откройте карточку заново.");
    } finally {
      setIssuing(false);
    }
  }
  const [codeError, setCodeError] = useState(false);
  const [typed, setTyped] = useState<string>();
  useEffect(() => {
    setIssuedPassword("");
    setManual(false);
    setSavedPassword(false);
    setIssued(undefined);
    setAccessError("");
    if (!p.hasPin) return;
    let active = true;
    getStaffCode(p.id).then(
      ({ code, issued }) => { if (active) { setSavedCode(code); setIssued(issued); } },
      () => { if (active) setCodeError(true); },
    );
    return () => { active = false; };
  }, [p.id, p.hasPin]);
  const code = typed ?? savedCode ?? "";
  const codeChanged = code !== (savedCode ?? "");
  const invalid = ((!p.id || codeChanged) && code.length !== 3) || !!errors.length;
  const placeholder = codeError ? "Нет связи"
    : savedCode === undefined ? "Загрузка…"
    : p.hasPin ? "Задан ранее" : "Три цифры";
  const preferenceChanged = person.planPreference?.shop !== p.planPreference?.shop ||
    person.planPreference?.priority !== p.planPreference?.priority ||
    person.planPreference?.onRequest !== p.planPreference?.onRequest;
  const badgeChanged = (person.badge ?? "") !== (p.badge ?? "");
  const changed = preferenceChanged || badgeChanged || person.name.trim() !== p.name || person.skill !== p.skill ||
    (person.sheetColor || "") !== (p.sheetColor || "") || codeChanged || !!entries.length || !!errors.length;
  useEffect(() => setDirty(changed), [changed, setDirty]);
  return (
    <>
    <form
      className="edit-form profile-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid || (!person.id && !person.skill) || !changed) return;
        const rate = !entries.length ? undefined :
          periods.length === 1 ? { month, amount: entries[0].amount } : { month, entries };
        void save(
          { type: "person", person: { ...person, code: codeChanged ? code : "" }, rate },
          "Сотрудник сохранён",
        );
      }}
    >
      <div className="profile-identity">
        <label className="profile-name">
          Имя
          <input
            required
            minLength={2}
            maxLength={52}
            value={person.name}
            onChange={(e) => set({ ...person, name: e.target.value })}
          />
          {p.priorName && <small>Раньше в графике · {p.priorName}</small>}
        </label>
        <SheetColor
          automatic={automatic}
          value={person.sheetColor}
          name={person.name}
          status={person.skill === p.skill && !badgeChanged ? p.job : staffStatus(person)}
          onChange={(sheetColor) => set({ ...person, sheetColor })}
        />
      </div>
      <div className="field">
        <div className="location-heading">
          <span>Статус</span>
          <label className="location-more profile-badge">
            {person.badge === "management" ? "УК · Управление" : person.badge === "senior" ? "Старший бариста" : "Без отметки"}
            <ChevronDown />
            <select aria-label="Отметка в профиле" value={person.badge ?? ""} disabled={busy}
              onChange={e => set({ ...person, badge: e.target.value as Person["badge"] })}>
              <option value="">Без отметки</option>
              {person.skill === "barista" && <option value="senior">Старший бариста</option>}
              <option value="management">УК · Управление</option>
            </select>
          </label>
        </div>
        <div className="skill-switch" role="group" aria-label="Статус">
          {(["cashier", "barista"] as const).map((skill) => (
            <button
              type="button"
              key={skill}
              aria-pressed={person.skill === skill}
              onClick={() => set({ ...person, skill, badge: skill === "cashier" && person.badge === "senior" ? "" : person.badge })}
            >
              <b>{skillNames[skill]}</b>
              <span>{skill === "cashier" ? "Только касса" : "Касса и эспрессо"}</span>
            </button>
          ))}
        </div>
      </div>
      {person.badge === "management" ? (
        <div className="management-note"><b>УК</b> Только ручные назначения. Авторасчёт пропускает сотрудника.</div>
      ) : (
        <ProfileLocation value={person.planPreference} onChange={planPreference => set({ ...person, planPreference })} />
      )}
      <div className="profile-rate">
        {periods.map(({ key, saved, text, from, last, issue, changed }) => (
          <label key={key}>
            {periods.length > 1 ? rateDates({ from, last }) + " · ₽/ч" : "Ставка, ₽/ч"}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              maxLength={10}
              placeholder="Не указана"
              value={text}
              aria-invalid={!!issue}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setEdits(new Map(edits).set(key, {
                text: e.target.value, previous: saved ?? null,
              }))}
            />
            {periods.length === 1 && changed && !issue && (
              <small>С {fullDay(month)} {month.slice(0, 4)}</small>
            )}
          </label>
        ))}
      </div>
      <label className="profile-code">
        Код входа
        <input
          required={!p.id || !!savedCode}
          type="text"
          autoComplete="off"
          spellCheck={false}
          pattern="[0-9]{3}"
          inputMode="numeric"
          disabled={savedCode === undefined || busy}
          placeholder={placeholder}
          value={code}
          maxLength={3}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => { if (!code && savedCode) setTyped(undefined); }}
          onChange={(e) => setTyped(e.target.value.replace(/[^0-9]/g, ""))}
        />
        {p.id && !p.hasPin && !code && <small>Вход отключён</small>}
      </label>
      {p.hasPin && savedCode === null && !code && (
        <small className="code-note">Введите прежний код один раз или задайте новый.</small>
      )}
      {issued !== undefined && p.hasPin && <div className="access-issue">
        {issuedPassword ? <>
          <label>Личный пароль
            <input value={issuedPassword} readOnly autoComplete="off" spellCheck={false}
              onFocus={e => e.currentTarget.select()} />
          </label>
          <small>Передайте сотруднику лично. После закрытия пароль исчезнет.</small>
          <button type="button" className="secondary" onClick={() => setIssuedPassword("")}>Скрыть</button>
        </> : <>
          <strong>Пароль сотрудника</strong>
          <div className="password-actions">
            <button type="button" className="primary" disabled={busy || changed || issuing}
              onClick={() => { setManual(true); setAccessError(""); }}>Задать вручную</button>
            <button type="button" className="secondary" disabled={busy || changed || issuing}
              onClick={() => void generate()}>{issuing ? "Готовим…" : "Сгенерировать"}</button>
          </div>
          <small role="status">{changed ? "Сначала сохраните изменения." : savedPassword
            ? "Пароль сохранён. Код входа не изменился." : issued
            ? "Замена завершит все сеансы сотрудника." : "Без пароля войти нельзя."}</small>
        </>}
        {accessError && <small role="alert" className="access-error">{accessError}</small>}
      </div>}
      <Message error={periods.find((period) => period.issue)?.issue || errors[0] || error ||
        (codeError ? "Код не загрузился. Откройте карточку ещё раз." : "")} />
      {(!p.id || changed) && (
        <button className="primary" disabled={busy || invalid || !changed || (!person.id && !person.skill)}>
          Сохранить
        </button>
      )}
    </form>
    {manual && <PasswordDialog staff={p} onClose={() => setManual(false)}
      onSaved={() => { setManual(false); setIssued(true); setSavedPassword(true); }} />}
    </>
  );
}
