import { useEffect, useMemo, useRef, useState } from "react";
import { fullDay, locationName, monthTitle, startOfMonth, type View } from "@/lib/schedule";
import { readXlsx } from "@/lib/sheet-xlsx";
import { delimitedSheet, schedules, type SheetSchedule } from "@/lib/sheet-roster";
import { sheetPeople } from "@/lib/sheet-people";
import { sheetPreview, type SheetEdit } from "@/lib/sheet-preview";
import { fetchSheet, googleSheetId, maxSheetBytes, sheetLink } from "@/lib/sheet-source";
import { Modal, Message } from "./ui";
import type { Mutate } from "./page";

type Props = {
  view:View; focus:string; busy:boolean; mutate:Mutate; close:()=>void; saved:(day:string)=>void;
};
type Source = {sheets:SheetSchedule[]; id?:string; name:string};
const periods = ["Первая","Вторая","Полная"];
const tabs = {check:"Проверить",ready:"К добавлению",other:"Пропуски"} as const;
type Tab = keyof typeof tabs;

export function SheetImport({ view,focus,busy,mutate,close,saved }:Props) {
  const [link,setLink] = useState(view.sheetSource ? sheetLink(view.sheetSource)+"/edit" : "");
  const [source,setSource] = useState<Source>();
  const [sheetIndex,setSheetIndex] = useState(0);
  const [month,setMonth] = useState("");
  const [edits,setEdits] = useState(new Map<string,SheetEdit>());
  const [tab,setTab] = useState<Tab>();
  const [limit,setLimit] = useState(20);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [editing,setEditing] = useState("");
  const controller=useRef<AbortController | null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const file=useRef<HTMLInputElement>(null);
  const [paste,setPaste] = useState<string>();
  const directory=useMemo(()=>sheetPeople(view.people),[view.people]);
  const numbers=directory.staff.filter(p=>p.numbered);
  const sheet=source?.sheets[sheetIndex];
  const months=sheet ? [...sheet.months.keys()].sort().reverse() : [];
  const {review,change,issues}=useMemo(()=>sheetPreview(view,month,sheet?.months.get(month) ?? [],edits,directory),
    [view,month,sheet,edits,directory]);
  const warnings=sheet?.warnings.filter(w=>!w.months.length || w.months.includes(month)) ?? [];
  const repeats=review.filter(row=>row.status==="same").length;
  const ready=change.slots.length;
  const counts={ready,check:issues,other:review.length-ready-issues};
  const active=tab && counts[tab] ? tab : issues ? "check" : ready ? "ready" : "other";
  const visible=review.filter(row=>active==="other" ? !["check","ready"].includes(row.status) : row.status===active);
  const disabled=busy || loading;

  function reset(nextMonth:string) {
    setMonth(nextMonth);setError("");setLimit(20);setEdits(new Map());setTab(undefined);setEditing("");
  }
  function choose(book:Source,index:number) {
    const options=book.sheets[index].months;
    const desired=startOfMonth(focus);
    setSheetIndex(index);
    reset(options.has(desired) ? desired : [...options.keys()].sort().at(-1)!);
  }
  function revise(ref:string,patch:SheetEdit) {
    setError("");
    setEdits(current=>new Map(current).set(ref,{...current.get(ref),...patch}));
  }

  async function load(input?: File | string) {
    if (disabled || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const timer=window.setTimeout(()=>abort.abort(),15000);
    setLoading(true);setError("");
    try {
      let book:Source;
      if (typeof input==="string") {
        book={sheets:schedules([delimitedSheet(input)]), name:"Вставленные строки"};
      } else if (input) {
        if (input.size>maxSheetBytes) throw new Error("Выберите файл до 8 МБ.");
        const sheets=/\.xlsx$/i.test(input.name) ? await readXlsx(await input.arrayBuffer()) :
          [delimitedSheet(await input.text())];
        book={sheets:schedules(sheets),name:input.name};
      } else {
        const id=googleSheetId(link);
        const sheets=await readXlsx(await fetchSheet(id,abort.signal));
        book={sheets:schedules(sheets),id,name:"Google Таблицы"};
      }
      if (!abort.signal.aborted) {
        setSource(book);setPaste(undefined);
        const index=book.sheets.findIndex(s=>s.months.has(startOfMonth(focus)));
        choose(book,Math.max(index,0));
      }
    } catch (e) {
      setError((e as Error).message || "Не удалось прочитать график.");
    } finally {
      clearTimeout(timer);
      if (abort.signal.aborted) setError("Загрузка прервана. Повторите попытку или выберите файл.");
      controller.current=null;
      setLoading(false);
    }
  }
  async function remember(id:string|null) {
    setError("");
    try {
      if (await mutate({type:"sheetSource",id},id ? "Ссылка сохранена" : "Ссылка удалена")) {
        setLink(id ? sheetLink(id)+"/edit" : "");
      }
    } catch(e) {setError((e as Error).message);}
  }
  async function save() {
    if (busy || issues || !ready) return;
    setError("");
    try {
      if (await mutate(change,"График добавлен в черновик")) saved(review.find(r=>r.status==="ready")!.entry.day);
    } catch(e) {setError((e as Error).message);}
  }
  const forget=<button className="import-link" type="button" disabled={disabled} onClick={()=>void remember(null)}>Забыть ссылку</button>;
  return <Modal title="Импорт графика" onClose={close}>
    <div className="sheet-import">
      {!source || !sheet ? <>
        <form onSubmit={e=>{e.preventDefault();void load();}}>
          <label htmlFor="sheet-url">Ссылка на Google Таблицу</label>
          <div className="import-input">
            <input id="sheet-url" type="url" aria-label="Ссылка на Google Таблицу" value={link}
              placeholder="https://docs.google.com/…" maxLength={2048} autoComplete="off" disabled={disabled}
              onChange={e=>setLink(e.target.value)}/>
            <button type="submit" className="primary" disabled={disabled || !link.trim()}>{loading ? "Загрузка…" : "Загрузить"}</button>
          </div>
          {view.sheetSource && <div className="spread"><small>Ссылка сохранена</small>{forget}</div>}
        </form>
        <p>Если для просмотра нужен вход в Google, скачайте таблицу в Excel и выберите файл. Менять доступ не нужно.</p>
        <div className="import-actions">
          <button type="button" className="secondary" disabled={disabled} onClick={()=>file.current?.click()}>Excel или CSV</button>
          <input ref={file} type="file" hidden accept=".xlsx,.csv,.tsv" onChange={e=>{
            const selected=e.target.files?.[0];e.target.value="";
            if (selected) void load(selected);
          }}/>
          <button type="button" className="secondary" disabled={disabled}
            onClick={()=>setPaste(paste===undefined ? "" : undefined)} aria-expanded={paste!==undefined}>Вставить строки</button>
        </div>
        {paste!==undefined && <div className="import-paste">
          <p>Скопируйте список вместе с заголовками. Для сетки с объединениями выберите Excel.</p>
          <textarea value={paste} rows={4} maxLength={300000} aria-label="Строки графика"
            placeholder={"Дата\tТочка\tСмена\tПозиция\tИмя\n03.02.2027\tST-1\tПервая\tЭ\tМурад 1"}
            onChange={e=>setPaste(e.target.value)}/>
          <button type="button" className="primary" disabled={disabled || !paste.trim()} onClick={()=>void load(paste)}>Проверить строки</button>
        </div>}
        <details className="import-help">
          <summary>Как указать тёзок</summary>
          <p>В ячейке пишите имя с номером и позицию. Например, «Мурад 1 Э» или «Мурад 2 К». Номер сотрудника есть в его профиле в «Команде».</p>
          {numbers.map(p=><div key={p.id} className="spread"><b>{p.label}</b><span>{p.status}</span></div>)}
        </details>
        <details className="import-help">
          <summary>Формат таблицы</summary>
          <p>По ссылке и в Excel подойдёт ваша сетка ST-1…ST-4 с датами над точками. Первые две строки точки — первая смена, следующие две — вторая. Объединение средних строк — полная смена.</p>
          <p>Для списка используйте пять столбцов с заголовками «Дата», «Точка», «Смена», «Позиция», «Имя». Дата с годом, смена первая, вторая или полная. Позиция Э или К.</p>
        </details>
        <Message error={error}/>
      </> : <>
        <div className="spread">
          <b>{source.name}</b>
          <button type="button" className="import-link" disabled={busy}
            onClick={()=>{setSource(undefined);reset("");}}>Другой источник</button>
        </div>
        {source.id && <div className="spread">
          {view.sheetSource===source.id ? <><small>Ссылка сохранена</small>{forget}</> :
            <button type="button" className="import-link" disabled={busy} onClick={()=>void remember(source.id!)}>
              {view.sheetSource ? "Заменить сохранённую ссылку" : "Запомнить ссылку"}</button>}
        </div>}
        <div className="import-actions">
          {source.sheets.length>1 && <select aria-label="Лист" value={sheetIndex} disabled={busy}
            onChange={e=>choose(source,Number(e.target.value))}>
            {source.sheets.map((s,i)=><option key={i} value={i}>{s.name}</option>)}
          </select>}
          <select aria-label="Месяц импорта" value={month} disabled={busy} onChange={e=>reset(e.target.value)}>
            {months.map(m=><option key={m} value={m}>{monthTitle(m)}</option>)}
          </select>
        </div>
        <div className="spread import-total"><b>Записей в таблице</b><strong>{review.length}</strong></div>
        <div className="import-tabs" role="group" aria-label="Проверка графика">
          {(Object.keys(tabs) as Tab[]).map(t=><button type="button" key={t} aria-pressed={t===active} disabled={!counts[t]}
            onClick={()=>{setTab(t);setLimit(20);setEditing("");}}>
            <b>{counts[t]}</b>{tabs[t]}
          </button>)}
        </div>
        {repeats>0 && <p>Уже в графике · {repeats}. Повторно эти смены не добавятся.</p>}
        {active==="check" && <p>Выберите сотрудника и позицию для каждой спорной записи или пропустите её.</p>}
        {active==="other" && <p>Прошедшие смены, пропущенные строки и точные совпадения уже исключены.</p>}
        <div className="import-rows" key={active+month+sheetIndex}>
          {visible.slice(0,limit).map(({entry,who,mark,status,reason,start,end})=>{
            const {ref,day,period,shop,raw}=entry;
            const edit=status==="check" || editing===ref && status==="ready";
            return <div key={ref} className="import-row">
              <small>{fullDay(day)} · {locationName(shop)} · {periods[period]} · {start}–{end} · {ref}</small>
              <div className="spread">
                <b>{edit || !who || !mark ? raw : directory.labels.get(who)+" · "+mark}</b>
                {status==="skip" ? <button className="import-link" disabled={busy} onClick={()=>revise(ref,{skip:false})}>Вернуть</button> :
                  status==="past" ? <small>Уже началась</small> : status==="same" ? <small>Уже в графике</small> :
                  <button className="import-link" disabled={busy} onClick={()=>{
                    if (edit) {revise(ref,{skip:true});setEditing("");} else setEditing(ref);
                  }}>{edit ? "Пропустить" : "Изменить"}</button>}
              </div>
              {edit && <>
                {reason && <span className="import-issue">{reason}</span>}
                <div className="import-pick">
                  <select disabled={busy} aria-label={"Сотрудник · "+ref} value={who} onChange={e=>revise(ref,{who:e.target.value})}>
                    <option value="">Выберите сотрудника</option>
                    {directory.staff.map(p=><option key={p.id} value={p.id}>{p.label} · {p.status}</option>)}
                  </select>
                  <select disabled={busy} aria-label={"Позиция · "+ref} value={mark}
                    onChange={e=>revise(ref,{mark:e.target.value as SheetEdit["mark"]})}>
                    <option value="">Э / К</option><option value="Э">Э</option><option value="К">К</option>
                  </select>
                </div>
                {status==="ready" && <button className="import-link" onClick={()=>setEditing("")}>Готово</button>}
              </>}
            </div>;
          })}
          {visible.length>limit && <button className="secondary" onClick={()=>setLimit(limit+20)}>Показать ещё</button>}
        </div>
        {warnings.length>0 && <details className="import-help import-issue">
          <summary>Пропуски при чтении файла · {warnings.length}</summary>
          {warnings.map((w,i)=><p key={i}>{w.text}</p>)}
        </details>}
        <Message error={error}/>
        <div className="import-footer">
          <p>{!ready && !issues ? "Нет новых смен для добавления." : "Добавим только новые смены. Сотрудники увидят их после публикации."}</p>
          <button className="primary" type="button" disabled={disabled || !!issues || !ready} onClick={()=>void save()}>
            Сохранить черновик{ready ? " · "+ready : ""}
          </button>
        </div>
      </>}
    </div>
  </Modal>;
}
