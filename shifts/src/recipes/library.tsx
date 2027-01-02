import { useState, useMemo, useRef, useEffect, useLayoutEffect } from "react";
import { Bookmark, ChevronLeft, Search, X } from "lucide-react";
import { groups, type Group, type RecipeBook, type Card } from "./catalog";
import { indexCards } from "./measures";
import { sheetEntries, arrange } from "./sheet";
import type { FoodGroup } from "./academy";
import { Recipe } from "./recipe";

const groupKeys = Object.keys(groups) as Group[];
type Section = Group | "all" | "saved";
const compact = { ...groups, cold: "Холодные", sweet: "Сладкие", tea: "Чаи" };
const tabs: ("all"|Group)[] = ["all", ...groupKeys];

function getSaved(prefKey: string, byId: Map<string, Card>): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(prefKey) ?? "[]");
    if (Array.isArray(list)) return list.filter(id => byId.has(id));
  } catch {}
  return [];
}

export type Area = "techcards" | "training" | "knowledge" | "food" | "regulations";
export type IndexState = {
  area: Area;
  level?: string;
  foodGroup?: FoodGroup;
  section: Section; q: string; id?: string; parent?: string; times: number; variant: number;
};
export function initialBook(area: Area = "techcards"): IndexState {
  return { area, section:"all", q:"", times:1, variant:0 };
}
type Props = {
  account: string; data: RecipeBook; active: boolean; state: IndexState;
  change: (state: IndexState, push?: boolean) => void; back: () => void;
};

