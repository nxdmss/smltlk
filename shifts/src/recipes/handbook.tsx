import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { academyApi, getRecipes } from "../app/api";
import { initialBook, Library, type IndexState } from "./library";
import type { RecipeBook } from "./catalog";
import type { Academy, FoodBook, RegulationBook } from "./academy";
import { Training } from "./training";
import { Foods } from "./foods";
import { Regulations } from "./regulations";

export type Navigation = {
  account: string;
  state: IndexState;
  change: (next: IndexState, push?: boolean) => void;
  back: () => void;
};
type Props = Navigation & {
  active: boolean; admin: boolean; version?: number; scrollY?: number; today: string; preferredZone: string;
};
const titles = { techcards:"Напитки", food:"Еда и десерты", regulations:"Регламент", training:"Обучение", knowledge:"Библиотека знаний" };

export function Handbook({ active, admin, version, scrollY, today, preferredZone, ...nav }: Props) {
  const { account, state, change, back } = nav;
  const { area, id } = state;
  const groups = useRef<HTMLDivElement>(null);
  const section = area === "knowledge" ? "training" : area;
  const [book, setBook] = useState<RecipeBook>();
  const [school, setSchool] = useState<Academy>();
  const [food, setFood] = useState<FoodBook>();
  const [regulations, setRegulations] = useState<RegulationBook>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  // A refresh launched before a successful grade or edit must not undo the newer result.
  const mutation = useRef({training:0, food:0, techcards:0, regulations:0});
  const ready = Boolean({food, training:school, techcards:book, regulations}[section]);
  const catalogVersion = section === "food" ? version : undefined;
  useEffect(() => {
    if (!active) return;
    const revision = mutation.current[section];
    let activeRequest = true;
    const current = () => activeRequest && revision === mutation.current[section];
    setError("");
    async function read() {
      if (section === "food") {
        const value = await academyApi.food(account);
        if (current()) setFood(value);
      } else if (section === "regulations") {
        const value = await academyApi.regulations(account);
        if (current()) setRegulations(value);
      } else if (section === "training") {
        const value = await academyApi.load(account);
        if (current()) setSchool(value);
      } else if (!book) {
        const value = await getRecipes();
        if (current()) setBook(value);
      }
    }
    read().catch(e => {
      if (current()) setError(e instanceof TypeError ? "Проверьте соединение и попробуйте ещё раз." :
        e.message || "Не удалось открыть раздел.");
    });
    return () => { activeRequest = false; };
  }, [active, section, account, retry, catalogVersion, book]);

  useLayoutEffect(() => {
    if (!active) return;
    const name = area === "techcards" ? book?.cards.find(c => c.id === id)?.name :
      area === "food" ? food?.cards.find(c => c.id === id)?.name :
      school?.courses.flatMap(c => c.lessons).find(l => l.id === id)?.title;
    document.title = (name ? name + " · " : "") + (area === "techcards" ? "Техкарты" : titles[area]) + " · Small Talk";
  }, [active, area, id, book, food, school]);
  useLayoutEffect(() => {
    if (active && ready && scrollY) window.scrollTo(0,scrollY);
  }, [active, ready, scrollY]);
  useEffect(() => {
    if (!active || section === "techcards") return;
    function press(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (id) back();
      else if (state.q) change({...state,q:""});
    }
    document.addEventListener("keydown",press);
    return () => document.removeEventListener("keydown",press);
  });

  // Restore a scrolled category on return from a card without moving the whole page.
  useLayoutEffect(() => {
    if (!active || id || !ready) return;
    const button = groups.current?.querySelector<HTMLButtonElement>(".sheet-groups [aria-pressed=true]");
    const row = button?.parentElement;
    if (!button || !row || row.scrollWidth <= row.clientWidth) return;
    const bounds = row.getBoundingClientRect();
    const item = button.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      row.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [active, ready, area, id, state.section, state.foodGroup]);

  if (!active && !ready) return null;
  return <div ref={groups}>
    {!id && <div className="book-nav" role="group" aria-label="База знаний">
      {(["techcards","food","regulations","training","knowledge"] as const).map(key =>
        <button key={key} aria-pressed={area === key} aria-label={titles[key]}
          onClick={() => change(initialBook(key))}>
          {key === "food" ? "Еда" : key === "knowledge" ? "Библиотека" : titles[key]}
        </button>)}
    </div>}
    {error ? <div className="book-status" role="alert">
      {error}<button className="secondary" onClick={() => setRetry(n => n + 1)}>Повторить</button>
    </div> : !ready ? <div className="book-status" role="status">Загружаем…</div> :
      section === "techcards" && book ? <Library {...nav} data={book} active={active}/> :
      section === "regulations" && regulations ? <Regulations documents={regulations.documents}
        account={account} today={today} preferredZone={preferredZone}/> :
      section === "food" && food ? <Foods {...nav} key={id} admin={admin} data={food} update={value => { mutation.current.food++; setFood(value); }} reload={() => setRetry(n => n+1)}/> :
      school && <Training {...nav} data={school} update={progress => { mutation.current.training++; setSchool(prev => prev && {...prev,progress}); }}/>}
  </div>;
}
