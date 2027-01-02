import { add, normalizeSearch, shops, startOfMonth, validDay } from "./schedule";
import type { ImportSheet } from "./sheet-xlsx";
import type { ImportItem } from "./import-draft";

export type SheetEntry = {
  ref: string; day: string; shop: number; period: ImportItem["period"];
  name: string; raw: string; fill?:string; mark: ImportItem["mark"] | "";
};
type Warning = {months:string[]; text:string; shared?:boolean};
export type SheetSchedule = {
  name: string; months: Map<string,SheetEntry[]>; warnings: Warning[];
  // Only dates explicitly covered by the source. A valid calendar column can
  // clear the day even when all of its assignment cells are blank.
  days?: string[];
};

const clean = (s?:string) => (s || "").trim().replace(/\s+/gu," ");
function dayOf(raw:string) {
  let day=clean(raw);
  if (/^\d{5}(?:\.0+)?$/.test(day)) day=add("1899-12-30", Number(day));
  const parts=/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(day);
  if (parts) day=parts[3]+"-"+parts[2].padStart(2,"0")+"-"+parts[1].padStart(2,"0");
  return validDay(day) ? day : "";
}
function position(raw:string) {
  const role=normalizeSearch(clean(raw));
  if (role==="э" || role==="эспрессо") return "Э";
  if (role==="к" || role==="касса") return "К";
  return "";
}
const shopOf = (raw:string) => shops.findIndex(s =>
  s.name === clean(raw).toUpperCase().replace(/^СТ/,"ST").replace(/^ST[ –—-]*(\d+)$/,"ST-$1"));

function listRows(sheet:ImportSheet, header:number, labels:string[]):SheetEntry[] {
  const {rows}=sheet;
  const column = (values:string[], name:string) => clean(values[labels.indexOf(name)]);
  const names = labels.includes("имя") ? "имя" : "сотрудник";
  if (![names,"дата","точка","смена","позиция"].every(k => labels.filter(l=>l===k).length===1))
    throw new Error("Нужны столбцы «Дата», «Точка», «Смена», «Позиция» и «Имя».");
  let nameColumn="";
  for (let n=labels.indexOf(names)+1;n>0;n=Math.floor((n-1)/26))
    nameColumn=String.fromCharCode(65+(n-1)%26)+nameColumn;
  const entries: SheetEntry[]=[];
  for (let i=header+1;i<rows.length;i++) {
    const row=rows[i];
    if (!row?.some(v=>clean(v))) continue;
    const day=dayOf(column(row,"дата")), shop=shopOf(column(row,"точка"));
    const shift=normalizeSearch(column(row,"смена"));
    const period=["первая","1","утро"].includes(shift) ? 0 : ["вторая","2","вечер"].includes(shift) ? 1 :
      ["полная","весь день"].includes(shift) ? 2 : undefined;
    if (!day || shop<0 || period===undefined)
      throw new Error("Строка "+(i+1)+". Проверьте дату с годом, точку ST-1…ST-4 и смену.");
    const name=column(row,names), p=column(row,"позиция");
    const fill=sheet.fills?.get(nameColumn+(i+1));
    entries.push({ref:"Строка "+(i+1),day,shop,period,name,mark:position(p),raw:clean(name+" "+p),...(fill ? {fill} : {})});
  }
  return entries;
}

