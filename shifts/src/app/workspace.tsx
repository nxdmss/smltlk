import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Requests, type RequestPage } from "../requests/requests";
import { DraftContext, type OrderDrafts } from "../requests/purchase";
import type { SupplyState } from "../requests/model";
import { Brand } from "./ui";
import { Handbook } from "../recipes/handbook";
import { initialBook, type IndexState } from "../recipes/library";
import { protectRecipes } from "../recipes/privacy";
import { bookArea, mainTab, primaryTabs, sectionFor, type Destination, type Role, type Section, type Shortcut } from "./navigation";
import { QuickMenu } from "./quick-menu";

type DailyLink = { day: string; key: string };
type Page = { section: Section; daily?: DailyLink; book: IndexState; y?: number; canBack?: boolean };
const titles = {
  schedule: "Смены", team: "Команда", payroll: "Зарплаты", requests: "Заявки",
  history: "История", settings: "Товары и поставщики", book: "Библиотека",
};
const bookKey = (account: string) => "st-book-area." + account;
function fromURL(role: Role, account: string): Page {
  const hash = location.hash.slice(1);
  let area = bookArea(hash);
  if (!area) {
    try { area = bookArea(localStorage.getItem(bookKey(account))); } catch {}
  }
  return { section: sectionFor(role, hash), book: initialBook(area) };
}

type Props = {
  account: string;
  role: Role;
  name: string;
  job?: string;
  suggestedShop?: number;
  supplies?: SupplyState;
  today: string;
  onRead: (id: number) => void;
  controls: ReactNode;
  children: (params: { team: boolean; payroll: boolean; onPayroll: (show: boolean) => void; shortcut?: Shortcut }) => ReactNode;
  daily?: DailyLink;
  scheduleJump: number;
  offline: boolean;
  busy: boolean;
  select: (today: boolean) => void;
  settings: () => void;
  password?: () => void;
  logout: () => void;
};

