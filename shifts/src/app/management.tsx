"use client";
import type { Shortcut } from "./navigation";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  Check,
  Clock3,
  ChevronRight,
  Copy,
  Ellipsis,
  CalendarDays,
  Undo2,
  Pencil,
  Trash2,
  CalendarCheck2,
  Calculator,
  FileInput,
  UserRoundSearch,
} from "lucide-react";
import {
  type View,
  type Shift,
  startOfMonth,
  stepMonth,
  monthTitle,
  add,
  monday,
  planned,
  within,
  range,
  shops,
  changes,
  fullDay,
  locationName,
  shortDay,
  endStamp,
  hasCorrection,
  hoursLabel,
  station,
} from "@/lib/schedule";
import { type Duty } from "@/lib/full-shifts";
import { patternChanges } from "@/lib/weekly";
import { Arrows, Modal, Message } from "./ui";
import { Edit, type Save } from "./shift-forms";
import { SheetImport } from "./sheet-import";
import { AutoPlan } from "./auto-plan";
import { Team } from "./team";
import { Assignee, WeekTime, WeekJump } from "./week-tools";
import { MonthSheet, ViewSwitch, useTableView } from "./month-sheet";
import { editedDates } from "@/lib/month-grid";
import { publicationVacancies } from "@/lib/publication";
import { PublishReminder } from "./publish-reminder";
import { WeekGrid } from "./week-grid";
import { BranchPicker } from "./board";
import type { Mutate } from "./page";

type Props = {
  view: View;
  focus: string;
  setFocus: (d: string) => void;
  mutate: Mutate;
  busy: boolean;
  team: boolean;
  shortcut?: Shortcut;
  payroll: boolean;
  onPayroll: (show: boolean) => void;
};
type Popup =
  | { type: "full"; s: Duty; parts: [Shift, Shift] }
  | { type: "pick" | "shift"; s: Shift }
  | { type: "cover"; s: Duty }
  | { type: "hours"; shop: number }
  | { type: "plan" | "import" }
  | { type: "publishMonth" }
  | { type: "publish" | "discard" | "copy" | "menu" | "jump" };

const wideWeek = globalThis.matchMedia?.("(min-width: 1000px)");
function watchWidth(change: () => void) {
  wideWeek?.addEventListener("change", change);
  return () => wideWeek?.removeEventListener("change", change);
}

