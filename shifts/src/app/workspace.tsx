import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { UsersRound } from "lucide-react";
import { Requests, type RequestPage } from "../requests/requests";
import { DraftContext, type OrderDrafts } from "../requests/purchase";
import type { SupplyState } from "../requests/model";
import { Brand } from "./ui";
import { Handbook } from "../recipes/handbook";
import { initialBook, type IndexState } from "../recipes/library";
import { protectRecipes } from "../recipes/privacy";

type DailyLink = { day: string; key: string };
type Page = { open: boolean; requests?: RequestPage; daily?: DailyLink; book: IndexState; y?: number; canBack?: boolean };
const buyerTitles = { requests: "Отчёты", history: "История", settings: "Настройки" };
function requestPage(buyer: boolean): RequestPage | undefined {
  if (!buyer) return location.hash === "#requests" ? "requests" : undefined;
  if (location.hash === "#schedule") return undefined;
  if (location.hash === "#history") return "history";
  if (location.hash === "#settings") return "settings";
  return "requests";
}
function fromURL(buyer: boolean): Page {
  const section = location.hash.slice(1);
  const area = section === "techcards" || section === "training" || section === "knowledge" || section === "food"
    ? section : undefined;
  return { open: !buyer && !!area, requests: requestPage(buyer), book: initialBook(area) };
}

type Props = {
  account: string;
  supplies?: SupplyState;
  today: string;
  onRead: (id: number) => void;
  controls: ReactNode;
  children: ReactNode;
  admin: boolean;
  buyer?: boolean;
  daily?: DailyLink;
  scheduleJump: number;
  offline: boolean;
  team: boolean;
  busy: boolean;
  select: (team: boolean, today: boolean) => boolean;
};

// Mount once per signed-in account. The schedule remains mounted so opening
// a recipe doesn't lose the selected month, scrollable grid or pending edits.
export function Workspace({ account, supplies, today, onRead, controls, children, admin, buyer = false, daily, scheduleJump, offline, team, busy, select }: Props) {
  const [page, setPage] = useState(() => fromURL(buyer));
  const [drafts] = useState<OrderDrafts>(() => new Map());
  const { open, book, requests } = page;
  const library = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open && library.current) return protectRecipes(library.current);
  }, [open]);
  // Browser history has only a pointer. Search terms and recipes stay in memory.
  const [historyPages] = useState(() => new Map<string, Page>());
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function pop() {
      setPage(historyPages.get(history.state?.section) ?? fromURL(buyer));
    }
    window.addEventListener("popstate", pop);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", pop);
      document.title = "Смены · Small Talk";
    };
  }, [historyPages, buyer]);
  useLayoutEffect(() => {
    if (!open) document.title = requests ? (buyer ? buyerTitles[requests] : "Заявки") + " · Small Talk" : "Смены · Small Talk";
    window.scrollTo(0, page.y ?? 0);
  }, [page]);

  function record(next: Page, push: boolean) {
    const old = history.state?.section;
    const id = !push && historyPages.has(old) ? old : crypto.randomUUID();
    historyPages.set(id, next);
    const url = location.pathname + location.search + (next.open ? "#" + next.book.area : next.requests ? "#" + next.requests : buyer ? "#schedule" : "");
    if (push) history.pushState({ section: id }, "", url);
    else history.replaceState({ section: id }, "", url);
  }
  function navigate(next: Page, push = false) {
    if (push) record({ ...page, y: window.scrollY }, false);
    record(next, push);
    setPage(next);
  }
  useLayoutEffect(() => {
    if (buyer && daily) navigate({ open: false, book, requests: "requests", daily }, true);
  }, [buyer, daily]);
  useLayoutEffect(() => {
    if (scheduleJump) navigate({ open: false, book }, open || !!requests);
  }, [scheduleJump]);
  function change(next: IndexState, push = false) {
    const same = book.area === next.area && book.foodGroup === next.foodGroup && book.id === next.id && book.section === next.section && book.q === next.q;
    navigate({ open: true, book: next, canBack: push || (!!next.id && !!page.canBack), y: same ? window.scrollY : 0 }, push);
  }
  function list() {
    change({ ...book, id: undefined, parent: undefined });
  }
  function showBook() {
    if (!open) navigate({ open: true, book }, true);
    else if (book.id) list();
    else window.scrollTo(0, 0);
  }
  function schedule(toTeam = false, today = false) {
    if (!select(toTeam, today)) return;
    if (open || requests) navigate({ open: false, book }, true);
    else window.scrollTo(0, 0);
  }
  function showRequests(section: RequestPage, resetDay = false) {
    if (buyer && section === "requests" && (resetDay || section === requests)) {
      navigate({ open: false, book, requests: section, daily: { day: today, key: crypto.randomUUID() } }, section !== requests);
    } else if (section !== requests) navigate({ open: false, book, requests: section }, true);
    else window.scrollTo(0, 0);
  }
  function tab(current: boolean) {
    return { className: current ? "active" : "", "aria-current": current ? "page" as const : undefined };
  }
  return (
    <>
      <header className={"site-header shifts-head" + (buyer ? " buyer-head" : "")}>
        <div className="frame head">
          <button className="home" aria-label="Сегодня" onClick={() => buyer ? showRequests("requests", true) : schedule(false, true)}>
            <Brand />
          </button>
          <nav aria-label="Разделы">
            {buyer && <>
              <button {...tab(requests === "requests")} onClick={() => showRequests("requests")}>{buyerTitles.requests}</button>
              <button {...tab(requests === "history")} onClick={() => showRequests("history")}>{buyerTitles.history}</button>
            </>}
            <button {...tab(!open && !requests && !team)} onClick={() => schedule()}>График</button>
            {buyer ? <button {...tab(requests === "settings")} onClick={() => showRequests("settings")}>{buyerTitles.settings}</button>
              : <>
                <button {...tab(open)} onClick={showBook}>Техкарты</button>
                <button {...tab(!!requests)} onClick={() => showRequests("requests")}>Заявки</button>
              </>}
            {admin && (
              <button {...tab(!open && !requests && team)} aria-label="Команда" disabled={busy} onClick={() => schedule(true)}>
                <UsersRound aria-hidden="true" /><span>Команда</span>
              </button>
            )}
          </nav>
          <div className="account">{controls}</div>
        </div>
      </header>
      {/* The buyer starts in requests. Measure the schedule on its first visible render. */}
      <main className="frame workspace" hidden={open || !!requests}>{buyer && requests ? null : children}</main>
      {requests && <DraftContext.Provider value={drafts}>
        <Requests key={page.daily?.key} initialDay={page.daily?.day} section={requests} openSettings={() => showRequests("settings")}
          {...{ account, admin, buyer, supplies, today, onRead, offline }} />
      </DraftContext.Provider>}
      <main ref={library} className="frame library" hidden={!open}>
        <Handbook account={account} admin={admin} active={open} state={book} change={change}
          version={supplies?.version} scrollY={page.y}
          back={() => page.canBack ? history.back() : list()} />
      </main>
    </>
  );
}