function calendar(sheet:ImportSheet, warnings:Warning[], days:Set<string>) {
  // Google Sheets: one week across the page, then four ST blocks. Each
  // block has two morning and two evening cells. Only a merge spanning
  // the boundary between those periods indicates a full shift.
  const entries:SheetEntry[]=[];
  const ends = new Map(sheet.merges.map(area => {
    const [a,b]=area.split(":");
    return [a,b] as const;
  }));
  const rows=sheet.rows;
  const cell=(row:number,col:number)=>clean(rows[row]?.[col]);
  const weeks=rows.flatMap((headers,r) => {
    if (!headers?.some(v=>dayOf(v)) ||
        ![1,5,6].some(offset=>rows[r+offset]?.some(v=>shopOf(v)>=0))) return [];
    const dates=headers.map(dayOf);
    const first=dates.findIndex(Boolean);
    return [{r,dates,start:add(dates[first],-first)}];
  });
  for (const [i,{r,dates,start}] of weeks.entries()) {
    const months=[...new Set(dates.filter(Boolean).map(startOfMonth))];
    // Old sheets include mixed years and entire misdated weeks. Never
    // silently correct the year or let a stale block overwrite another day.
    const previous=weeks[i-1]?.start, next=weeks[i+1]?.start;
    if (dates.some((day,c)=>day && day!==add(start,c)) ||
        (previous && next && add(previous,14)===next && (start<previous || start>next))) {
      warnings.push({months,text:"Строка "+(r+1)+" пропущена. Проверьте даты недели."});
      continue;
    }
    // Infer only missing headers. Every non-empty heading on the same row
    // must agree, with at least four explicit votes. On month boundaries
    // the header row can extend beyond dated cells. Never infer a date.
    const columns=dates.flatMap((day,c)=>day && c<26 ? [c] : []);
    const headings=new Map<number,number>();
    for (const offset of [1,6,11,16,17,18]) {
      const votes=(rows[r+offset] ?? []).slice(0,26).map(clean).filter(Boolean).map(shopOf);
      if (votes.length>=4 && votes[0]>=0 && votes.every(v=>v===votes[0])) headings.set(offset,votes[0]);
    }
    const hasRole=(offset:number,c:number)=>/\s(Э|К|касса|эспрессо)$/iu.test(cell(r+offset,c));
    let helpers=0;
    for (let c=0;c<dates.length;c++) {
      const day=dates[c];
      const point=(offset:number)=>shopOf(cell(r+offset,c));
      if (!day) {
        if (point(1)===0 && cell(r,c))
          warnings.push({months,text:"Строка "+(r+1)+" · Столбец "+(c+1)+" пропущен. Проверьте дату."});
        continue;
      }
      const col=String.fromCharCode(65+c);
      const header=(offset:number,shop:number)=>point(offset)===shop ||
        (!cell(r+offset,c) && headings.get(offset)===shop);
      const fourth=[16,17,18].find(offset=>header(offset,3));
      const skip=()=>warnings.push({months:[startOfMonth(day)],text:"Строка "+(r+1)+" · "+day+". День пропущен. Проверьте точки ST-1…ST-4 и четыре строки смен."});
      if (c>=26 || !header(1,0) || !header(6,1) || !header(11,2) || !fourth) {
        skip();
        continue;
      }
      const headers=[1,6,11,fourth];
      const inferred=headers.filter(offset=>!cell(r+offset,c));
      const starts=[2,7,fourth===18 ? 13 : 12,fourth+1];
      // Legacy ST-3 has an extra П row at the end or on both sides.
      // Some old dates have a name or a note in one of those extra rows.
      // Confirm both ends of each four-slot block on four OTHER days.
      const extra=fourth===17 ? [16] : fourth===18 ? [12,17] : [];
      const helper=(offset:number)=>/(?:^|\s)п$/iu.test(cell(r+offset,c));
      const extras=extra.length && !dayOf(cell(r+fourth+5,c)) ? [...extra,fourth+5] : extra;
      const notes=extras.filter(offset=>cell(r+offset,c) && !helper(offset));
      const unusual=notes.length>0 || (extra.length>0 && !extra.some(helper));
      const sameLayout=(other:number)=>other!==c &&
        headers.every((offset,shop)=>shopOf(cell(r+offset,other))===shop) &&
        [starts[2],starts[3]].every(offset=>hasRole(offset,other) && hasRole(offset+3,other)) &&
        extra.every(offset=>!hasRole(offset,other));
      const slots=starts.map(offset=>[offset,offset+1,offset+2,offset+3]);
      // Reconstructed blocks must contain real assignments. A missing
      // heading or an isolated note cannot authorize a deletion.
      if ([...slots.flat(),...extras].some(offset=>dayOf(cell(r+offset,c)) || point(offset)>=0) ||
          (unusual && columns.filter(sameLayout).length<4) ||
          slots.some((block,shop)=>(inferred.includes(headers[shop]) || (unusual && shop>=2)) &&
            !block.some(offset=>hasRole(offset,c)))) {
        skip();
        continue;
      }
      const addresses=(offsets:number[])=>offsets.map(offset=>col+(r+offset+1)).join(", ");
      if (inferred.length) warnings.push({months:[startOfMonth(day)],text:day+" · Точки определены по соседним столбцам. Проверьте "+addresses(inferred)+"."});
      if (notes.length) warnings.push({months:[startOfMonth(day)],text:day+" · Дополнительные записи пропущены. Проверьте "+addresses(notes)+"."});
      helpers+=extras.filter(helper).length;
      days.add(day);
      for (let shop=0;shop<shops.length;shop++) for (let j=0;j<4;j++) {
        const row=r+starts[shop]+j, ref=col+(row+1);
        const raw=cell(row,c);
        if (!raw) continue;
        const end=ends.get(ref);
        if (end && (j===3 || end!==col+(row+2)))
          throw new Error("Проверьте объединение в ячейке "+ref+". Оно выходит за границы смены.");
        const period=end && j===1 ? 2 : j<2 ? 0 : 1;
        const match=/^(.+?)\s+(Э|К|касса|эспрессо)$/iu.exec(raw);
        // Keep annotations and compound roles visible for manual review.
        const fill=sheet.fills?.get(ref);
        entries.push({day,shop,period,ref,raw,...(fill ? {fill} : {}),name:match?.[1] ?? raw,mark:position(match?.[2] ?? "")});
      }
    }
    if (helpers) warnings.push({months,text:"Строка "+(r+1)+" · Пропущены дополнительные записи «П» за неделю ("+helpers+")."});
  }
  return entries;
}