export function Library({account, data, active, state, change, back}: Props) {
  const { cards, reference } = data;
  const { byId, search } = useMemo(() => indexCards(cards), [cards]);
  const prefKey = "st-shifts.recipe-bookmarks.1." + account;
  const [saved, setSaved] = useState(() => getSaved(prefKey, byId));
  const input = useRef<HTMLInputElement>(null);
  const focusAfterClose = useRef(false);
  const { section, q, id, parent, times, variant } = state;
  const searching = !!q.trim();
  const favorites = section === "saved" && !searching;
  const card = id ? byId.get(id) : undefined;

  const sections = useMemo(() => {
    const found = searching ? search(q) : cards;
    return groupKeys.flatMap(group => {
      if (!searching && section !== "all" && !favorites && section !== group) return [];
      const members = found.filter(c => c.group === group && (!favorites || saved.includes(c.id)));
      const entries = (searching ? members : arrange(members, group))
        .flatMap(c => sheetEntries(c,q).map(entry => ({id:c.id,...entry})));
      return entries.length ? [{ group, entries }] : [];
    });
  }, [cards, search, section, q, searching, favorites, saved]);

  function filter(key: Section) {
    change({...initialBook(), section:key});
  }
  function find(value: string) {
    change({...initialBook(), section, q:value});
  }
  function open(next: string, size: number) {
    change({...state, id:next, times:1, variant:size, parent:card?.id}, true);
  }
  function toggle() {
    if (!card) return;
    const updated = saved.includes(card.id) ? saved.filter(k => k !== card.id) : [...saved,card.id];
    setSaved(updated);
    try { localStorage.setItem(prefKey,JSON.stringify(updated)); } catch {}
  }
  useLayoutEffect(() => {
    if (active && !card && focusAfterClose.current) {
      focusAfterClose.current = false;
      input.current?.focus();
      input.current?.select();
    }
  }, [active,card]);
  useEffect(() => {
    if (!active) return;
    function press(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]") || e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        if (card) {
          focusAfterClose.current = true;
          find(q);
        } else {
          input.current?.focus();
          input.current?.select();
        }
      }
      if (e.key === "Escape") {
        if (card) back();
        else if (q) find("");
        else input.current?.blur();
      }
    }
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  });

  if (card) {
    const pinned = saved.includes(card.id);
    return <div className="recipe-page" data-group={card.group}>
      <div className="recipe-tools">
        <button type="button" onClick={back}><ChevronLeft />{parent ? "К рецепту" : "К списку"}</button>
        <button type="button" onClick={toggle} aria-pressed={pinned}
          aria-label={pinned ? "Убрать из избранного" : "В избранное"}>
          <Bookmark fill={pinned ? "currentColor" : "none"} />
          {pinned ? "В избранном" : "В избранное"}
        </button>
      </div>
      <Recipe key={card.id} card={card} times={times} variant={card.variants[variant] ? variant : 0}
        setTimes={n => change({...state, times:n})}
        setVariant={size => change({...state, variant:size})}
        openBase={key => open(key,0)} />
    </div>;
  }

  return <>
    <div className="sheet-toolbar">
      <div className="sheet-search">
        <Search aria-hidden="true" />
        <input ref={input} type="search" autoComplete="off" autoCorrect="off" spellCheck="false"
          aria-label="Найти напиток или ингредиент" placeholder="Напиток или ингредиент" value={q}
          onChange={e => find(e.target.value)} />
        {q && <button type="button" aria-label="Очистить поиск" onClick={() => {find(""); input.current?.focus();}}><X /></button>}
      </div>
      <div className="sheet-groups" role="group" aria-label="Категории напитков">
        {tabs.map(key => <button key={key} type="button" aria-pressed={!searching && section === key}
          onClick={() => filter(key)} aria-label={key === "all" ? "Все" : groups[key]}>
          {key === "all" ? "Все" : compact[key]}
        </button>)}
      </div>
      <button type="button" className="sheet-pins" aria-pressed={favorites} aria-label="Избранное"
        title="Избранное" onClick={() => filter(favorites ? "all" : "saved")}>
        <Bookmark fill={favorites ? "currentColor" : "none"} />
      </button>
    </div>
    {!sections.length && <div className="sheet-empty">
      <h2>{searching ? "Ничего не найдено" : "Избранное пусто"}</h2>
      <p>{searching ? "Проверьте название или попробуйте другой ингредиент." : "Откройте рецепт и нажмите «В избранное»."}</p>
      <button type="button" onClick={() => filter("all")}>Все напитки</button>
    </div>}
    {sections.map(({group,entries}) => <section key={group} className="menu-sheet" data-group={group}
      aria-labelledby={"group-" + group}>
      <h2 id={"group-" + group}>{groups[group]}</h2>
      <div className="recipe-grid">
        {entries.map(entry => <button className="menu-cell" key={entry.id + "-" + entry.variant}
          type="button" onClick={() => open(entry.id,entry.variant)}
          aria-label={entry.title} aria-describedby={"items-" + entry.id + "-" + entry.variant}>
          <span className="cell-caption"><span>{entry.title}</span></span>
          <span className="cell-recipe" id={"items-" + entry.id + "-" + entry.variant}>
            {entry.rows.map((row,i) => <span className="cell-pair" key={i}>
              <span>{row.name}</span>
              <b className={row.measured ? undefined : "unspecified"}>{row.value}</b>
            </span>)}
            {entry.temperature && <span className="cell-pair"><span>Нагрев</span><b>{entry.temperature}</b></span>}
          </span>
        </button>)}
      </div>
      {reference[group] && !searching && !favorites && <p className="sheet-note">{reference[group]}</p>}
    </section>)}
  </>;
}

export function Lookup({state,change,placeholder}: Pick<Props, "state" | "change"> & {placeholder:string}) {
  return <div className="sheet-search">
    <Search aria-hidden="true"/>
    <input type="search" autoComplete="off" autoCorrect="off" spellCheck="false" aria-label={placeholder}
      placeholder={placeholder} value={state.q} onChange={e => change({...state, q:e.target.value})}/>
    {state.q && <button aria-label="Очистить поиск" onClick={() => change({...state,q:""})}><X/></button>}
  </div>;
}
