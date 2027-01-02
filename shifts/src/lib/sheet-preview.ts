import { type Change, type View, monday, num } from "./schedule";
import { type ImportItem, validateImport } from "./import-draft";
import { type SheetEntry } from "./sheet-roster";
import { type sheetPeople } from "./sheet-people";
import { hoursFor } from "./weekly";

export type SheetEdit = {who?:string;mark?:ImportItem["mark"] | "";skip?:boolean};
export function sheetPreview(
  view: View, month: string, rows: SheetEntry[], edits: Map<string,SheetEdit>, directory: ReturnType<typeof sheetPeople>,
) {
  const items:ImportItem[]=[];
  const preview=rows.map(entry => {
    const {day,shop,period,ref} = entry;
    const person=directory.resolve(entry.name);
    const edit=edits.get(ref);
    const who=edit?.who ?? person.who, mark=edit?.mark ?? entry.mark;
    const pair=hoursFor(view,monday(day),shop);
    const start=pair[period===1 ? 1 : 0].start, end=pair[period===0 ? 0 : 1].end;
    const past=day+"T"+start<=view.now;
    const skip=!!edit?.skip;
    const issue=!who ? person.issue || "Выберите сотрудника" : !mark ? "Уточните позицию" : "";
    const index=!skip && !past && who && mark ? items.push({day,shop,period,who,mark})-1 : -1;
    return {entry,start,end,who,mark,issue,index,skip,past};
  });
  const errors=validateImport(view,month,items,view.now);
  const review=preview.map(row=>{
    const reason=row.index<0 ? row.issue : errors[row.index];
    const status=row.past ? "past" : row.skip ? "skip" : reason==="Уже в графике" ? "same" : reason ? "check" : "ready";
    return {...row,reason,status};
  }).sort((a,b)=>a.entry.day.localeCompare(b.entry.day) || a.entry.shop-b.entry.shop || a.entry.period-b.entry.period);
  const ready=items.filter((_,i)=>!errors[i]);
  const people=[...new Set(ready.map(row=>row.who))];
  const change: Extract<Change,{type:"importDraft"}> = {
    type:"importDraft",month,people,
    slots:ready.map(row=>[num(row.day),row.shop,row.period,row.mark,people.indexOf(row.who)]),
  };
  return {review,change,issues:review.filter(r=>r.status==="check").length};
}
