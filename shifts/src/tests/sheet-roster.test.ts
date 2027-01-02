import test from "node:test";
import assert from "node:assert/strict";
import { applyChange, project } from "../lib/roster";
import { type Data, add, monday } from "../lib/schedule";
import { sheetPeople } from "../lib/sheet-people";
import { sheetPreview, type SheetEdit } from "../lib/sheet-preview";
import { googleSheetId, sheetLink } from "../lib/sheet-source";
import { delimitedSheet, schedules } from "../lib/sheet-roster";
import type { ImportSheet } from "../lib/sheet-xlsx";

const month="2027-01-01", now="2026-12-25T18:00";
function roster():Data {
  return {
    people:["Мурад","Мурад","Умар","Амин","Амин стажёр"].map((name,i)=>({
      id:"p"+i, name, job:"Бариста", skill:"barista", code:"", email:"",
    })),
    live:[], published:[], drafts:{}, notices:[],
  };
}
const admin=(d:Data)=>project(d,true,"",true,1,now);
const sheetID="Sample-sheet_id-0123456789";

test("Only a Sheets ID is retained, and only the administrator can save or see it",()=>{
  const link=sheetLink(sheetID)+"/edit?usp=sharing#gid=42";
  assert.equal(googleSheetId(link),sheetID);
  assert.equal(googleSheetId(link.replace("/d/", "/u/0/d/")),sheetID);
  for (const bad of [link.replace("https:","http:"),link.replace(".com",".com.example.org"),
    link.replace("/d/","/d/e/"),link.replace("docs.","evil@docs."), "not a URL"])
    assert.throws(()=>googleSheetId(bad));
  const d=roster();
  assert.throws(()=>applyChange(d,{type:"sheetSource",id:sheetID},"p0",false,now));
  assert.throws(()=>applyChange(d,{type:"sheetSource",id:link},"",true,now));
  applyChange(d,{type:"sheetSource",id:sheetID},"",true,now);
  assert.equal(admin(d).sheetSource,sheetID);
  for (const id of ["buyer","p0"]) assert.equal(project(d,false,id,false,1,now).sheetSource,undefined);
  applyChange(d,{type:"sheetSource",id:null},"",true,now);
  assert.deepEqual(d,roster());
});

test("Numbered names identify a person, not a role, a favourite store, or a sorted row",()=>{
  const d=roster();
  d.people[1].skill="cashier";
  const {resolve,labels}=sheetPeople(admin(d).people);
  assert.equal(labels.get("p1"),"Мурад 2");
  assert.equal(resolve("Мурад").who,"");
  assert.equal(resolve("мУраД 1").who,"p0");
  assert.equal(resolve("Мурад № 2").who,"p1");
  assert.equal(resolve("Мурад2").who,"p1");
  assert.equal(resolve("Мурад 3").who,"");
  assert.equal(resolve("Амин стажер").who,"p4");
  assert.equal(resolve("Амин").who,"");
  d.people[0].archived=true;
  const after=sheetPeople(admin(d).people);
  assert.equal(after.resolve("Мурад 1").who,"");
  assert.equal(after.resolve("Мурад 2").who,"p1");
});

function grid():ImportSheet {
  const rows:string[][]=Array.from({length:21},()=>["",""]);
  rows[0]=["46388.0","46389.0"];
  for (let i=0;i<4;i++) rows[1+i*5]=Array(2).fill("ST-"+(i+1));
  rows[2]=["Мурад 1 Э","Умар К"];
  rows[3]=["Мурад 2 К",""];
  rows[5]=["Умар Э",""];
  return {name:"Смены",rows,merges:["A4:A5","B3:B4"]};
}
test("Merges inside one half are distinct from a full day across two shifts",()=>{
  const sheet=grid();
  const result=schedules([sheet])[0].months.get(month)!;
  assert.deepEqual(result.map(r=>[r.day,r.period,r.mark,r.name]),[
    [month,0,"Э","Мурад 1"],[month,2,"К","Мурад 2"],[month,1,"Э","Умар"],[add(month,1),0,"К","Умар"],
  ]);
  assert.throws(()=>schedules([{...sheet,merges:["A4:B4"]}]),/объединение/);
  const old=grid();
  old.rows[0][0]="46022";
  const item=schedules([{...sheet,rows:[...old.rows,...sheet.rows]}])[0];
  assert.equal(item.warnings.length,1);
  assert.equal(item.months.get(month)?.length,4);
});

