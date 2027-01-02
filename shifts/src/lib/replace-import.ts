import { check } from "./events";
import { type ImportItem, matchesImport, shiftFor, validateImport } from "./import-draft";
import {
  type Change, type Data, type ImportTotals, type Shift, byDate, different, monday,
  shops, started, startOfMonth, validDay, parseTime, endTime,
} from "./schedule";
import { hoursFor, patternChanges, sameHours } from "./weekly";
import { validSheetId } from "./sheet-source";

type Replacement = Extract<Change, { type:"replaceImport" }>;
const locked = (s:Shift) => !!(s.actual || s.absent);
const slot = (a:Shift,b:Shift) => a.shop===b.shop && a.mark===b.mark && sameHours(a,b);
const empty = ():ImportTotals => ({added:0,replaced:0,removed:0,historical:0});
export const totalChanges = (t:ImportTotals) => t.added+t.replaced+t.removed;

// Index the roster once, including weeks that cross a month or year boundary.
function byWeek(data:Data, days:Set<string>) {
  const live=new Map<string,Shift[]>();
  const current=new Map<string,Shift[]>();
  for (const day of days) {
    const w=monday(day);
    if (!live.has(w)) {
      const rows:Shift[]=[];
      live.set(w,rows);
      current.set(w,data.drafts[w] ?? rows);
    }
  }
  for (const row of data.live) live.get(monday(row.day))?.push(row);
  return {live,current};
}

// Four bits per shop (morning/evening × espresso/cashier). A skipped row
// isn't a vacant slot, so keep its existing assignment during replacement.
export function positionMask(shop:number,period:0|1|2,mark:string) {
  const role=mark==="Э" ? 1 : mark==="К" ? 2 : 3;
  return ((period===2 ? role | (role<<2) : role<<(period*2)) << (4*shop));
}
function retainedByMask(data:Data,w:string,s:Shift,mask:number) {
  if (!mask) return false;
  return hoursFor(data,w,s.shop).some((part,i)=>
    parseTime(part.start)<endTime(s) && parseTime(s.start)<endTime(part) &&
    (mask & positionMask(s.shop,i===0 ? 0 : 1,s.mark ?? ""))!==0);
}

// Both the browser and the server compare against the admin's current draft.
// Occupied slots are intentionally vacated before validating incoming rows.
// Corrected hours and absences are always retained.
export function replacementPlan(data:Data, days:string[], items:ImportItem[], now:string, preserve?:number[]) {
  const masks=new Map(days.map((day,i)=>[day,preserve?.[i] ?? 0]));
  const scope=new Set(days);
  const {live,current}=byWeek(data,scope);
  const existing=new Map(days.map(day=>[day,[] as Shift[]]));
  const fixed:Data["drafts"]={};
  let protectedCount=0, preservedCount=0;
  const fixedIds=new Set<string>();
  const carried=new Set<string>();
  const weeks=new Map<string,Shift[]>();
  for (const [w,rows] of current) {
    for (const s of live.get(w)!) if (locked(s)) fixedIds.add(s.id);
    fixed[w]=[];
    const next:Shift[]=[];
    for (const s of rows) {
      if (!scope.has(s.day)) {
        next.push(s);
        carried.add(s.id);
      } else if (locked(s) || fixedIds.has(s.id) || retainedByMask(data,w,s,masks.get(s.day)!)) {
        if (locked(s) || fixedIds.has(s.id)) protectedCount++;
        else preservedCount++;
        fixed[w].push(s);
        next.push(s);
        carried.add(s.id);
      } else existing.get(s.day)!.push(s);
    }
    weeks.set(w,next);
  }
  const monthItems=new Map<string,number[]>();
  const errors=items.map(()=>"");
  const same=new Set<number>();
  const previous=new Map<number,Shift>();
  const totals=empty();
  const monthly=new Map<string,ImportTotals>();
  const changed=new Set<string>();
  let firstDay="";
  function count(s:Shift,kind:"added"|"replaced"|"removed") {
    const month=startOfMonth(s.day);
    if (!monthly.has(month)) monthly.set(month,empty());
    for (const result of [totals,monthly.get(month)!]) {
      result[kind]++;
      if (started(s,now)) result.historical++;
    }
    changed.add(monday(s.day));
    if (!firstDay || s.day<firstDay) firstDay=s.day;
  }
  items.forEach((s,i)=>{
    const month=startOfMonth(s.day);
    if (!monthItems.has(month)) monthItems.set(month,[]);
    monthItems.get(month)!.push(i);
  });
  const retained:Data={...data,drafts:fixed,live:[]};
  for (const [month,indices] of monthItems) {
    // Past dates are intentional here. The exact historical change count must
    // be confirmed again at commit time, including a shift just started.
    const problems=validateImport(retained,month,indices.map(i=>items[i]),"","replace");
    indices.forEach((i,j)=>{
      const issue=problems[j];
      if (issue==="Уже в графике") same.add(i);
      else if (issue==="Позиция уже занята." || issue==="У сотрудника уже есть смена в этот день.")
        errors[i]=masks.get(items[i].day) ? "Пересечение с сохранённой сменой. Проверьте назначение." :
          "Есть отметка часов или невыход. Проверьте назначение.";
      else errors[i]=issue;
    });
  }
  // Two people can have the same mark and hours. Reserve every unchanged
  // assignment first so a new colleague cannot take its id or notes.
  const incoming=new Map<number,Shift>();
  items.forEach((item,i)=>{
    if (errors[i] || same.has(i)) return;
    const s=shiftFor(data,item);
    const rows=existing.get(s.day)!;
    const exact=rows.findIndex(old=>matchesImport(old,s));
    if (exact>=0) {
      const [old]=rows.splice(exact,1);
      incoming.set(i,old);
      carried.add(old.id);
      same.add(i);
    } else incoming.set(i,s);
  });
  for (const [i,s] of incoming) {
    weeks.get(monday(s.day))!.push(s);
    if (same.has(i)) continue;
    const rows=existing.get(s.day)!;
    const position=rows.findIndex(old=>slot(old,s));
    if (position>=0) previous.set(i,rows.splice(position,1)[0]);
    count(s,position>=0 ? "replaced" : "added");
  }
  const removed=[...existing.values()].flat().sort(byDate);
  for (const s of removed) count(s,"removed");
  for (const [w,next] of weeks) {
    if (!changed.has(w)) { weeks.delete(w); continue; }
    // Restoring an existing published assignment should not cancel and then
    // re-create it, or send an extra notification when published.
    const before=live.get(w)!;
    for (let i=0;i<next.length;i++) {
      const s=next[i];
      if (s.id) continue;
      const original=before.find(old=>!carried.has(old.id) && matchesImport(old,s));
      if (original) {
        next[i]=original;
        carried.add(original.id);
      }
    }
  }
  return {errors,same,previous,removed,totals,monthly,firstDay,weeks,live,protectedCount,preservedCount};
}

