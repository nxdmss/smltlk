import { useState } from "react";
import { ChevronLeft, ArrowUpRight, Pencil } from "lucide-react";
import { academyApi } from "../app/api";
import { Modal } from "../app/ui";
import { matches, type FoodBook, type FoodCard, type FoodGroup } from "./academy";
import type { Navigation } from "./handbook";
import { Lookup } from "./library";

const sections = {
  food:["Еда", "Выпечка и еда", "classic"],
  desserts:["Десерты", "Десерты", "new"],
  cookies:["Печенье", "Печенье", "sweet"],
  fruit:["Фрукты", "Фрукты и ягоды", "cold"],
  bottles:["В бутылках", "Напитки в бутылках", "tea"],
} as const;
const groups = Object.keys(sections) as FoodGroup[];
type Props = Navigation & {
  admin: boolean; data: FoodBook; update: (value: FoodBook) => void; reload: () => void;
};

function EditFood({card, account, close, update, reload}: Pick<Props, "account" | "update" | "reload"> & {
  card: FoodCard; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState("");
  const [stale,setStale] = useState(false);
  async function save(form: FormData) {
    if (busy || stale) return;
    setBusy(true);
    setError("");
    try {
      update(await academyApi.edit(account, {
        id:card.id, version:card.version, description:String(form.get("description")),
        ingredients:String(form.get("ingredients")), shelf:String(form.get("shelf")),
      }));
      close();
    } catch (e) {
      setBusy(false);
      setStale((e as {status?:number}).status === 409);
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Не удалось сохранить. Проверьте соединение и повторите.");
    }
  }
  return <Modal title={card.name} onClose={() => !busy && close()} small>
    <form className="food-editor" onSubmit={e => {e.preventDefault(); void save(new FormData(e.currentTarget));}}>
      <label>Описание<textarea name="description" rows={3} maxLength={1200} defaultValue={card.description}/></label>
      <label>Состав<textarea name="ingredients" rows={3} maxLength={1200} defaultValue={card.ingredients}/></label>
      <label>Срок и условия хранения<textarea name="shelf" rows={2} maxLength={180} defaultValue={card.shelf}/></label>
      <p className="sheet-note">Сверьте данные с маркировкой и документами поставщика. Неизвестные значения оставьте пустыми. Изменения увидит вся команда.</p>
      {error && <p role="alert">{error}</p>}
      {stale ? <button type="button" className="secondary" onClick={() => {close();reload();}}>Загрузить свежую карточку</button>
        : <button className="primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить"}</button>}
    </form>
  </Modal>;
}

export function Foods({state,change,back,data,admin,account,update,reload}: Props) {
  const [editing,setEditing] = useState<FoodCard>();
  const {foodGroup,q,id} = state;
  const card = data.cards.find(item => item.id === id);
  if (id && !card) return <div className="book-status">Товар больше не в списке.<button className="secondary" onClick={back}>К списку</button></div>;
  if (card) return <article className="recipe-page food-page" data-group={sections[card.group][2]}>
    <div className="recipe-tools">
      <button onClick={back}><ChevronLeft/>К списку</button>
      {admin && <button onClick={() => setEditing(card)}><Pencil/>Изменить</button>}
    </div>
    <div className="recipe-heading">
      <p>{sections[card.group][1]}</p>
      <h1>{card.name}</h1>
    </div>
    <div className="recipe-body">
      <div>
        <h2>Описание</h2>
        <p>{card.description || "Описание уточняется."}</p>
        <h2>Состав</h2>
        <p>{card.ingredients || "Уточните состав у поставщика."}</p>
        <p className="sheet-note">Состав может быть неполным. Перед ответом про аллергены проверьте этикетку и риск перекрёстного контакта.</p>
      </div>
      <div className="food-shelf">
        <h2>Срок хранения</h2>
        <strong>{card.shelf || "Уточнить по этикетке"}</strong>
        <p className="sheet-note">Сверьте дату, условия и срок годности с маркировкой партии. Если данных нет или они расходятся, снимите товар с витрины до уточнения у старшего.</p>
      </div>
    </div>
    {editing && <EditFood card={editing} close={() => setEditing(undefined)} {...{account,update,reload}}/>}
  </article>;

  const found = data.cards.filter(item => (!foodGroup || foodGroup === item.group) &&
    matches(q, item.name, item.ingredients, sections[item.group][1], item.shelf, item.description));
  return <>
    <div className="sheet-toolbar food-toolbar">
      <Lookup {...{state,change}} placeholder="Продукт или ингредиент"/>
      <div className="sheet-groups" role="group" aria-label="Группы товаров">
        {[undefined,...groups].map(group => <button key={group ?? "all"} aria-pressed={group === foodGroup}
          onClick={() => change({...state, foodGroup:group})}>{group ? sections[group][0] : "Все"}</button>)}
      </div>
    </div>
    {!found.length && <div className="sheet-empty">
      <h2>Ничего не найдено</h2><p>Попробуйте другое название или посмотрите все группы.</p>
      <button onClick={() => change({...state,foodGroup:undefined,q:""})}>Все товары</button>
    </div>}
    {groups.map(key => {
      const members = found.filter(item => item.group === key);
      if (!members.length) return null;
      return <section className="menu-sheet" data-group={sections[key][2]} key={key}>
        <h2>{sections[key][1]}</h2>
        <div className="recipe-grid">{members.map(item =>
          <button className="menu-cell food-cell" key={item.id} onClick={() => change({...state,id:item.id},true)}>
            <span className="cell-caption"><span>{item.name}</span></span>
            <span className="cell-recipe">
              <span className="food-time">Срок хранения<ArrowUpRight aria-hidden="true"/></span>
              <b>{item.shelf || "Уточнить"}</b>
            </span>
          </button>)}</div>
      </section>;
    })}
    {!!found.length && <p className="sheet-note">Список объединяет памятку витрины и товары из заявок. Срок всегда сверяйте с маркировкой партии.</p>}
  </>;
}
