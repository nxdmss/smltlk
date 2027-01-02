import { useEffect, useMemo, useRef, useState } from "react";
import { fullDay, locationName, monthTitle, startOfMonth, type View } from "@/lib/schedule";
import { readXlsx } from "@/lib/sheet-xlsx";
import { delimitedSheet, schedules, wholeBook, type SheetSchedule } from "@/lib/sheet-roster";
import { totalChanges } from "@/lib/replace-import";
import { sheetPeople, sheetNameColors } from "@/lib/sheet-people";
import { prepareSheet, sheetPreview, type SheetEdit } from "@/lib/sheet-preview";
import { fetchSheet, googleSheetId, maxSheetBytes, sheetLink } from "@/lib/sheet-source";
import { Modal, Message } from "./ui";
import type { Mutate } from "./page";

type Props = {
  view:View; focus:string; busy:boolean; mutate:Mutate; close:()=>void; saved:(day:string)=>void;
};
type Source = {sheets:SheetSchedule[]; id?:string; name:string; bind?:boolean};
const periods = ["Первая","Вторая","Полная"];
const tabs = {check:"Проверить",ready:"К добавлению",other:"Пропуски"} as const;
type Tab = keyof typeof tabs;

export function SheetImport({ view,focus,busy,mutate,close,saved }:Props) {
  const [link,setLink] = useState(view.sheetSource ? sheetLink(view.sheetSource)+"/edit" : "");
  const [source,setSource] = useState<Source>();
  const [sheetIndex,setSheetIndex] = useState(-1);
  const [replace,setReplace] = useState(true);
  const [confirmation,setConfirmation] = useState<number>();
  const [acknowledged,setAcknowledged] = useState(false);
  const [month,setMonth] = useState("");
  const [edits,setEdits] = useState(new Map<string,SheetEdit>());
  const [aliases,setAliases] = useState(new Map<string,string>());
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
  const sheet=useMemo(()=>source && (sheetIndex<0 ? wholeBook(source.sheets) : source.sheets[sheetIndex]),[source,sheetIndex]);
  const months=sheet ? [...sheet.months.keys()].sort().reverse() : [];
  const preview=useMemo(()=>{
    const rows=!sheet ? [] : month ? sheet.months.get(month) ?? [] : [...sheet.months.values()].flat();
    const days=replace ? (sheet?.days ?? []).filter(day=>!month || startOfMonth(day)===month) : undefined;
    return (changes:Map<string,SheetEdit>)=>days
      ? prepareSheet(view,month,rows,changes,directory,days,aliases)
      : sheetPreview(view,month,rows,changes,directory,undefined,aliases);
  },[view,month,sheet,directory,replace,aliases]);
  const {review,change,issues,replacement,unknown}=useMemo(()=>preview(edits),[preview,edits]);
  const ignored=review.filter(row=>row.outside).length;
  const groupSkipped=review.filter(row=>row.groupSkip).length;
  const skipped=review.filter(row=>row.status==="skip" && !row.outside).length;
  const unmatchedNames=[...unknown].sort((a,b)=>b[1]-a[1]);
  const warnings=sheet?.warnings.filter(w=>!month || !w.months.length || w.months.includes(month)) ?? [];
  const repeats=review.filter(row=>row.status==="same").length;
  const byColor=sheetNameColors.map(rule=>({...rule,count:review.filter(r=>r.matchedFill===rule.fill).length}));
  const ready=review.filter(row=>row.status==="ready").length;
  const total=replacement ? totalChanges(replacement.totals) : ready;
  const counts={ready,check:issues,other:review.length-ready-issues};
  const active=tab && counts[tab] ? tab : issues ? "check" : ready ? "ready" : "other";
  const visible=review.filter(row=>active==="other" ? !["check","ready"].includes(row.status) : row.status===active);
  const disabled=busy || loading;
  const confirming=confirmation===view.version && !!replacement && !issues && total>0;
  const bindId=source?.bind && source.id!==view.sheetSource ? source.id : undefined;
  const nameOf=(id:string)=>directory.labels.get(id) ?? view.people.find(p=>p.id===id)?.name ?? "Сотрудник";
  const spreadsheetTitle=month ? monthTitle(month) : "Месяцев с правками · "+replacement?.monthly.size;
  const dateLabel=(day:string)=>fullDay(day)+" "+day.slice(0,4);

  function reset(nextMonth:string,clear=true) {
    setMonth(nextMonth);setError("");setLimit(20);setTab(undefined);setEditing("");
    setAcknowledged(false);setConfirmation(undefined);
    if (clear) {
      setEdits(new Map());
      setAliases(new Map());
    }
  }
  function choose(book:Source,index:number,overwrite=replace) {
    setSheetIndex(index);
    if (overwrite) {reset("");return;}
    const options=book.sheets[index].months;
    const desired=startOfMonth(focus);
    reset(options.has(desired) ? desired : [...options.keys()].sort().at(-1)!);
  }
  function mode(overwrite:boolean) {
    if (!source || overwrite===replace) return;
    setReplace(overwrite);
    const index=source.sheets.findIndex(s=>s.months.has(startOfMonth(focus)));
    choose(source,overwrite ? -1 : Math.max(index,0),overwrite);
  }
  function revise(ref:string,patch:SheetEdit) {
    setError("");
    setEdits(current=>new Map(current).set(ref,{...current.get(ref),...patch}));
  }

  function skipProblems(skip:boolean) {
    const next=new Map(edits);
    if (skip) {
      for (const {entry:{ref},status} of review) {
        if (status==="check") next.set(ref,{...next.get(ref),groupSkip:true,skip:true});
      }
    } else {
      for (const {entry:{ref},groupSkip} of review) {
        if (groupSkip) next.set(ref,{...next.get(ref),groupSkip:false,skip:false});
      }
    }
    setEdits(next);
    setError("");setLimit(20);setTab(undefined);setEditing("");
  }
  async function load(input?: File | string, quick=false) {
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
        book={sheets:schedules(sheets),id,name:"Google Таблицы",bind:quick};
      }
      if (!abort.signal.aborted) {
        setSource(book);setPaste(undefined);
        const index=book.sheets.findIndex(s=>s.months.has(startOfMonth(focus)));
        if (quick) {
          setReplace(true);
          choose(book,-1,true);
          setConfirmation(view.version);
        } else choose(book,replace ? -1 : Math.max(index,0));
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
        setSource(current=>current && {...current,bind:false});
        setLink(id ? sheetLink(id)+"/edit" : "");
      }
    } catch(e) {setError((e as Error).message);}
  }
  async function save() {
    if (disabled || issues || !total || (replacement && (!confirming || (replacement.totals.historical && !acknowledged)))) return;
    setError("");
    try {
      const request=bindId && change.type==="replaceImport" ? {...change,sourceId:bindId} : change;
      if (await mutate(request,bindId ? "Черновик и ссылка сохранены" : "Черновик графика сохранён")) {
        const keepMonth=replacement?.monthly.has(startOfMonth(focus));
        saved(keepMonth ? focus : replacement?.firstDay || review.find(r=>r.status==="ready")!.entry.day);
      }
    } catch(e) {setError((e as Error).message);}
  }
  const forget=<button className="import-link" type="button" disabled={disabled} onClick={()=>void remember(null)}>Забыть ссылку</button>;
  return <Modal key={String(confirming)} title={confirming ? "Замена графика" : "Импорт графика"} onClose={close}>
    <div className="sheet-import">
      {!source || !sheet ? <>
        <form onSubmit={e=>{e.preventDefault();void load(undefined,true);}}>
          <label htmlFor="sheet-url">Ссылка на Google Таблицу</label>
          <div className="import-input">
            <input id="sheet-url" type="url" aria-label="Ссылка на Google Таблицу" value={link}
              placeholder="https://docs.google.com/…" maxLength={2048} autoComplete="off" disabled={disabled}
              onChange={e=>setLink(e.target.value)}/>
            <button type="button" className="secondary" disabled={disabled || !link.trim()} onClick={()=>void load()}>Загрузить</button>
          </div>
          {view.sheetSource && <div className="spread"><small>Ссылка сохранена</small>{forget}</div>}
          <button type="submit" className="primary" disabled={disabled || !link.trim()}>{loading ? "Сверяем смены…" : "Собрать черновик"}</button>
          <p>Все месяцы и точки. Если сотрудник не найден или в ячейке стоит «?», место останется пустым. Перед сохранением покажем изменения.</p>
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
          <p>В Google Таблицах и Excel жёлтая ячейка «Мурад» означает «Мурад 1», оранжевая — «Мурад 2». В CSV и при вставке строк укажите номера.</p>
          <p>«Ислам» — Ислам №1. «Ислам стажёр» и «Ислам новенький» — Ислам №2. Буква Э или К указывает только позицию.</p>
          {numbers.map(p=><div key={p.id} className="spread"><b>{p.label}</b><span>{p.status}</span></div>)}
        </details>
        <details className="import-help">
          <summary>Формат таблицы</summary>
          <p>По ссылке и в Excel подойдёт ваша сетка ST-1…ST-4 с датами над точками. Первые две строки точки — первая смена, следующие две — вторая. Объединение средних строк — полная смена.</p>
          <p>У двух сотрудников в одной смене могут быть одинаковые позиции. Две Э или две К перенесутся как в таблице.</p>
          <p>Для списка используйте пять столбцов с заголовками «Дата», «Точка», «Смена», «Позиция», «Имя». Дата с годом, смена первая, вторая или полная. Позиция Э или К.</p>
        </details>
        <Message error={error}/>
      </> : confirming && replacement ? <>
        <div className="spread"><b>{spreadsheetTitle}</b><small>{sheet.name}</small></div>
        {bindId && <p>{view.sheetSource ? "Заменим ссылку" : "Сохраним ссылку"} на Google Таблицу вместе с черновиком.</p>}
        <div className="spread"><b>Назначений из таблицы</b><strong>{change.slots.length}</strong></div>
        <div className="import-delta">
          <span>Новые <b>{replacement.totals.added}</b></span>
          <span>Замены <b>{replacement.totals.replaced}</b></span>
          <span>Убрать <b>{replacement.totals.removed}</b></span>
        </div>
        <details className="import-help">
          <summary>Изменения по месяцам</summary>
          <div className="import-summary">
            <b>Месяц</b><span>Новые</span><span>Замены</span><span>Убрать</span>
            {[...replacement.monthly].sort(([a],[b])=>a.localeCompare(b)).map(([m,t])=>
              <div key={m}><b>{monthTitle(m)}</b><span>{t.added}</span><span>{t.replaced}</span><span>{t.removed}</span></div>)}
            <div><b>Всего</b><b>{replacement.totals.added}</b><b>{replacement.totals.replaced}</b><b>{replacement.totals.removed}</b></div>
          </div>
        </details>
        <p>Заменим график и текущие черновики на всех точках за распознанные даты. Пустые ячейки, «?» и пропущенные записи освободят места.</p>
        {replacement.protectedCount>0 && <p>Сохраним смены с отметками часов или невыхода · {replacement.protectedCount}</p>}
        {ignored>0 && <p>Вне команды · {ignored}. Эти записи не попадут в график.</p>}
        {skipped>0 && <p>Неоднозначные, повторные и пропущенные строки · {skipped}</p>}
        {warnings.length>0 && <p>Дни с нераспознанной разметкой или ошибками в датах останутся без изменений.</p>}
        {replacement.totals.historical>0 && <label className="import-consent">
          <input type="checkbox" checked={acknowledged} disabled={disabled} onChange={e=>setAcknowledged(e.target.checked)}/>
          <span>Включить прошедшие и начавшиеся смены · {replacement.totals.historical}.
            После публикации может измениться расчёт зарплат.</span>
        </label>}
        <p>Сотрудники увидят изменения после публикации каждого месяца.</p>
        <Message error={error}/>
        <div className="import-actions import-confirm">
          <button type="button" className="secondary" disabled={disabled} onClick={()=>{setConfirmation(undefined);setError("");}}>Назад</button>
          <button type="button" className="primary" disabled={disabled || (!!replacement.totals.historical && !acknowledged)}
            onClick={()=>void save()}>Сохранить черновик</button>
        </div>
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
        <div className="import-actions" role="group" aria-label="Режим импорта">
          <button className={replace ? "primary" : "secondary"} type="button" aria-pressed={replace} disabled={disabled}
            onClick={()=>mode(true)}>Заменить график</button>
          <button className={!replace ? "primary" : "secondary"} type="button" aria-pressed={!replace} disabled={disabled}
            onClick={()=>mode(false)}>Дополнить</button>
        </div>
        <div className="import-actions">
          {source.sheets.length>1 && <select aria-label="Лист" value={sheetIndex} disabled={busy}
            onChange={e=>choose(source,Number(e.target.value))}>
            {replace && <option value={-1}>Все листы</option>}
            {source.sheets.map((s,i)=><option key={i} value={i}>{s.name}</option>)}
          </select>}
          <select aria-label="Месяц импорта" value={month} disabled={busy} onChange={e=>reset(e.target.value,false)}>
            {replace && <option value="">Все месяцы · {months.length}</option>}
            {months.map(m=><option key={m} value={m}>{monthTitle(m)}</option>)}
          </select>
        </div>
        {replacement && <p>Все точки за даты из таблицы, включая прошлые смены. Пустые и пропущенные позиции освободятся.</p>}
        <div className="spread import-total"><b>Записей в таблице</b><strong>{review.length}</strong></div>
        {byColor.some(x=>x.count>0) && <div className="import-matches" aria-label="Распознано по цвету ячейки">
          {byColor.map(x=><span key={x.fill} title={x.color}><i style={{backgroundColor:x.fill}}/>{x.name} {x.number} · {x.count}</span>)}
        </div>}
        <div className="import-tabs" role="group" aria-label="Проверка графика">
          {(Object.keys(tabs) as Tab[]).map(t=><button type="button" key={t} aria-pressed={t===active} disabled={!counts[t]}
            onClick={()=>{setTab(t);setLimit(20);setEditing("");}}>
            <b>{counts[t]}</b>{replace && t==="ready" ? "Изменения" : replace && t==="other" ? "Остальные" : tabs[t]}
          </button>)}
        </div>
        {replacement && !issues && total>0 && <div className="import-delta">
          <span>Новые <b>{replacement.totals.added}</b></span>
          <span>Замены <b>{replacement.totals.replaced}</b></span>
          <span>Убрать <b>{replacement.totals.removed}</b></span>
        </div>}
        {replacement && replacement.removed.length>0 && !issues && <details className="import-help">
          <summary>Какие смены удалятся · {replacement.removed.length}</summary>
          <div className="import-rows">{replacement.removed.map(s=>
            <div key={s.id} className="import-row">
              <small>{dateLabel(s.day)} · {locationName(s.shop)} · {s.start}–{s.end}</small>
              <b>{nameOf(s.who)} · {s.mark}</b>
            </div>)}</div>
        </details>}
        {repeats>0 && <p>Уже в графике · {repeats}. Повторно эти смены не добавятся.</p>}
        {(ignored>0 || aliases.size>0) && <details className="import-help">
          <summary>Вне команды · {ignored} · пропущено автоматически</summary>
          <p>Если в имени опечатка, выберите сотрудника для всех таких записей. Архивные карточки не используются.</p>
          <div className="import-rows">{unmatchedNames.map(([name,count])=>
            <label key={name} className="import-row">
              {name} · {count}
              <select value={aliases.get(name) ?? ""} disabled={disabled} onChange={e=>{
                const next=new Map(aliases);
                if (e.target.value) next.set(name,e.target.value);
                else next.delete(name);
                setAliases(next);
              }}>
                <option value="">Не учитывать</option>
                {directory.staff.map(p=><option key={p.id} value={p.id}>{p.label} · {p.status}</option>)}
              </select>
            </label>)}</div>
        </details>}
        {groupSkipped>0 && <div className="spread">
          <small>Пропущено спорных строк · {groupSkipped}</small>
          <button type="button" className="import-link" disabled={disabled} onClick={()=>skipProblems(false)}>Вернуть строки</button>
        </div>}
        {active==="check" && <p>Уточните спорные записи или пропустите их. Остальные смены за эти дни останутся в расчёте.</p>}
        {active==="other" && <p>Эти записи не требуют изменений.</p>}
        <div className="import-rows" key={active+month+sheetIndex}>
          {visible.slice(0,limit).map(({entry,who,mark,status,reason,start,end,previous,outside,repeated})=>{
            const {ref,day,period,shop,raw}=entry;
            const edit=status==="check" || editing===ref && status==="ready";
            return <div key={ref} className="import-row">
              <small>{dateLabel(day)} · {locationName(shop)} · {periods[period]} · {start}–{end} · {ref}</small>
              <div className="spread">
                <b>{entry.fill && sheetNameColors.some(x=>x.fill===entry.fill) && <i className="import-fill" style={{backgroundColor:entry.fill}}/>}{edit || !who || !mark ? raw : (previous ? nameOf(previous.who)+" → " : "")+nameOf(who)+" · "+mark}</b>
                {repeated ? <small>Повтор строки</small> : status==="skip" ? <button className="import-link" disabled={busy} onClick={()=>{
                  revise(ref,{skip:false,groupSkip:false});
                  setTab(undefined);setLimit(20);
                }}>{outside ? "Уточнить" : "Вернуть"}</button> :
                  status==="past" ? <small>Уже началась</small> : status==="same" ? <small>Уже в графике</small> :
                  <button className="import-link" disabled={busy} onClick={()=>{
                    if (edit) {revise(ref,{skip:true});setEditing("");} else setEditing(ref);
                  }}>{edit ? "Пропустить" : "Изменить"}</button>}
              </div>
              {outside && <small>{reason}</small>}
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
          <summary>Примечания к разметке · {warnings.length}</summary>
          {warnings.map((w,i)=><p key={i}>{w.text}</p>)}
        </details>}
        <Message error={error}/>
        <div className="import-footer">
          {!total && !issues ? <p>{ignored===review.length && ignored>0 ? "В этих строках нет сотрудников из команды. Проверьте имена или выберите другой месяц." : "Нет изменений для сохранения."}</p> :
            !replace && <p>Добавим только новые смены. Сотрудники увидят их после публикации.</p>}
          {issues>0 ? <button className="primary" type="button" disabled={disabled} onClick={()=>skipProblems(true)}>
            Пропустить спорные строки · {issues}
          </button> : <button className="primary" type="button" disabled={disabled || !total}
            onClick={()=>{ if (replace) {setConfirmation(view.version);setAcknowledged(false);} else void save(); }}>
            {replace ? "К замене" : "Сохранить черновик"}{total ? " · "+total : ""}
          </button>}
        </div>
      </>}
    </div>
  </Modal>;
}
