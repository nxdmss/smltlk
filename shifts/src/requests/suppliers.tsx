import { useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { newPasswordError, passwordHint, passwordMin } from "@/lib/password";
import { suppliesApi } from "../app/api";
import { Message, Modal } from "../app/ui";
import { type Catalog, type Product, poolOf } from "./model";
import { phoneNumber, type Directory, type Supplier } from "./purchasing";
import { message } from "./report";

export function Suppliers({ catalog, admin, reload }: { catalog: Catalog; admin: boolean; reload: () => void }) {
  const [directory, setDirectory] = useState<Directory>();
  const [edit, select] = useState<Supplier>();
  const [access, show] = useState(false);
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const items = catalog.items.filter(p => poolOf(p.group) === "shop");
  useEffect(() => {
    let current = true;
    fail("");
    suppliesApi.directory().then(result => { if (current) setDirectory(result); },
      e => { if (current) fail(message(e)); });
    return () => { current = false; };
  }, [catalog.version, retry]);
  const unassigned = items.filter(p => !directory?.suppliers.some(s => s.products.includes(p.id)));
  return <>
    <div className="buy-toolbar">
      <h2>Поставщики</h2>
      {admin && document.documentElement.dataset.access === "password" &&
        <button className="secondary" onClick={() => show(true)}>Доступ Камиллы</button>}
      <button className="primary" disabled={!directory}
        onClick={() => select({ id: "", name: "", phone: "", products: [] })}><Plus/>Поставщик</button>
    </div>
    {error && <div className="rq-retry"><Message error={error}/>
      <button className="secondary" onClick={() => refresh(n => n + 1)}>Повторить</button></div>}
    {directory && <>
      <div className="buy-directory">
        {directory.suppliers.map(s => <button key={s.id} onClick={() => select(s)}>
          <b>{s.name}</b><ChevronRight/>
          <span>{s.phone ? "+" + s.phone : "Выбор чата в WhatsApp"}</span>
          <p>{items.filter(p => s.products.includes(p.id)).map(p => p.name).join(" · ") || "Выберите товары"}</p>
        </button>)}
      </div>
      {unassigned.length > 0 && <div className="buy-missing"><h3>Без поставщика</h3>
        <p>{unassigned.map(p => p.name).join(" · ")}</p></div>}
      {edit && <SupplierForm {...{ items, directory }} initial={edit} close={() => select(undefined)}
        refresh={() => { reload(); refresh(n => n + 1); }}
        saved={value => { setDirectory(value); select(undefined); }}/>}
    </>}
    {access && <BuyerAccess onClose={() => show(false)} />}
  </>;
}

function SupplierForm({ initial, directory, items, close, saved, refresh }: {
  initial: Supplier; directory: Directory; items: Product[]; close: () => void;
  saved: (next: Directory) => void; refresh: () => void;
}) {
  const [entry, update] = useState({ ...initial, phone: initial.phone ? "+" + initial.phone : "" });
  const [remove, setRemove] = useState(false);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  async function save() {
    if (busy || stale) return;
    setBusy(true);
    try {
      if (!remove) phoneNumber(entry.phone);
      saved(await suppliesApi.supplier(directory, entry, remove));
    } catch (e) {
      if ((e as {status?: number}).status === 409) { setStale(true); refresh(); }
      fail(message(e));
      setBusy(false);
    }
  }
  return <Modal title={remove ? "Убрать поставщика?" : initial.id ? "Поставщик" : "Новый поставщик"}
    onClose={() => !busy && close()}>
    <form className="rq-modal rq-edit-form" onSubmit={e => { e.preventDefault(); void save(); }}>
      {remove ? <p>Товары «{initial.name}» останутся в каталоге без поставщика.</p> : <>
        <label>Название<input value={entry.name} required maxLength={64}
          onChange={e => update({ ...entry, name: e.target.value })}/></label>
        <label>Номер WhatsApp · необязательно<input value={entry.phone} type="tel" placeholder="Выбор чата при отправке" maxLength={32}
          onChange={e => update({ ...entry, phone: e.target.value })}/></label>
        <div className="buy-pick">
          <h3>Товары · {entry.products.length}</h3>
          {items.map(p => {
            const owner = directory.suppliers.find(s => s.id !== entry.id && s.products.includes(p.id));
            const checked = entry.products.includes(p.id);
            return <label key={p.id}>
              <input type="checkbox" checked={checked} onChange={() => update({ ...entry, products: checked ?
                entry.products.filter(id => id !== p.id) : [...entry.products, p.id] })}/>
              <span>{p.name}{owner && <small>{checked ? "Перенести от " : ""}{owner.name}</small>}</span>
            </label>;
          })}
        </div>
      </>}
      <Message error={error}/>
      <div className="rq-actions">
        <button type="button" className="secondary" disabled={busy}
          onClick={() => initial.id ? setRemove(!remove) : close()}>{!initial.id ? "Отмена" : remove ? "Назад" : "Убрать"}</button>
        <button type="submit" className={remove ? "danger" : "primary"} disabled={busy || stale}>
          {remove ? "Убрать поставщика" : "Сохранить"}
        </button>
      </div>
    </form>
  </Modal>;
}

function BuyerAccess({ onClose }: { onClose: () => void }) {
  const [active, setActive] = useState<boolean>();
  const [pin, setPin] = useState("");
  const [disable, setDisable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [done, finish] = useState("");
  useEffect(() => {
    suppliesApi.access().then(status => {
      setActive(status.active);
      setPin(status.code ?? "");
    }, e => fail(message(e)));
  }, []);
  async function submit(form: FormData) {
    if (busy || active === undefined) return;
    const password = String(form.get("password"));
    if (!disable) {
      const problem = newPasswordError(password);
      if (problem) return fail(problem);
      if (password !== form.get("repeat")) return fail("Пароли не совпадают.");
    }
    setBusy(true);
    try {
      if (disable) await suppliesApi.access(true);
      else await suppliesApi.setAccess(pin, password);
      finish(disable ? "Доступ отключён. Заявки сохранены." : "Доступ сохранён. Камилла может войти по коду и паролю.");
    } catch (e) { fail(message(e)); }
    finally { setBusy(false); }
  }
  return <Modal title="Доступ Камиллы" onClose={() => !busy && onClose()}>
    {done ? <div className="rq-modal rq-edit-form"><p role="status">{done}</p>
      <button className="primary" onClick={onClose}>Готово</button></div> :
      <form className="rq-modal rq-edit-form" onInput={() => fail("")}
        onSubmit={e => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
        {disable ? <p>Завершить все сеансы Камиллы и отключить вход?</p> : active !== undefined && <>
          <p>{active ? "Вход включён. Смена данных завершит все сеансы Камиллы." :
            "Отдельный вход для закупок и просмотра общего графика. В списке сотрудников Камилла не появится."}</p>
          <label>Код входа<input value={pin} required inputMode="numeric" pattern="[0-9]{3}" maxLength={3}
            placeholder="3 цифры" autoComplete="off" onChange={e => setPin(e.target.value)}/></label>
          <label>Новый пароль<input name="password" type="password" required minLength={passwordMin}
            placeholder={passwordHint} autoComplete="new-password" /></label>
          <label>Повторите пароль<input name="repeat" type="password" required autoComplete="new-password"/></label>
        </>}
        <Message error={error}/>
        <div className="rq-actions">
          <button type="button" className="secondary" disabled={busy}
            onClick={() => { fail(""); active ? setDisable(!disable) : onClose(); }}>
            {disable ? "Назад" : active ? "Отключить" : "Отмена"}
          </button>
          <button type="submit" className={disable ? "danger" : "primary"} disabled={busy || active === undefined}>
            {disable ? "Отключить вход" : active ? "Сохранить" : "Включить вход"}
          </button>
        </div>
      </form>}
  </Modal>;
}
