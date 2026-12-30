import { useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { suppliesApi } from "../app/api";
import { Modal, Message } from "../app/ui";
import { categories, groups, names, units, unitLabel, type Catalog, type Product, type Pool, type Group, type Unit } from "./model";
import { message } from "./report";

export function ProductGroups({ items, pool, row }: {
  items: Product[]; pool: Pool; row: (p: Product) => ReactNode;
}) {
  const columns: Group[][] = pool === "workshop" ? [["bases", "bottles"], ["food"]] : [["desserts", "fruit"], ["cookies"]];
  const byGroup = (group: Group) => {
    const list = items.filter(p => p.group === group);
    return list.length ? <section key={group} className="rq-group">
      <h3>{groups[group]}</h3>
      {list.map(row)}
    </section> : null;
  };
  return <div className="rq-products">
    {columns.map(column => <div key={column[0]}>{column.map(byGroup)}</div>)}
  </div>;
}

type EditorProps = { catalog: Catalog; saved: (next: Catalog) => void; reload: () => void };
export function CatalogEditor({ catalog, saved, reload }: EditorProps) {
  const [pool, setPool] = useState<Pool>("workshop");
  const [edit, select] = useState<Product>();
  return <div className="rq-settings">
    <div className="rq-catalog-tools">
      <div role="group" className="rq-points" aria-label="Список товаров">
        <button aria-pressed={pool === "workshop"} onClick={() => setPool("workshop")}>Цех</button>
        <button aria-pressed={pool === "shop"} onClick={() => setPool("shop")}>{names.kamila}</button>
      </div>
      <button className="primary" onClick={() => select({ id:"", name:"", group: pool === "workshop" ? "food" : "desserts", unit:"шт" })}>
        <Plus/>Товар
      </button>
    </div>
    <p className="rq-explain">{pool === "workshop"
      ? "В цех заказывают поштучно. Здесь указаны единицы для инвентаризации."
      : "Эти товары сотрудники отмечают в остатках для Камиллы на всех точках."}</p>
    <ProductGroups items={catalog.items} pool={pool} row={p =>
      <button className="rq-edit" key={p.id} onClick={() => select(p)}>
        <span>{p.name}</span><small>{unitLabel(p.unit)}</small><Pencil/>
      </button>}/>
    {edit && <EditProduct {...{ pool, reload }} product={edit} version={catalog.version}
      close={() => select(undefined)} saved={next => { saved(next); select(undefined); }}/>}
  </div>;
}

function EditProduct({ pool, product, version, saved, close, reload }: Omit<EditorProps, "catalog"> & {
  pool: Pool; product: Product; version: number; close: () => void;
}) {
  const [name, rename] = useState(product.name);
  const [unit, setUnit] = useState(product.unit);
  const [group, setGroup] = useState(product.group);
  const [removing, remove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [stale, setStale] = useState(false);
  async function save() {
    if (busy || stale) return;
    setBusy(true);
    fail("");
    try {
      saved(await suppliesApi.edit(version, { id: product.id, item: removing ? undefined : { name, unit, group } }));
    } catch (e) {
      if ((e as {status?: number}).status === 409) { setStale(true); reload(); }
      fail(message(e));
      setBusy(false);
    }
  }
  return <Modal title={removing ? "Убрать товар?" : product.id ? "Изменить товар" : "Новый товар"} small onClose={() => !busy && close()}>
    <form className="rq-modal rq-edit-form" onSubmit={e => { e.preventDefault(); void save(); }}>
      {removing ? <p>«{product.name}» исчезнет {pool === "workshop" ? "из заказа в цех и инвентаризации" : "из остатков для Камиллы"}. Отправленные заявки сохранятся.</p> : <>
        <label>Название<input autoFocus maxLength={64} required value={name} onChange={e => rename(e.target.value)}/></label>
        <label>Группа<select value={group} onChange={e => setGroup(e.target.value as Group)}>
          {categories[pool].map(g => <option key={g} value={g}>{groups[g]}</option>)}
        </select></label>
        <label>{pool === "workshop" ? "Единица для инвентаризации" : "Единица измерения"}<select value={unit} onChange={e => setUnit(e.target.value as Unit)}>
          {units.map(u => <option key={u} value={u}>{unitLabel(u)}</option>)}
        </select></label>
      </>}
      <Message error={error}/>
      <div className="rq-actions">
        {removing ? <button type="button" className="secondary" disabled={busy} onClick={() => remove(false)}>Назад</button>
          : product.id && <button type="button" disabled={busy || stale} className="rq-delete" onClick={() => remove(true)}><Trash2/>Убрать</button>}
        <button type="submit" className={removing ? "danger" : "primary"} disabled={busy || stale || (!removing && !name.trim())}>
          {removing ? "Убрать товар" : "Сохранить"}
        </button>
      </div>
    </form>
  </Modal>;
}
