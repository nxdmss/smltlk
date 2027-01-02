import { type Change, type View, monday, num, startOfMonth } from "./schedule";
import { type ImportItem, validateImport } from "./import-draft";
import { replacementPlan } from "./replace-import";
import { type SheetEntry } from "./sheet-roster";
import { type sheetPeople } from "./sheet-people";
import { hoursFor } from "./weekly";

export type SheetEdit = {who?:string;mark?:ImportItem["mark"] | "";skip?:boolean};
export function sheetPreview(
  view: View, month: string, rows: SheetEntry[], edits: Map<string,SheetEdit>, directory: ReturnType<typeof sheetPeople>,
  replaceDays?:string[], aliases=new Map<string,string>(), omitted=new Set<string>(),
) {
  const items:ImportItem[]=[];
  const excluded=new Set<string>();
  const included=new Set<string>();
  const unknown=new Map<string,number>();
  const preview=rows.map(entry => {
    const {day,shop,period,ref} = entry;
    const person=directory.resolve(entry.name,entry.fill);
    const edit=edits.get(ref);
    // A name shared by two staff members must be decided per assignment.
    const key=person.issue==="Имя не найдено" && entry.name && entry.name.length<=128 ? entry.name : "";
    if (key) unknown.set(key,(unknown.get(key) ?? 0)+1);
    const who=edit?.who ?? (key ? aliases.get(key) : undefined) ?? person.who, mark=edit?.mark ?? entry.mark;
    const pair=hoursFor(view,monday(day),shop);
    const start=pair[period===1 ? 1 : 0].start, end=pair[period===0 ? 0 : 1].end;
    const past=!replaceDays && day+"T"+start<=view.now;
    const skip=!!edit?.skip || omitted.has(day);
    if (skip) excluded.add(day);
    else included.add(day);
    const issue=!who ? person.issue || "Выберите сотрудника" : !mark ? "Уточните позицию" : "";
    const index=!skip && !past && who && mark ? items.push({day,shop,period,who,mark})-1 : -1;
    const matchedFill=who===person.who && !skip ? person.matchedFill : undefined;
    return {entry,start,end,who,mark,issue,index,skip,past,matchedFill};
  });
  // Skipping every assignment on a date leaves it intact. An explicitly
  // blank day in a populated calendar is different and clears that day.
  const months=new Set([...included].map(startOfMonth));
  const days=[...new Set([...(replaceDays ?? []),...included])]
    .filter(day=>months.has(startOfMonth(day)) && (!excluded.has(day) || included.has(day))).sort();
  const replacement=replaceDays ? replacementPlan(view,days,items,view.now) : undefined;
  const errors=replacement?.errors ?? validateImport(view,month,items,view.now);
  const review=preview.map(row=>{
    const reason=row.index<0 ? row.issue : errors[row.index];
    const same=replacement?.same.has(row.index) || reason==="Уже в графике";
    const status=row.past ? "past" : row.skip ? "skip" : same ? "same" : reason ? "check" : "ready";
    return {...row,reason,status,previous:replacement?.previous.get(row.index)};
  }).sort((a,b)=>a.entry.day.localeCompare(b.entry.day) || a.entry.shop-b.entry.shop || a.entry.period-b.entry.period);
  const ready=items.filter((_,i)=>!errors[i]);
  const people=[...new Set(ready.map(row=>row.who))];
  const dayIndex=new Map(days.map((day,i)=>[day,i]));
  const change: Extract<Change,{type:"importDraft"|"replaceImport"}> = replacement ? {
    type:"replaceImport",days,people,confirmed:replacement.totals,
    slots:ready.map(row=>[dayIndex.get(row.day)!,row.shop,row.period,row.mark,people.indexOf(row.who)]),
  } : {
    type:"importDraft",month,people,
    slots:ready.map(row=>[num(row.day),row.shop,row.period,row.mark,people.indexOf(row.who)]),
  };
  return {review,change,replacement,unknown,issues:review.filter(r=>r.status==="check").length};
}
