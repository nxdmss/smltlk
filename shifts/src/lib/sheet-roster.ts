import { add, normalizeSearch, shops, startOfMonth, validDay } from "./schedule";
import type { ImportSheet } from "./sheet-xlsx";
import type { ImportItem } from "./import-draft";

export type SheetEntry = {
  ref: string; day: string; shop: number; period: ImportItem["period"];
  name: string; raw: string; mark: ImportItem["mark"] | "";
};
type Warning = {months:string[]; text:string};
export type SheetSchedule = {
  name: string; months: Map<string,SheetEntry[]>; warnings: Warning[];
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

function listRows(rows:string[][], header:number, labels:string[]):SheetEntry[] {
  const column = (values:string[], name:string) => clean(values[labels.indexOf(name)]);
  const names = labels.includes("имя") ? "имя" : "сотрудник";
  if (![names,"дата","точка","смена","позиция"].every(k => labels.filter(l=>l===k).length===1))
    throw new Error("Нужны столбцы «Дата», «Точка», «Смена», «Позиция» и «Имя».");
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
    entries.push({ref:"Строка "+(i+1),day,shop,period,name,mark:position(p),raw:clean(name+" "+p)});
  }
  return entries;
}

function calendar(sheet:ImportSheet, warnings:Warning[]) {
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
  for (let r=0;r<rows.length-1;r++) {
    const headers=rows[r];
    if (!headers?.some(v => dayOf(v)) || !rows[r+1]?.some(v => shopOf(v)===0)) continue;
    const dates=headers.map(dayOf);
    const first=dates.findIndex(Boolean);
    // Mixed years on old tabs can otherwise add a second copy of a current day.
    if (dates.some((day,c)=>day && day!==add(dates[first],c-first))) {
      warnings.push({months:dates.filter(Boolean).map(startOfMonth),text:"Строка "+(r+1)+" пропущена. Проверьте даты недели."});
      continue;
    }
    for (let c=0;c<dates.length;c++) {
      const day=dates[c];
      if (!day) continue;
      const col=String.fromCharCode(65+c);
      if (c>=26 || shops.some((_,s)=>shopOf(cell(r+1+s*5,c))!==s)) {
        warnings.push({months:[startOfMonth(day)],text:"Строка "+(r+1)+" · "+day+". День пропущен. Проверьте блоки ST-1…ST-4."});
        continue;
      }
      for (let shop=0;shop<shops.length;shop++) for (let j=0;j<4;j++) {
        const row=r+2+shop*5+j, ref=col+(row+1);
        const raw=cell(row,c);
        if (!raw) continue;
        const end=ends.get(ref);
        if (end && (j===3 || end!==col+(row+2)))
          throw new Error("Проверьте объединение в ячейке "+ref+". Оно выходит за границы смены.");
        const period=end && j===1 ? 2 : j<2 ? 0 : 1;
        const match=/^(.+?)\s+(Э|К|касса|эспрессо)$/iu.exec(raw);
        // Keep annotations and compound roles visible for manual review.
        entries.push({day,shop,period,ref,raw,name:match?.[1] ?? raw,mark:position(match?.[2] ?? "")});
      }
    }
  }
  return entries;
}

export function schedules(sheets: ImportSheet[]):SheetSchedule[] {
  const results:SheetSchedule[]=[];
  const failures:string[]=[];
  for (const sheet of sheets) {
    const warnings:Warning[]=[];
    const first=sheet.rows.findIndex(row=>row?.some(v=>clean(v)));
    if (first<0) continue;
    const labels=sheet.rows[first].map(s=>normalizeSearch(clean(s)));
    const months=new Map<string,SheetEntry[]>();
    try {
      const entries=labels.includes("дата") && labels.includes("смена")
        ? listRows(sheet.rows,first,labels) : calendar(sheet,warnings);
      for (const entry of entries) {
        const month=startOfMonth(entry.day);
        if (!months.has(month)) months.set(month,[]);
        const group=months.get(month)!;
        if (group.length>=1000) throw new Error("Больше 1000 записей за месяц. Проверьте повторы.");
        group.push(entry);
      }
      if (months.size) results.push({name:sheet.name,months,warnings});
    } catch (e) { failures.push(sheet.name+" · "+(e as Error).message); }
  }
  if (!results.length) throw new Error(failures[0] ?? "Не нашёл смены. Загрузите недельную сетку Small Talk в Excel или список из пяти столбцов.");
  for (const s of results) for (const text of failures) s.warnings.push({months:[],text});
  return results;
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
