"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DailyLinks, ReportDialog, ReportLink } from "../requests/report";
import { Workspace } from "./workspace";
import { Bell, Delete } from "lucide-react";
import { navigationRole, suggestedPoint } from "./navigation";
import { ThemeDialog, useTheme } from "./theme";
import { appWorkers, usePwaInstall } from "./pwa";
import { PasswordDialog } from "./password-dialog";
import { prettyDay, validDay, type View, type Change } from "@/lib/schedule";
import { checkedView, sessionRecovery } from "@/lib/session-recovery";
import { releasePush, useDevicePush } from "./schedule-push";
import { Brand, Modal } from "./ui";
import { Personal, SharedSchedule } from "./personal";
import { signIn, request, signOut, resume, accountEvent, suppliesApi } from "./api";
import { ExchangeCard } from "./exchanges";
import { Management } from "./management";

export type Mutate = (change: Change, success?: string) => Promise<boolean>;
const msg = (e: unknown) =>
  e instanceof Error && e.name !== "TypeError"
    ? e.message
    : "Не удалось подключиться. Проверьте соединение.";

async function restoreView(signal: AbortSignal) {
  const data = await resume(signal);
  return data === null ? null : checkedView(data);
}

function PasswordGate({ busy, error, unlock, onInput, changed, install }: {
  changed?: boolean;
  install?: ReactNode;
  busy: boolean;
  error: string;
  unlock: (code: string, password: string) => void;
  onInput: () => void;
}) {
  return (
    <main className="pin-screen">
      <div className="pin-art"><Brand /><h1>График смен</h1></div>
      <div className="pin-panel">
        <form className="access-form" onInput={onInput} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          unlock(String(form.get("pin")), String(form.get("password")).trim());
        }}>
          <h2>Вход в команду</h2>
          <label>Код входа<input name="pin" inputMode="numeric" pattern="[0-9]{3}" maxLength={3}
            autoComplete="username" required placeholder="3 цифры" /></label>
          <label>Пароль<input name="password" type="password" autoComplete="current-password"
            autoCapitalize="none" spellCheck={false} required /></label>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Проверяем…" : "Войти"}</button>
          <small role="status" className={error ? "access-error" : ""}>{error || (changed
            ? "Пароль изменён. Войдите с новым паролем." : "Получите личный пароль у администратора.")}</small>
          {install}
        </form>
      </div>
    </main>
  );
}