export function applyReplacement(data:Data, c:Replacement, now:string, uid:()=>string) {
  const {days,people,slots,confirmed}=c;
  if (c.sourceId!==undefined) check(validSheetId(c.sourceId),"Проверьте ссылку на таблицу.");
  check(Array.isArray(days) && days.length>0 && days.length<=3660 && days.every(validDay) &&
    new Set(days).size===days.length,"Проверьте даты замены.");
  check(c.preserve===undefined || (Array.isArray(c.preserve) && c.preserve.length===days.length &&
    c.preserve.every(n=>Number.isInteger(n) && n>=0 && n<2**(shops.length*4))),"Проверьте пропущенные позиции.");
  const staff=new Set(data.people.filter(p=>!p.archived).map(p=>p.id));
  check(Array.isArray(people) && people.length>0 && people.length<=staff.size && people.every(id=>staff.has(id)) &&
    new Set(people).size===people.length,"Проверьте список сотрудников.");
  check(Array.isArray(slots) && slots.length>0 && slots.length<=days.length*shops.length*4,"Проверьте количество назначений.");
  const months=new Set(days.map(startOfMonth));
  const perDay=new Map<string,number>();
  const items=slots.map(row=>{
    check(Array.isArray(row) && row.length===5,"Проверьте назначение.");
    const [dayIndex,shop,period,mark,index]=row;
    check(Number.isInteger(dayIndex) && dayIndex>=0 && dayIndex<days.length,"Проверьте дату смены.");
    check(Number.isInteger(index) && index>=0 && index<people.length,"Проверьте сотрудника.");
    const day=days[dayIndex];
    const n=(perDay.get(day) ?? 0)+1;
    check(n<=shops.length*4,"Слишком много назначений на один день.");
    perDay.set(day,n);
    months.delete(startOfMonth(day));
    return {day,shop,period,mark,who:people[index]};
  });
  check(!months.size,"В месяце для замены нет назначений.");
  const plan=replacementPlan(data,days,items,now,c.preserve);
  const problem=plan.errors.find(Boolean);
  check(!problem,problem ?? "");
  check(confirmed && (Object.keys(plan.totals) as (keyof ImportTotals)[]).every(k=>confirmed[k]===plan.totals[k]),
    "Состав замен изменился. Проверьте график ещё раз.");
  check(totalChanges(plan.totals)>0,"График уже совпадает с таблицей.");
  const drafts={...data.drafts};
  for (const [w,rows] of plan.weeks) {
    const before=plan.live.get(w)!;
    const restored=before.length===rows.length && rows.every(s=>before.some(old=>old.id===s.id && !different(old,s)));
    if (restored && !patternChanges(data,w).length) delete drafts[w];
    else drafts[w]=rows.map(s=>s.id ? s : {...s,id:uid()}).sort(byDate);
  }
  data.drafts=drafts;
  if (c.sourceId!==undefined) data.sheetSource=c.sourceId;
}