export function schedules(sheets: ImportSheet[]):SheetSchedule[] {
  const results:SheetSchedule[]=[];
  const failures:Warning[]=[];
  for (const sheet of sheets) {
    const warnings:Warning[]=[];
    const first=sheet.rows.findIndex(row=>row?.some(v=>clean(v)));
    if (first<0) continue;
    const labels=sheet.rows[first].map(s=>normalizeSearch(clean(s)));
    const months=new Map<string,SheetEntry[]>();
    const days=new Set<string>();
    try {
      const entries=labels.includes("дата") && labels.includes("смена")
        ? listRows(sheet,first,labels) : calendar(sheet,warnings,days);
      for (const entry of entries) {
        days.add(entry.day);
        const month=startOfMonth(entry.day);
        if (!months.has(month)) months.set(month,[]);
        const group=months.get(month)!;
        if (group.length>=1000) throw new Error("Больше 1000 записей за месяц. Проверьте повторы.");
        group.push(entry);
      }
      // A template for another month is not an instruction to erase it.
      const covered=[...days].filter(day=>months.has(startOfMonth(day))).sort();
      if (months.size) results.push({name:sheet.name,months,warnings,days:covered});
      else {
        if (!warnings.length) warnings.push({months:[],text:"На листе не найдено смен. Лист пропущен."});
        for (const w of warnings) failures.push({...w,text:sheet.name+" · "+w.text,shared:true});
      }
    } catch (e) { failures.push({months:[],text:sheet.name+" · "+(e as Error).message,shared:true}); }
  }
  if (!results.length) throw new Error(failures[0]?.text ?? "Не нашёл смены. Загрузите недельную сетку Small Talk в Excel или список из пяти столбцов.");
  for (const s of results) s.warnings.push(...failures);
  return results;
}

// Keep every input row, including conflicting assignments. The preview
// must let the administrator resolve each one independently.
export function wholeBook(sheets:SheetSchedule[]):SheetSchedule {
  if (!sheets.length) throw new Error("Нет листов с графиком.");
  if (sheets.length===1) return sheets[0];
  const months=new Map<string,SheetEntry[]>(), days=new Set<string>();
  const warnings:Warning[]=[], seen=new Set<Warning>();
  for (const [i,sheet] of sheets.entries()) {
    const prefix=(i+1)+". "+sheet.name+" · ";
    for (const [month,entries] of sheet.months) {
      if (!months.has(month)) months.set(month,[]);
      const group=months.get(month)!;
      for (const entry of entries) {
        group.push({...entry,ref:prefix+entry.ref});
        days.add(entry.day);
      }
    }
    for (const day of sheet.days ?? []) days.add(day);
    for (const warning of sheet.warnings) {
      if (seen.has(warning)) continue;
      seen.add(warning);
      // Parsing failures are shared across sheets and already identify their source.
      warnings.push(warning.shared ? warning : {...warning,text:prefix+warning.text});
    }
  }
  return {name:"Все листы",months,days:[...days].sort(),warnings};
}

// CSV/TSV has no cell merges. Accept only the explicit one-assignment-per-row layout.
export function delimitedSheet(source:string):ImportSheet {
  const text=source.replace(/^\uFEFF/,"").trim();
  const firstLine=text.split(/[\r\n]/,1)[0];
  const delimiter=firstLine.includes("\t") ? "\t" : firstLine.includes(";") ? ";" : ",";
  const rows:string[][]=[];
  let row:string[]=[], value="", quoted=false;
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (ch==='"') {
      if (quoted && text[i+1]==='"') { value+='"'; i++; }
      else quoted=!quoted;
    } else if (!quoted && (ch===delimiter || ch==="\n" || ch==="\r")) {
      row.push(value); value="";
      if (row.length>100 || rows.length>10000) throw new Error("Слишком много строк или столбцов.");
      if (ch!==delimiter) {
        if (ch==="\r" && text[i+1]==="\n") i++;
        rows.push(row); row=[];
      }
    } else value+=ch;
  }
  if (quoted) throw new Error("Проверьте кавычки в таблице.");
  row.push(value); rows.push(row);
  if (!rows[0].some(v=>normalizeSearch(clean(v))==="дата"))
    throw new Error("Для сетки с объединёнными ячейками используйте ссылку или .xlsx. Для списка укажите заголовки столбцов.");
  return {name:"Список",rows,merges:[]};
}