function Gate({
  unlock,
  busy,
  error,
  onInput,
}: {
  unlock: (s: string) => void;
  busy: boolean;
  error: string;
  onInput: () => void;
}) {
  const [partial, setDigits] = useState("");
  const digits = busy ? "•••" : partial;
  useEffect(() => {
    function clear() {
      if (document.hidden) setDigits("");
    }
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, []);
  function setValue(value: string) {
    if (busy) return;
    const clean = value.replace(/\D/g, "").slice(0, 3);
    onInput();
    setDigits(clean.length === 3 ? "" : clean);
    if (clean.length === 3) unlock(clean);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        setValue(digits + e.key);
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        setValue(digits.slice(0, -1));
      }
      if (e.key === "Escape") setValue("");
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <main
      className="pin-screen"
      onPaste={(e) => {
        e.preventDefault();
        setValue(e.clipboardData.getData("text"));
      }}
    >
      <div className="pin-art">
        <Brand />
        <h1>График смен</h1>
      </div>
      <div className="pin-panel">
        <div className="pin-core">
          <h2>Введите код</h2>
          <div
            className="pin-dots"
            role="status"
            aria-label={
              busy ? "Проверяем код" : "Введено цифр " + digits.length + " из 3"
            }
          >
            {[0, 1, 2].map((n) => (
              <i key={n} className={digits.length > n ? "filled" : ""} />
            ))}
          </div>
          <div className="pin-pad" aria-label="Цифровая клавиатура">
            {[
              "1",
              "2",
              "3",
              "4",
              "5",
              "6",
              "7",
              "8",
              "9",
              "C",
              "0",
              "back",
            ].map((key) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                className={key === "back" || key === "C" ? "pin-action" : ""}
                aria-label={
                  key === "back"
                    ? "Стереть цифру"
                    : key === "C"
                      ? "Очистить"
                      : key
                }
                onClick={() =>
                  setValue(
                    key === "back"
                      ? digits.slice(0, -1)
                      : key === "C"
                        ? ""
                        : digits + key,
                  )
                }
              >
                {key === "back" ? <Delete /> : key}
              </button>
            ))}
          </div>
          <div
            role="status"
            className={"pin-message " + (error ? "wrong" : "")}
          >
            {error || (busy ? "Проверяем код…" : "")}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  const theme = useTheme();
  const install = usePwaInstall();
  const [settings, setSettings] = useState(false);
  const [view, setView] = useState<View | null>(null),
    [focus, setFocus] = useState("");
  const [notices, setNotices] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [offline, setOffline] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [report, setReport] = useState<number>();
  const [daily, setDaily] = useState<{ day: string; key: string }>();
  const [scheduleJump, setScheduleJump] = useState(0);
  const [inboxJump, setInboxJump] = useState(false);
  const push = useDevicePush(view ? (view.admin ? "manager" : view.profile) : "", notices || inboxJump);
  const onRead = useCallback((id: number) => {
    setView(old => old?.supplies?.unread.some(r => r.id === id)
      ? { ...old, supplies: { ...old.supplies, unread: old.supplies.unread.filter(r => r.id !== id) } }
      : old);
  }, []);
  const [starting, setStarting] = useState(true);
  const active = useRef(false),
    lastRenewed = useRef(0),
    seq = useRef(0),
    working = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function flash(s: string) {
    if (timer.current) clearTimeout(timer.current);
    setToast(s);
    timer.current = setTimeout(() => setToast(""), 2900);
  }
  const lock = useCallback((message = "") => {
    seq.current++;
    active.current = false;
    working.current = false;
    setView(null);
    setBusy(false);
    setToast("");
    setNotices(false);
    setSettings(false);
    setPasswordOpen(false);
    setPasswordChanged(false);
    setReport(undefined);
    setDaily(undefined);
    setScheduleJump(0);
    setInboxJump(false);
    setError(message);
    setOffline(false);
    setFocus("");
  }, []);
  const enter = useCallback((data: View) => {
    active.current = true;
    lastRenewed.current = Date.now();
    setView(data);
    const day = new URLSearchParams(location.search).get("shiftDay") || "";
    if (location.hash === "#schedule") {
      history.replaceState(null, "", "/#schedule");
      setScheduleJump(n => n + 1);
    } else if (location.hash === "#notifications") {
      history.replaceState(null, "", "/");
      setInboxJump(true);
    }
    setFocus(validDay(day) ? day : data.now.slice(0, 10));
    window.scrollTo(0, 0);
  }, []);
  const retrySession = useRef<() => void>(() => {});
  useEffect(() => {
    const recovery = sessionRecovery(restoreView, data => {
      setOffline(false);
      if (data) enter(data);
      else lock();
      setStarting(false);
    }, () => setOffline(true));
    retrySession.current = () => void recovery.retry(true);
    function restore() {
      setStarting(true);
      setOffline(false);
      recovery.start();
    }
    restore();
    function sync(e: StorageEvent) {
      if (e.key !== accountEvent) return;
      recovery.stop();
      lock();
      if (e.newValue?.startsWith("in:")) restore();
      else setStarting(false);
    }
    function shown(e: PageTransitionEvent) {
      if (e.persisted) {
        // A history snapshot may belong to a session that was revoked.
        lock();
        restore();
      }
    }
    function visible() {
      if (document.hidden) recovery.pause();
      else void recovery.retry();
    }
    function online() {
      if (!document.hidden) void recovery.retry(true);
    }
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", shown);
    window.addEventListener("online", online);
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      seq.current++;
      recovery.stop();
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", shown);
      window.removeEventListener("online", online);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [enter, lock]);
  async function exitAccount() {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    lock();
    const id = seq.current;
    working.current = true;
    setBusy(true);
    try {
      await signOut();
      void releasePush(false);
    } catch {
      void releasePush(true);
      if (id === seq.current)
        setError("Нет связи. Выход сохранён на устройстве.");
    } finally {
      if (id === seq.current) {
        working.current = false;
        setBusy(false);
      }
    }
  }
  async function unlock(code: string, password?: string) {
    if (working.current) return;
    const id = ++seq.current;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await signIn(code, password);
      if (id !== seq.current) return;
      enter(checkedView(data));
    } catch (e) {
      if (id === seq.current) setError(msg(e));
    } finally {
      if (id === seq.current) {
        working.current = false;
        setBusy(false);
      }
    }
  }
  const mutate: Mutate = async (change, success) => {
    if (!view || working.current || !active.current) return false;
    const id = ++seq.current;
    working.current = true;
    setBusy(true);
    try {
      const data = await request(
        change,
        view,
        () => seq.current === id && active.current,
      );
      if (seq.current !== id) return false;
      setView(checkedView(data));
      setOffline(false);
      if (success) flash(success);
      return true;
    } catch (e) {
      if (id !== seq.current) return false;
      const status = (e as { status: number }).status;
      if ([401, 403].includes(status)) {
        lock(msg(e));
        return false;
      }
      if (status === 409) {
        try {
          const updated = await request();
          if (seq.current === id) setView(checkedView(updated));
        } catch {
          if (seq.current === id) setOffline(true);
        }
        throw new Error(
          "График обновился. Проверьте изменения и повторите действие.",
        );
      }
      throw new Error(msg(e));
    } finally {
      if (seq.current === id) {
        setBusy(false);
        working.current = false;
      }
    }
  };
  // Follow today after midnight unless the user is browsing history.
  const today = view?.now.slice(0, 10);
  const lastDay = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = lastDay.current;
    lastDay.current = today;
    if (previous && today && today !== previous)
      setFocus((date) => (date === previous ? today : date));
  }, [today]);
  const signedIn = !!view;
  const admin = view?.admin;
  const profile = view?.profile;
  const openSchedule = useCallback((day?: string) => {
    setNotices(false);
    setInboxJump(false);
    setReport(undefined);
    setDaily(undefined);
    if (day && validDay(day)) setFocus(day);
    setScheduleJump(n => n + 1);
  }, []);
  useEffect(() => {
    function onPush(event: MessageEvent) {
      if (event.origin !== location.origin) return;
      if (event.data?.type === "open-notices") setInboxJump(true);
      if (event.data?.type === "open-schedule") openSchedule(event.data.day);
    }
    const workers = appWorkers();
    workers?.addEventListener("message", onPush);
    return () => workers?.removeEventListener("message", onPush);
  }, [openSchedule]);
  function openNotices() {
    setNotices(true);
    if (!view?.buyer) void mutate({ type: "seen" }).catch((e) => flash(msg(e)));
  }
  useEffect(() => {
    if (!inboxJump || !signedIn || busy) return;
    setInboxJump(false);
    openNotices();
  }, [inboxJump, signedIn, busy]);
  useEffect(() => {
    if (!signedIn) return;
    let pending: AbortController | undefined;
    let stopped = false;
    // Keep an admin's open edit tied to the version it was opened against.
    const editing = () => admin && document.querySelector("dialog[open]:not([data-live])");
    function pause() {
      pending?.abort();
      pending = undefined;
    }
    function visible() {
      if (document.hidden) pause();
      else void refresh();
    }
    function online() {
      pause();
      void refresh();
    }
    async function refresh() {
      if (pending || working.current || document.hidden || !active.current || editing()) return;
      const id = seq.current;
      const controller = new AbortController();
      const current = () => !stopped && pending === controller && id === seq.current && active.current;
      pending = controller;
      const deadline = setTimeout(() => controller.abort(), 12000);
      try {
        // A PWA can stay open for months without another page load.
        // Renew its cookie once a day in place of a regular refresh.
        const renew = Date.now() - lastRenewed.current >= 86400000;
        const data = renew ? await restoreView(controller.signal)
          : checkedView(await request(undefined, undefined, current, controller.signal));
        if (!current()) return;
        if (!data || data.admin !== admin || data.profile !== profile) return lock();
        if (editing()) return;
        if (renew) lastRenewed.current = Date.now();
        setOffline(false);
        setView((old) =>
          old && old.version === data.version && old.now === data.now &&
          JSON.stringify(old.supplies) === JSON.stringify(data.supplies)
            ? old
            : data,
        );
      } catch (e) {
        if (current()) {
          if ([401, 403].includes((e as { status: number }).status))
            lock(msg(e));
          else setOffline(true);
        }
      } finally {
        clearTimeout(deadline);
        if (pending === controller) pending = undefined;
      }
    }
    function onScheduleChanged(event: MessageEvent) {
      if (event.origin === location.origin && event.data?.type === "schedule-changed") void refresh();
    }
    const interval = setInterval(refresh, 10000);
    if (notices || scheduleJump || inboxJump) void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    const workers = appWorkers();
    workers?.addEventListener("message", onScheduleChanged);
    return () => {
      stopped = true;
      pause();
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", visible);
      workers?.removeEventListener("message", onScheduleChanged);
    };
  }, [signedIn, admin, profile, lock, notices, scheduleJump, inboxJump]);
  if (starting)
    return (
      <main
        className="restore-account"
        role="status"
        aria-label="Открываем график"
      >
        <Brand />
        <p>{offline ? "Сервер не ответил. Проверим связь снова." : "Открываем график…"}</p>
        {offline && <button className="secondary" onClick={() => retrySession.current()}>Повторить</button>}
      </main>
    );
  if (!view || !focus) {
    const gate = { busy, error, unlock, onInput: () => setError("") };
    return document.documentElement.dataset.access === "password"
      ? <PasswordGate {...gate} changed={passwordChanged} install={install} />
      : <Gate {...gate} />;
  }
  const self = view.people.find((p) => p.id === view.profile);
  const role = navigationRole(view.admin, !!view.buyer, self);
  const offers = [...(view.transfers ?? []), ...(view.exchanges ?? [])];
  const reports = view.supplies?.unread ?? [];
  const unread = reports.length > 0 ||
    view.notices.some((n) => !n.seen) || offers.some((x) => !x.seen);
  return (
    <>
      <Workspace
        key={role + "/" + view.profile}
        account={view.admin ? "manager" : view.profile}
        role={role}
        name={self?.name ?? (view.buyer ? "Камилла" : "Администратор")}
        job={self?.job ?? (view.buyer ? "Закупки" : undefined)}
        suggestedShop={self ? suggestedPoint(view.live, view.now) : undefined}
        daily={daily}
        scheduleJump={scheduleJump}
        offline={offline}
        today={view.now.slice(0,10)}
        supplies={view.supplies}
        onRead={onRead}
        busy={busy}
        select={today => {
          if (today) setFocus(view.now.slice(0, 10));
          if (!view.admin && !view.buyer) setScheduleJump(n => n + 1);
        }}
        settings={() => setSettings(true)}
        password={view.admin && document.documentElement.dataset.access === "password"
          ? () => setPasswordOpen(true) : undefined}
        logout={() => void exitAccount()}
        controls={
          <button type="button" className="icon bell" aria-label="Уведомления" title="Уведомления" onClick={openNotices}>
            <Bell />
            {unread && <i />}
          </button>
        }
      >
        {({ team, payroll, onPayroll, shortcut }) => <>
          {offline && (
            <div className="offline" role="status">
              Нет связи. Показаны данные последней загрузки.
            </div>
          )}
          {view.admin ? (
            <Management {...{ view, focus, setFocus, mutate, busy, team, payroll, onPayroll, shortcut }} />
          ) : view.buyer || (role === "management" && team) ? (
            <SharedSchedule {...{ view, focus, setFocus }} />
          ) : (
            <Personal {...{ view, focus, setFocus, mutate, busy, scheduleJump, shortcut }} />
          )}
        </>}
      </Workspace>
      {push.invite}
      {settings && <ThemeDialog {...theme} onClose={() => setSettings(false)}>
        {install}
        {admin && document.documentElement.dataset.access === "password" && (
          <section className="pwa-install">
            <a className="primary" href="/buy/" target="_blank" rel="noopener noreferrer">Открыть Small Talk Buy</a>
            <p>Меню и корзина для проверки. Вход по коду и паролю администратора.</p>
          </section>
        )}
      </ThemeDialog>}
      {view.admin && passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)}
        onSaved={() => { lock(); setPasswordChanged(true); }} />}
      {report !== undefined && <ReportDialog id={report} canEdit={view.admin || view.buyer}
        onRead={onRead} onClose={() => setReport(undefined)} />}
      {notices && (
        <Modal title="Уведомления" live onClose={() => setNotices(false)}>
          {push.settings}
          {view.buyer ? <DailyLinks entries={reports} open={day => {
            const entries = reports.filter(r => r.date.startsWith(day));
            setNotices(false);
            setDaily({ day, key: crypto.randomUUID() });
            void suppliesApi.readDay(day, entries[0].id).then(() => entries.forEach(r => onRead(r.id)), e => flash(msg(e)));
          }}/> : reports.map(r => <ReportLink key={r.id} entry={r} open={() => {
            setNotices(false);
            setReport(r.id);
          }} />)}
          {offers.map((exchange) => (
            <ExchangeCard key={exchange.id} {...{ exchange, busy, mutate }} />
          ))}
          {view.notices.length === 0 && !offers.length && !reports.length ? (
            <p className="muted">Уведомлений пока нет.</p>
          ) : (
            view.notices.map((n) => (
              <div className="notice" key={n.id}>
                <small>
                  {prettyDay(n.date.slice(0, 10), view.now.slice(0, 10))} ·{" "}
                  {n.date.slice(11)}
                </small>
                <h3>{n.shiftDay ? <button className="notice-shift" onClick={() => openSchedule(n.shiftDay)}>
                  {n.title}<span aria-hidden="true">→</span>
                </button> : n.title}</h3>
                <p>{n.text}</p>
              </div>
            ))
          )}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
