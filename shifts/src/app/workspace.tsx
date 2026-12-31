import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { UsersRound } from "lucide-react";
import { Requests } from "../requests/requests";
import type { SupplyState } from "../requests/model";
import { Brand } from "./ui";
import { getRecipes } from "./api";
import { Library, initialBook, type IndexState } from "../recipes/library";
import { protectRecipes, recipeMark } from "../recipes/privacy";
import type { RecipeBook } from "../recipes/catalog";

type Page = { open: boolean; requests?: boolean; book: IndexState; y?: number; canBack?: boolean };
const fromURL = (): Page => ({
  open: location.hash === "#techcards",
  requests: location.hash === "#requests",
  book: initialBook(),
});

type Props = {
  account: string;
  viewer: string;
  supplies?: SupplyState;
  now: string;
  onRead: (id: number) => void;
  controls: ReactNode;
  children: ReactNode;
  admin: boolean;
  team: boolean;
  busy: boolean;
  select: (team: boolean, today: boolean) => boolean;
};

// Mount once per signed-in account. The schedule remains mounted so opening
// a recipe doesn't lose the selected month, scrollable grid or pending edits.
export function Workspace({ account, viewer, supplies, now, onRead, controls, children, admin, team, busy, select }: Props) {
  const today = now.slice(0, 10);
  const [page, setPage] = useState(fromURL);
  const [data, setData] = useState<RecipeBook>();
  const [failure, setFailure] = useState("");
  const [retry, setRetry] = useState(0);
  const { open, book, requests } = page;
  const library = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open && library.current) return protectRecipes(library.current);
  }, [open]);
  useLayoutEffect(() => {
    const root = library.current;
    if (!open || !root) return;
    root.style.setProperty("--recipe-mark", recipeMark(viewer, now));
    return () => { root.style.removeProperty("--recipe-mark"); };
  }, [open, viewer, now]);
  // Browser history has only a pointer. Search terms and recipes stay in memory.
  const [historyPages] = useState(() => new Map<string, Page>());
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function pop() {
      setPage(historyPages.get(history.state?.section) ?? fromURL());
    }
    window.addEventListener("popstate", pop);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", pop);
      document.title = "Смены · Small Talk";
    };
  }, [historyPages]);
  useEffect(() => {
    if (!open || data) return;
    let current = true;
    setFailure("");
    getRecipes().then(
      result => { if (current) setData(result); },
      error => {
        if (current) setFailure(error instanceof TypeError
          ? "Проверьте соединение и попробуйте ещё раз."
          : error.message || "Не удалось открыть техкарты.");
      },
    );
    return () => { current = false; };
  }, [open, data, retry]);
  useLayoutEffect(() => {
    const name = open && data?.cards.find(c => c.id === book.id)?.name;
    document.title = requests ? "Заявки · Small Talk" : open
      ? (name ? name + " · " : "") + "Техкарты · Small Talk"
      : "Смены · Small Talk";
    window.scrollTo(0, page.y ?? 0);
  }, [page, data]);

  function record(next: Page, push: boolean) {
    const old = history.state?.section;
    const id = !push && historyPages.has(old) ? old : crypto.randomUUID();
    historyPages.set(id, next);
    const url = location.pathname + location.search + (next.open ? "#techcards" : next.requests ? "#requests" : "");
    if (push) history.pushState({ section: id }, "", url);
    else history.replaceState({ section: id }, "", url);
  }
  function navigate(next: Page, push = false) {
    if (push) record({ ...page, y: window.scrollY }, false);
    record(next, push);
    setPage(next);
  }
  function change(next: IndexState, push = false) {
    const same = book.id === next.id && book.section === next.section && book.q === next.q;
    navigate({ open: true, book: next, canBack: push || (same && page.canBack), y: same ? window.scrollY : 0 }, push);
  }
  function list() {
    change({ ...initialBook(), section: book.section, q: book.q });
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
  function tab(current: boolean) {
    return { className: current ? "active" : "", "aria-current": current ? "page" as const : undefined };
  }
  return (
    <>
      <header className="site-header shifts-head">
        <div className="frame head">
          <button className="home" aria-label="Сегодня" onClick={() => schedule(false, true)}>
            <Brand />
          </button>
          <nav aria-label="Разделы">
            <button {...tab(!open && !requests && !team)} onClick={() => schedule()}>График</button>
            <button {...tab(open)} onClick={showBook}>Техкарты</button>
            <button {...tab(!!requests)} onClick={() => requests ? window.scrollTo(0, 0) : navigate({ open: false, book, requests: true }, true)}>
              Заявки
            </button>
            {admin && (
              <button {...tab(!open && !requests && team)} aria-label="Команда" disabled={busy} onClick={() => schedule(true)}>
                <UsersRound aria-hidden="true" /><span>Команда</span>
              </button>
            )}
          </nav>
          <div className="account">{controls}</div>
        </div>
      </header>
      <main className="frame workspace" hidden={open || requests}>{children}</main>
      {requests && <Requests {...{ account, admin, supplies, today, onRead }} />}
      <main ref={library} className="frame library" hidden={!open}>
        {data ? (
          <Library account={account} data={data} active={open} state={book} change={change}
            back={() => page.canBack ? history.back() : list()} />
        ) : open && (
          <div className="book-status" role="status">
            {failure || "Загружаем техкарты…"}
            {failure && <button className="secondary" onClick={() => setRetry(n => n + 1)}>Повторить</button>}
          </div>
        )}
      </main>
    </>
  );
}