test("An unresolved name must be selected separately for each cell. Re-import cannot duplicate a draft",()=>{
  const sheet=grid();
  sheet.rows[2]=["Мурад Э","Мурад К"];
  const rows=schedules([sheet])[0].months.get(month)!;
  const d=roster();
  const directory=sheetPeople(admin(d).people);
  const edits=new Map<string,SheetEdit>();
  const preview=()=>sheetPreview(admin(d),month,rows,edits,directory);
  assert.equal(preview().issues,2);
  edits.set("A3",{who:"p0"});
  assert.equal(preview().issues,1);
  edits.set("B3",{who:"p1"});
  assert.equal(preview().issues,0);
  assert.equal(preview().change.slots.length,4);
  applyChange(d,preview().change,"",true,now);
  assert.equal(d.drafts[monday(month)].length,4);
  assert.equal(preview().change.slots.length,0);
  assert.ok(preview().review.every(r=>r.status==="same"));
  assert.deepEqual(d.live,[]);
  assert.deepEqual(d.notices,[]);
});

test("Lists require a clear period, year, point and role. Missing roles must be reviewed",()=>{
  for (const sep of [";",",","\t"]) {
    const input=["Имя","Точка","Смена","Дата","Позиция"].join(sep)+"\r\n"+
      ['"Мурад №1"',"СТ-2","вторая","04.01.2027","К"].join(sep)+"\r\n"+
      ["Умар","ST-3","Полная","2027-01-06",""].join(sep);
    const parse=(s:string)=>schedules([delimitedSheet(s)])[0].months.get(month)!;
    const entries=parse(input);
    assert.deepEqual(entries.map(c=>[c.day,c.period,c.shop,c.mark]),[["2027-01-04",1,1,"К"],["2027-01-06",2,2,""]]);
    const v=admin(roster());
    const report=sheetPreview(v,month,entries,new Map(),sheetPeople(v.people));
    assert.equal(report.issues,1);
    assert.deepEqual(report.change.slots,[[4,1,1,"К",0]]);
    assert.throws(()=>parse(input.replace("04.01.2027","31.02.2027")));
    assert.throws(()=>parse(input.replace("СТ-2","ST-9")));
    assert.throws(()=>parse(input.replace("вторая","утром и вечером")));
  }
});

test("Only the agreed Murad fills identify namesakes in calendars and Excel lists",()=>{
  const d=roster();
  const view=admin(d);
  const directory=sheetPeople(view.people);
  const yellow="#FFFF00", orange="#E69138";
  const {resolve}=directory;
  assert.equal(resolve("Мурад",yellow).who,"p0");
  assert.equal(resolve("Мурад стажёр",orange).who,"p1");
  assert.equal(resolve("Мурад К опозд",orange).who,"p1");
  assert.equal(resolve("Мурад К с 11 до него Шамиль",orange).who,"");
  assert.equal(resolve("Мурад",orange).who,"p1");
  assert.equal(resolve("Мурад","#FFFFFF").who,"");
  assert.equal(resolve("Мурад 1",orange).who,"");
  assert.match(resolve("Мурад №2",yellow).issue,/не совпадают/);
  assert.equal(resolve("Мурад 1",yellow).who,"p0");
  assert.equal(resolve("Хаджимурад",yellow).who,"");
  assert.equal(resolve("Умар",orange).who,"p2");
  const calendar=grid();
  calendar.rows[2]=["Мурад К","Мурад Э"];
  calendar.fills=new Map([["A3",yellow],["B3",orange]]);
  const rows=schedules([calendar])[0].months.get(month)!.filter(r=>r.ref.endsWith("3"));
  assert.deepEqual(rows.map(r=>r.fill),[yellow,orange]);
  const list=delimitedSheet("Имя;Смена;Точка;Позиция;Дата\nМурад;1;ST-1;Э;01.01.2027\nМурад;1;ST-1;К;01.01.2027");
  list.fills=new Map([["A2",orange],["A3",yellow]]);
  const assigned=schedules([list])[0].months.get(month)!;
  const preview=sheetPreview(view,month,assigned,new Map(),directory,[]);
  assert.equal(preview.issues,0);
  assert.deepEqual(preview.change.people,["p1","p0"]);
  applyChange(d,preview.change,"",true,now);
  assert.deepEqual(d.drafts[monday(month)].map(s=>[s.who,s.mark]),[["p1","Э"],["p0","К"]]);
  d.people[0].archived=true;
  assert.equal(sheetPeople(admin(d).people).resolve("Мурад",yellow).who,"");
});
