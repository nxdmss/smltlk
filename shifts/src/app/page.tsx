"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DailyLinks, ReportDialog, ReportLink } from "../requests/report";
import { Workspace } from "./workspace";
import { Bell, Delete, KeyRound, LogOut, Settings } from "lucide-react";
import { ThemeDialog, useTheme } from "./theme";
import { usePwaInstall } from "./pwa";
import { PasswordDialog } from "./password-dialog";
import { prettyDay, validDay, type View, type Change } from "@/lib/schedule";
import { releasePush, useDevicePush } from "./schedule-push";
import { Brand, Modal, Portrait } from "./ui";
import { Personal, SharedSchedule } from "./personal";
import { signIn, request, signOut, resume, accountEvent, suppliesApi } from "./api";
import { ExchangeCard } from "./exchanges";
import { Management } from "./management";

export type Mutate = (change: Change, success?: string) => Promise<boolean>;
const msg = (e: unknown) =>
  e instanceof Error && e.name !== "TypeError"
    ? e.message
    : "Не удалось подключиться. Проверьте соединение.";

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
  const [team, setTeam] = useState(false);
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
    setTeam(false);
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
  const restore = useCallback(async () => {
    const id = ++seq.current;
    setStarting(true);
    setOffline(false);
    try {
      const data = await resume();
      if (id !== seq.current) return;
      if (data) enter(data);
      else lock();
      setStarting(false);
    } catch {
      if (id === seq.current) setOffline(true);
    }
  }, [enter, lock]);
  useEffect(() => {
    void restore();
    function sync(e: StorageEvent) {
      if (e.key !== accountEvent) return;
      lock();
      if (e.newValue?.startsWith("in:")) void restore();
      else setStarting(false);
    }
    function shown(e: PageTransitionEvent) {
      if (e.persisted) {
        lock();
        void restore();
      }
    }
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", shown);
    return () => {
      seq.current++;
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", shown);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [restore, lock]);
  useEffect(() => {
    if (!starting || !offline) return;
    const retry = () => void restore();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [starting, offline, restore]);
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
      enter(data);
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
      setView(data);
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
          if (seq.current === id) setView(updated);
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
  const openSchedule = useCallback((day?: string) => {
    setNotices(false);
    setInboxJump(false);
    setReport(undefined);
    setTeam(false);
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
    navigator.serviceWorker?.addEventListener("message", onPush);
    return () => navigator.serviceWorker?.removeEventListener("message", onPush);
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
    async function refresh() {
      if (pending || working.current || document.hidden || !active.current || editing()) return;
      const id = seq.current;
      const current = () => !stopped && id === seq.current && active.current;
      const controller = new AbortController();
      pending = controller;
      const deadline = setTimeout(() => controller.abort(), 12000);
      try {
        // A PWA can stay open for months without another page load.
        // Renew its cookie once a day in place of a regular refresh.
        const renew = Date.now() - lastRenewed.current >= 86400000;
        const data = renew ? await resume(controller.signal)
          : await request(undefined, undefined, current, controller.signal);
        if (!current() || editing()) return;
        if (!data) return lock();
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
        pending = undefined;
      }
    }
    function onScheduleChanged(event: MessageEvent) {
      if (event.origin === location.origin && event.data?.type === "schedule-changed") void refresh();
    }
    const interval = setInterval(refresh, 10000);
    if (notices || scheduleJump || inboxJump) void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    navigator.serviceWorker?.addEventListener("message", onScheduleChanged);
    return () => {
      stopped = true;
      pending?.abort();
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      navigator.serviceWorker?.removeEventListener("message", onScheduleChanged);
    };
  }, [signedIn, admin, lock, notices, scheduleJump, inboxJump]);
  if (starting)
    return (
      <main
        className="restore-account"
        role="status"
        aria-label="Открываем график"
      >
        {offline ? (
          <>
            <p>Нет связи с сервером.</p>
            <button className="secondary" onClick={() => void restore()}>
              Повторить
            </button>
          </>
        ) : (
          <Brand />
        )}
      </main>
    );
  if (!view || !focus) {
    const gate = { busy, error, unlock, onInput: () => setError("") };
    return document.documentElement.dataset.access === "password"
      ? <PasswordGate {...gate} changed={passwordChanged} install={install} />
      : <Gate {...gate} />;
  }
  const self = view.people.find((p) => p.id === view.profile);
  const offers = [...(view.transfers ?? []), ...(view.exchanges ?? [])];
  const reports = view.supplies?.unread ?? [];
  const unread = reports.length > 0 ||
    view.notices.some((n) => !n.seen) || offers.some((x) => !x.seen);
  return (
    <>
      <Workspace
        key={view.admin ? "manager" : view.profile}
        account={view.admin ? "manager" : view.profile}
        admin={view.admin}
        buyer={view.buyer}
        daily={daily}
        scheduleJump={scheduleJump}
        offline={offline}
        today={view.now.slice(0,10)}
        supplies={view.supplies}
        onRead={onRead}
        team={team}
        busy={busy}
        select={(toTeam, today) => {
          setTeam(toTeam);
          if (today) setFocus(view.now.slice(0, 10));
          if (!view.admin && !view.buyer) setScheduleJump(n => n + 1);
          return true;
        }}
        controls={
          <>
            <button type="button" className="icon theme-button" aria-label="Настройки приложения"
              title="Настройки" onClick={() => setSettings(true)}>
              <Settings />
            </button>
            <button
              className="icon bell"
              aria-label="Уведомления"
              onClick={openNotices}
            >
              <Bell />
              {unread && <i />}
            </button>
            {view.admin && document.documentElement.dataset.access === "password" && (
              <button type="button" className="logout manager-password" title="Пароль администратора"
                aria-label="Пароль администратора" onClick={() => setPasswordOpen(true)}>
                <KeyRound />
              </button>
            )}
            {view.buyer && <div className="user"><span className="who"><b>Камилла</b><small>Закупки</small></span></div>}
            {!view.admin && self && (
              <div className="user">
                <Portrait p={self} />
                <span className="who">
                  <b title={self.name}>{self.name}</b>
                  <small>{self.job}</small>
                </span>
              </div>
            )}
            <div className="divider" />
            <button
              className="logout"
              aria-label="Выйти"
              onClick={() => void exitAccount()}
            >
              <LogOut />
              <span>Выйти</span>
            </button>
          </>
        }
      >
        {offline && (
          <div className="offline" role="status">
            Нет связи. Показаны данные последней загрузки.
          </div>
        )}
        {view.admin ? (
          <Management {...{ view, focus, setFocus, mutate, busy, team }} />
        ) : view.buyer ? (
          <SharedSchedule {...{ view, focus, setFocus }} />
        ) : (
          <Personal {...{ view, focus, setFocus, mutate, busy, scheduleJump }} />
        )}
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