export function Management({ view, focus, setFocus, mutate, busy, team, payroll, onPayroll, shortcut }: Props) {
  const layout = useTableView("admin");
  const wide = useSyncExternalStore(watchWidth, () => wideWeek?.matches ?? false);
  const columns = wide && !layout.table;
  const [tileShop, tilePoint] = useState(0);
  const [sheetShop, sheetPoint] = useState(-1);
  const branch = layout.table ? sheetShop : columns ? -1 : tileShop;
  const point = layout.table ? sheetPoint : tilePoint;
  const monthChanges = layout.table && editedDates(view, focus).size > 0;
  const [pop, setPop] = useState<Popup | null>(null),
    [error, setError] = useState("");
  const today = view.now.slice(0, 10),
    w = monday(focus),
    current = monday(today);
  const draft = !!view.drafts[w],
    pub = view.published.includes(w);
  const rows = planned(view, w),
    stats = changes(view, w),
    timings = patternChanges(view, w);
  const canCopy = !rows.length && within(view.live, add(w, -7)).length > 0;
  const all = branch < 0,
    shop = all ? 0 : branch;
  function open(next: Popup | null) {
    if (busy) return;
    setError("");
    setPop(next);
  }
  useLayoutEffect(() => {
    if (shortcut?.to === "calculator") open({ type: "plan" });
  }, [shortcut]);
  function showDraft(day: string) {
    layout.select(true);
    sheetPoint(-1);
    jump(day);
  }
  function stepPeriod(step: number) {
    if (!layout.table) return jump(add(focus, step * 7));
    const next = stepMonth(focus, step);
    jump(next === startOfMonth(today) ? today : next);
  }
  function jump(day: string) {
    open(null);
    setFocus(day);
    window.scrollTo(0, 0);
  }
  const save: Save = async (change, message) => {
    setError("");
    try {
      if (await mutate(change, message)) setPop(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  function choose(s: Duty) {
    if (team || layout.table) setFocus(s.day);
    if (s.parts) return open({ type: "full", s, parts: s.parts });
    if (!s.id) return open({ type: "pick", s });
    const ended = endStamp(s) <= view.now && view.live.some((x) => x.id === s.id);
    open({ type: ended || hasCorrection(s) ? "shift" : "pick", s });
  }
  function assignmentActions(s: Shift) {
    if (!s.id) return null;
    return (
      <div className="assignment-actions">
        <button
          className="icon"
          type="button"
          aria-label="Изменить смену"
          title="Изменить смену"
          disabled={busy}
          onClick={() => open({ type: "shift", s })}
        >
          <Pencil />
        </button>
        <button
          className="icon"
          type="button"
          aria-label="Снять со смены"
          title="Снять со смены"
          disabled={busy}
          onClick={() =>
            void save({ type: "delete", id: s.id, week: monday(s.day) }, "Смена снята в черновике")
          }
        >
          <Trash2 />
        </button>
      </div>
    );
  }
  const title =
    pop?.type === "publishMonth"
      ? "Опубликовать изменения?"
      : pop?.type === "cover"
        ? "Замена на весь день"
        : pop?.type === "full"
          ? view.people.find((p) => p.id === pop.s.who)?.name + " · " + fullDay(pop.s.day)
          : pop?.type === "pick"
            ? [
                "Выбрать сотрудника",
                fullDay(pop.s.day),
                locationName(pop.s.shop),
                station(pop.s.mark),
                hoursLabel(pop.s),
              ].join(" · ")
            : pop?.type === "shift"
              ? "Изменить смену"
              : pop?.type === "hours"
                ? "Время смен"
                : pop?.type === "jump"
                  ? "Выбрать неделю"
                  : pop?.type === "menu"
                    ? layout.table ? monthTitle(focus) : range(w)
                    : pop?.type === "publish"
                      ? "Опубликовать неделю?"
                      : pop?.type === "copy"
                        ? "Повторить прошлую неделю?"
                        : "Отменить правки?";
  function callAction() {
    if (!pop || (pop.type !== "copy" && pop.type !== "discard")) return;
    void save(
      { type: pop.type, week: w },
      pop.type === "copy" ? "Прошлая неделя скопирована в черновик" : "Правки отменены",
    );
  }
  const label = (s: Shift) =>
    [
      shortDay(s.day),
      locationName(s.shop),
      view.people.find((p) => p.id === s.who)?.name,
      s.start + "–" + s.end,
      s.mark,
    ]
      .filter(Boolean)
      .join(" · ");
  const draftCount = stats.total || timings.length;
  const monthly = pop?.type === "publishMonth";
  const vacancies = monthly || pop?.type === "publish" ? publicationVacancies(view, focus, monthly) : [];
  const reminder = vacancies.length ? <PublishReminder {...{ vacancies, choose, busy }} /> : null;
  function release() {
    void save(
      monthly ? { type: "publishMonth", month: startOfMonth(focus) } : { type: "publish", week: w },
      "График опубликован",
    );
  }
  const confirmRelease = reminder ? (
    <div className="release-actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => open(null)}>
        Назад
      </button>
      <button type="button" className="primary" disabled={busy} onClick={release}>
        Опубликовать как есть
      </button>
    </div>
  ) : (
    <button type="button" className="primary full" disabled={busy} onClick={release}>
      Опубликовать
    </button>
  );
  const publish = draft && (
    <button className="primary release-btn" disabled={busy} onClick={() => open({ type: "publish" })}>
      Опубликовать
    </button>
  );
  const publishMonth = monthChanges && (
    <button className="primary release-btn" type="button" disabled={busy} onClick={() => open({ type: "publishMonth" })}>
      Опубликовать
    </button>
  );
  return (
    <div className="desk">
      {team ? (
        <Team
          {...{ view, focus, setFocus, mutate, busy, payroll, onPayroll }}
          editingShift={!!pop}
          onShift={choose}
        />
      ) : (
        <>
          <div className={"wk-toolbar" + (layout.table ? " sheet-month" : "")}>
            <Arrows unit={layout.table ? "месяц" : "неделя"} onChange={stepPeriod} />
            <h1>
              {layout.table ? (
                monthTitle(focus)
              ) : (
                <button
                  type="button"
                  aria-label={"Выбрать неделю · " + range(w)}
                  title="Выбрать неделю"
                  onClick={() => open({ type: "jump" })}
                >
                  <span className="range-full">{range(w)}</span>
                  <span className="range-short">{range(w, true)}</span>
                </button>
              )}
            </h1>
            <div className="week-actions">
              {layout.table ? publishMonth : draft ? (
                <>
                  <span className="state-text">Черновик · {draftCount}</span>
                  {publish}
                </>
              ) : null}
            </div>
            <button type="button" className="plan-trigger" title="Рассчитать график" aria-label="Рассчитать график"
              disabled={busy} onClick={() => open({ type: "plan" })}>
              <Calculator /><span>Рассчитать</span>
            </button>
            <button
              className="icon week-more"
              type="button"
              aria-label={layout.table ? "Действия с месяцем" : "Действия с неделей"}
              title="Вид графика и действия"
              onClick={() => open({ type: "menu" })}
            >
              <Ellipsis />
            </button>
          </div>
          {!columns && (
            <div className="location-layout">
              <BranchPicker value={branch} choose={point} />
            </div>
          )}
          {layout.table ? (
            <>
              <MonthSheet view={view} focus={focus} branch={branch} busy={busy} onEdit={choose} />
              {monthChanges && (
                <div className="mobile-release">
                  <span>Черновик</span>
                  {publishMonth}
                </div>
              )}
            </>
          ) : columns ? (
            <WeekGrid {...{ view, rows, all, busy }} week={w} shop={branch} onChoose={choose} />
          ) : (
            <>
              <div className={"places-grid" + (all ? " all-places" : "")}>
                {shops.map(
                  (b, i) =>
                    (all || branch === i) && (
                      <WeekGrid
                        key={b.id}
                        {...{ view, rows, all, busy }}
                        week={w}
                        shop={i}
                        onChoose={choose}
                      />
                    ),
                )}
              </div>
              {draft && (
                <div className="mobile-release">
                  <span>Черновик · {draftCount}</span>
                  {publish}
                </div>
              )}
            </>
          )}
        </>
      )}
      {pop?.type === "import" ? (
        <SheetImport {...{view, focus, busy, mutate}} close={() => open(null)} saved={showDraft}/>
      ) : pop?.type === "plan" ? (
        <AutoPlan {...{view, focus, busy, mutate}} close={() => open(null)} saved={showDraft}/>
      ) : pop && (
        <Modal
          key={pop.type}
          title={title}
          heading={
            pop.type === "pick" ? (
              assignmentActions(pop.s)
            ) : pop.type === "cover" ? (
              <h2 className="cover-title">{title}</h2>
            ) : undefined
          }
          small={
            pop.type === "publishMonth" ||
            pop.type === "full" ||
            pop.type === "menu" ||
            pop.type === "jump" ||
            pop.type === "hours"
          }
          onClose={() => open(null)}
        >
          {pop.type === "publishMonth" ? (
            <>
              <p className="modal-period">{monthTitle(focus)} · Все точки</p>
              {reminder}
              <Message error={error} />
              {confirmRelease}
            </>
          ) : pop.type === "full" ? (
            <div className="menu-list split-duty">
              <p>{locationName(pop.s.shop)} · Полная смена</p>
              {pop.parts.map((part, index) => (
                <button type="button" key={part.id} onClick={() => choose(part)}>
                  <span>
                    {index ? "Вечер" : "Утро"}
                    <small>{station(part.mark)}</small>
                  </span>
                  <span>{part.absent ? "Невыход" : hoursLabel(part.actual ?? part)}</span>
                  {hasCorrection(part) ? <Pencil aria-label="Исправлено" /> : <ChevronRight />}
                </button>
              ))}
              {pop.parts.every((part) => !part.actual && !part.absent && endStamp(part) > view.now) && (
                <button type="button" onClick={() => open({ type: "cover", s: pop.s })}>
                  <UserRoundSearch /> Заменить на весь день
                </button>
              )}
            </div>
          ) : pop.type === "menu" ? (
            <>
              <ViewSwitch table={layout.table} select={next => {
                layout.select(next);
                open(null);
                window.scrollTo(0, 0);
              }} />
              <div className="menu-list week-options">
                {(layout.table ? focus !== today : w !== current) && (
                  <button onClick={() => jump(today)}>
                    <CalendarCheck2 /> {layout.table ? "Сегодня" : "Эта неделя"}
                  </button>
                )}
                {!layout.table && (
                  <button onClick={() => open({ type: "jump" })}>
                    <CalendarDays /> Выбрать неделю
                  </button>
                )}
                <button onClick={() => open({ type: "plan" })}>
                  <Calculator /> Рассчитать график
                </button>
                <button onClick={() => open({ type: "import" })}>
                  <FileInput /> Импорт графика
                </button>
                {!layout.table && <>
                  {!draft && canCopy && (
                    <button onClick={() => open({ type: "copy" })}>
                      <Copy /> Повторить прошлую неделю
                    </button>
                  )}
                  <button onClick={() => open({ type: "hours", shop })}>
                    <Clock3 /> Настроить время смен
                  </button>
                  {draft && (
                    <button className="discard-action" onClick={() => open({ type: "discard" })}>
                      <Undo2 /> Отменить правки недели
                    </button>
                  )}
                  {!draft && !pub && !rows.length && (
                    <button onClick={() => open({ type: "publish" })}>
                      <Check /> Опубликовать без смен
                    </button>
                  )}
                </>}
              </div>
            </>
          ) : pop.type === "jump" ? (
            <WeekJump view={view} week={w} onChange={jump} />
          ) : pop.type === "hours" ? (
            <WeekTime
              key={pop.shop}
              {...{ view, save, busy, error }}
              week={w}
              shop={pop.shop}
              onShop={all ? (i) => open({ type: "hours", shop: i }) : undefined}
            />
          ) : pop.type === "pick" || pop.type === "cover" ? (
            <Assignee s={pop.s} week={monday(pop.s.day)} {...{ view, save, busy, error }} />
          ) : pop.type === "shift" ? (
            <Edit
              monthLimit={layout.table && !team ? startOfMonth(focus) : undefined}
              s={pop.s}
              w={monday(pop.s.day)}
              {...{ view, save, busy, error }}
            />
          ) : (
            <>
              <p className="modal-period">{range(w)} · Все точки</p>
              {pop.type === "publish" ? (
                <>
                  {reminder}
                  {timings.length > 0 && (
                    <p className="pattern-summary">
                      Новое время смен · {timings.map(locationName).join(", ")}
                    </p>
                  )}
                  {stats.total > 0 && (
                    <details className="changes">
                      <summary>Проверить изменения · {stats.total}</summary>
                      <div>
                        {[...stats.added, ...stats.edited, ...stats.removed].map((s) => {
                          const old = view.live.find((prev) => prev.id === s.id),
                            after = rows.find((v) => v.id === s.id);
                          return (
                            <div key={s.id}>
                              {old && <del>{label(old)}</del>}
                              {after && <span>{label(after)}</span>}
                              {after?.note && <small>{after.note}</small>}
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  )}
                  {(!reminder || !rows.length) && (
                    <p className="note">
                      {rows.length
                        ? "Сотрудники увидят обновлённый график за эту неделю."
                        : "На этой неделе у всех сотрудников будут выходные."}
                    </p>
                  )}
                </>
              ) : (
                <p className="note">
                  {pop.type === "copy"
                    ? "Возьмём смены за " +
                      range(add(w, -7)) +
                      " по всем точкам. Сначала их увидишь только ты."
                    : "Черновик этой недели будет удалён на всех точках. Опубликованные смены сохранятся."}
                </p>
              )}
              <Message error={error} />
              {pop.type === "publish" ? confirmRelease : (
                <button
                  className={(pop.type === "discard" ? "danger" : "primary") + " full"}
                  onClick={callAction}
                  disabled={busy}
                >
                  {pop.type === "copy" ? "Скопировать в черновик" : "Отменить правки"}
                </button>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