// Mount once per signed-in account. Keep the schedule mounted during lookups.
export function Workspace({ account, role, name, job, suggestedShop, supplies, today, onRead, controls,
  children, daily, scheduleJump, offline, busy, select, settings, password, logout }: Props) {
  const admin = role === "admin";
  const buyer = role === "buyer";
  const [page, setPage] = useState(() => fromURL(role, account));
  const [shortcut, trigger] = useState<Shortcut>();
  const [drafts] = useState<OrderDrafts>(() => new Map());
  const { book, section } = page;
  const open = section === "book";
  const requests = section === "requests" || section === "history" || section === "settings" ? section : undefined;
  const team = section === "team" || section === "payroll";
  const library = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open && library.current) return protectRecipes(library.current);
  }, [open]);
  useEffect(() => {
    if (open) {
      try { localStorage.setItem(bookKey(account), book.area); } catch {}
    }
  }, [open, book.area, account]);
  // Browser history has only a pointer. Search terms and recipes stay in memory.
  const [historyPages] = useState(() => new Map<string, Page>());
  const handleBack = useEffectEvent(() => {
    // A native dialog keeps the entire document inert even if its parent is hidden.
    // Back must dismiss the top panel before switching the underlying section.
    const dialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
    const top = document.activeElement?.closest("dialog[open]") ?? dialogs[dialogs.length - 1];
    if (top) {
      record({ ...page, y: window.scrollY }, true);
      top.dispatchEvent(new Event("cancel", { cancelable: true }));
      return;
    }
    const current = historyPages.get(history.state?.section) ?? fromURL(role, account);
    setPage(old => current.section === "book" ? current : { ...current, book: old.book });
  });
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const pop = () => handleBack();
    window.addEventListener("popstate", pop);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", pop);
      document.title = "Смены · Small Talk";
    };
  }, []);
  useLayoutEffect(() => {
    if (!open) document.title = (buyer && section === "requests" ? "Отчёты" : titles[section]) + " · Small Talk";
    if (section !== "schedule") trigger(undefined);
    window.scrollTo(0, page.y ?? 0);
  }, [page]);
  function record(next: Page, push: boolean) {
    const old = history.state?.section;
    const id = !push && historyPages.has(old) ? old : crypto.randomUUID();
    historyPages.set(id, next);
    const hash = next.section === "book" ? next.book.area
      : next.section === "schedule" && !buyer ? "" : next.section;
    const url = location.pathname + location.search + (hash ? "#" + hash : "");
    if (push) history.pushState({ section: id }, "", url);
    else history.replaceState({ section: id }, "", url);
  }
  function navigate(next: Page, push = false) {
    if (push) record({ ...page, y: window.scrollY }, false);
    record(next, push);
    setPage(next);
  }
  useLayoutEffect(() => {
    if (buyer && daily) navigate({ section: "requests", book, daily }, true);
  }, [buyer, daily]);
  useLayoutEffect(() => {
    if (scheduleJump && section !== "schedule") navigate({ section: "schedule", book }, true);
  }, [scheduleJump]);
  function change(next: IndexState, push = false) {
    const mapSelection = book.area === "training" && !book.id && !next.id;
    const same = book.area === next.area && (mapSelection || book.level === next.level) &&
      book.foodGroup === next.foodGroup && book.id === next.id && book.section === next.section && book.q === next.q;
    navigate({ section: "book", book: next, canBack: push || (!!next.id && !!page.canBack), y: same ? window.scrollY : 0 }, push);
  }
  function list() {
    change({ ...book, id: undefined, parent: undefined });
  }
  function showRequests(next: RequestPage, resetDay = false) {
    if (buyer && next === "requests" && (resetDay || next === section)) {
      navigate({ section: next, book, daily: { day: today, key: crypto.randomUUID() } }, next !== section);
    } else if (next !== section) navigate({ section: next, book }, true);
    else window.scrollTo(0, 0);
  }
  function go(to: Destination) {
    if (to === "today" && buyer) return showRequests("requests", true);
    if (to === "requests" || to === "history" || to === "settings") return showRequests(to);
    if (to === "book" || bookArea(to)) {
      if (to === "book" && open && book.id) return list();
      const next = to === "book" ? book : initialBook(bookArea(to));
      navigate({ section: "book", book: next }, !open || !!book.id);
      return;
    }
    const next = to === "team" || to === "payroll" ? to : "schedule";
    if (to === "mine" || to === "calculator" || to === "shared") trigger({ to });
    if (to === "today" || to === "schedule") select(to === "today");
    if (next !== section) navigate({ section: next, book }, true);
    else window.scrollTo(0, 0);
  }
  const current = mainTab(role, section, book.area);
  const tabs = primaryTabs[role];
  return (
    <>
      <header className="site-header shifts-head">
        <div className="frame head">
          <button className="home" aria-label="Сегодня" onClick={() => go("today")}>
            <Brand />
          </button>
          <nav aria-label="Разделы">
            {tabs.map(([to, label]) => <button key={to} className={current === to ? "active" : ""}
              aria-current={current === to ? "page" : undefined} disabled={to === "team" && busy}
              onClick={() => go(to)}>{label}</button>)}
          </nav>
          <div className="account">
            {controls}
            <QuickMenu {...{role, name, job, busy, go, settings, password, logout}} active={!tabs.some(([to]) => to === current)}/>
          </div>
        </div>
      </header>
      <main className="frame workspace" hidden={open || !!requests}>
        {buyer && requests ? null : children({ team, payroll: section === "payroll", shortcut,
          onPayroll: show => go(show ? "payroll" : "team") })}
      </main>
      {requests && <DraftContext.Provider value={drafts}>
        <Requests key={page.daily?.key ?? requests} initialDay={page.daily?.day} section={requests}
          openSettings={() => showRequests("settings")} openHistory={() => showRequests("history")}
          openWrite={() => showRequests("requests")}
          {...{ account, admin, buyer, supplies, today, onRead, offline, suggestedShop }} />
      </DraftContext.Provider>}
      <main ref={library} className="frame library" hidden={!open}>
        <Handbook account={account} admin={admin} active={open} state={book} change={change}
          preferredZone={role === "barista" ? "barista" : "cashier"}
          version={supplies?.version} scrollY={page.y}
          back={() => page.canBack ? history.back() : list()} />
      </main>
    </>
  );
}
