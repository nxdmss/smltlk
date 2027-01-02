import test from "node:test";
import assert from "node:assert/strict";
import { type Data,type Shift,type Change,add,monday,presetHours,planned } from "../lib/schedule";
import { applyChange,project,Invalid } from "../lib/roster";
import { sheetPeople } from "../lib/sheet-people";
import { sheetPreview,type SheetEdit } from "../lib/sheet-preview";
import { type SheetEntry } from "../lib/sheet-roster";
import { totalChanges } from "../lib/replace-import";
import { testTeam } from "./people";

type Replacement=Extract<Change,{type:"replaceImport"}>;
const now="2027-01-01T10:00", dec="2026-12-31", jan="2027-01-01", week=monday(dec), feb="2027-02-01";
function row(day:string,id:string,who="p2",patch:Partial<Shift>={}):Shift {
  return {day,id,who,shop:0,mark:"Э",note:"Сохранить",...presetHours(0)[0],...patch};
}
function roster(...live:Shift[]):Data {
  return {people:testTeam(),live,published:[...new Set(live.map(s=>monday(s.day)))],drafts:{},notices:[]};
}
function entry(day:string,person=0,patch:Partial<SheetEntry>={}):SheetEntry {
  const name="Бариста"+String(person+1).padStart(2,"0");
  return {ref:day+"-"+person,day,shop:0,period:0,mark:"Э",name,raw:name+" Э",...patch};
}
function preview(d:Data,rows:SheetEntry[],dates:string[]=[],edits=new Map<string,SheetEdit>()) {
  const view=project(d,true,"",true,3,now);
  const p=sheetPreview(view,"",rows,edits,sheetPeople(view.people),dates);
  assert.ok(p.replacement && p.change.type==="replaceImport");
  return {...p,plan:p.replacement,change:p.change};
}

test("A single replacement swaps occupied roles, drops a missing position, and preserves neighbouring dates across years",()=>{
  const other=row(add(jan,1),"elsewhere");
  const d=roster(row(dec,"past"),row(dec,"gone","p4",{shop:3}),row(jan,"a","p0"),row(jan,"b","p1",{mark:"К"}),other);
  const original=structuredClone(d);
  const rows=[entry(dec,3),entry(jan,1),entry(jan,0,{mark:"К"}),entry(feb,5,{period:2})];
  const {plan,issues,change}=preview(d,rows);
  assert.equal(issues,0);
  assert.equal(plan.monthly.size,3);
  assert.deepEqual(plan.totals,{added:1,replaced:3,removed:1,historical:4});
  assert.equal(plan.removed[0].id,"gone");
  assert.deepEqual(d,original);
  applyChange(d,change,"",true,now);
  assert.deepEqual({...d,drafts:{}},original);
  assert.deepEqual(d.drafts[week].map(s=>[s.who,s.mark]),[["p3","Э"],["p1","Э"],["p0","К"],["p2","Э"]]);
  assert.deepEqual(d.drafts[week].at(-1),other);
  assert.equal(d.drafts[feb][0].end,"23:00");
  assert.equal(totalChanges(preview(d,rows).plan.totals),0);
  const before=structuredClone(d);
  assert.throws(()=>applyChange(d,change,"",true,now),Invalid);
  assert.deepEqual(d,before);
  applyChange(d,{type:"publishMonth",month:"2026-12-01"},"",true,now);
  assert.deepEqual(d.live.filter(s=>s.day===dec).map(s=>s.who),["p3"]);
  assert.deepEqual(d.live.filter(s=>s.day===jan).map(s=>s.who),["p0","p1"]);
  assert.equal(d.drafts[week].find(s=>s.day===jan && s.mark==="Э")?.who,"p1");
});

test("Replacements use existing draft hours, keep exact matches, clear explicit blank dates, and restore live assignments",()=>{
  const d=roster(row(dec,"old"),row(jan,"preserved","p1"),row(feb,"blank"));
  d.drafts[week]=[row(dec,"draft","p3"),d.live[1]];
  d.draftPatterns={[feb]:{1:[{start:"07:00",end:"13:00"},{start:"13:00",end:"22:00"}]}};
  const rows=[entry(dec,2),entry(jan,1),entry(add(feb,1),3,{shop:1,period:1})];
  const {change,plan}=preview(d,rows,[feb]);
  assert.equal(plan.same.size,1);
  assert.equal(plan.totals.removed,1);
  applyChange(d,change,"",true,now);
  assert.equal(d.drafts[week],undefined);
  assert.deepEqual(planned(d,week),d.live.slice(0,2));
  assert.deepEqual(d.drafts[feb].map(s=>[s.day,s.start]),[[add(feb,1),"13:00"]]);
});

test("Corrected hours and absences cannot be overwritten by past imports",()=>{
  const d=roster(row(dec,"locked","p0",{actual:{start:"08:00",end:"14:30"}}),row(dec,"absent","p1",{absent:true,shop:1}));
  const conflict=preview(d,[entry(dec,3)]);
  assert.equal(conflict.issues,1);
  assert.match(conflict.review[0].reason,/невыход/);
  const rows=[entry(dec),entry(dec,4,{shop:2})];
  const {change,plan}=preview(d,rows);
  assert.equal(plan.protectedCount,2);
  assert.equal(plan.totals.removed,0);
  applyChange(d,change,"",true,now);
  for (const s of d.live) assert.deepEqual(d.drafts[week].find(x=>x.id===s.id),s);
});

test("A single faulty month, missing confirmation, conflict, or wrong role cancels the complete transaction",()=>{
  const d=roster(row(dec,"past"));
  d.people[2].skill="cashier";
  const {change}=preview(d,[entry(dec),entry(feb,1)]);
  const before=structuredClone(d);
  assert.throws(()=>applyChange(d,change,"p0",false,now),/администратор/);
  const bad:Replacement[]=[
    {...change,slots:[...change.slots,[1,0,0,"Э",1]]},
    {...change,people:["p0","p2"]},
    {...change,days:[dec,"2027-02-31"]},
    {...change,days:[dec,feb,"2027-03-01"]},
    {...change,days:[dec,dec]},
    {...change,slots:[[0,0,0,"Э",0],[1,5,0,"Э",1]]},
    {...change,slots:[[0,0,0,"Э",0],[2,1,1,"К",1]]},
    {...change,confirmed:{...change.confirmed,historical:0}},
    {...change,confirmed:undefined} as unknown as Replacement,
  ];
  for (const c of bad) assert.throws(()=>applyChange(d,c,"",true,now),Invalid);
  assert.throws(()=>applyChange(d,change,"",true,"2027-02-01T12:00"),/изменился/);
  assert.deepEqual(d,before);
});

test("Skipping unresolved days keeps those days complete, and an empty month cannot clear a roster",()=>{
  const d=roster(row(dec,"keep"),row(jan,"j"));
  const skip=entry(dec,5,{name:"Кто-то"});
  const {change,issues}=preview(d,[skip,entry(jan)], [dec,jan,add(dec,-1)],new Map([[skip.ref,{skip:true}]]));
  assert.equal(issues,0);
  assert.deepEqual(change.days,[jan]);
  applyChange(d,change,"",true,now);
  assert.deepEqual(d.drafts[week][0],d.live[0]);
});

test("A year of shifts round-trips through one validated replacement without duplicate drafts",()=>{
  const d=roster();
  const rows=Array.from({length:365},(_,day)=>Array.from({length:16},(_,i)=>
    entry(add(jan,day),i,{shop:Math.floor(i/4),period:i%4<2 ? 0 : 1,mark:i%2 ? "К" : "Э"}))).flat();
  const {change,issues}=preview(d,rows);
  assert.equal(issues,0);
  assert.equal(change.slots.length,5840);
  applyChange(d,change,"",true,now);
  const all=Object.values(d.drafts).flat();
  assert.equal(new Set(all.map(s=>s.id)).size,5840);
  assert.equal(totalChanges(preview(d,rows).plan.totals),0);
});

test("Only unknown spellings can be linked in bulk, and excluding a day leaves every old position on it intact",()=>{
  const d=roster(row(dec,"past"),row(dec,"past2","p6",{shop:1}));
  d.people[0].name=d.people[1].name="Мурад";
  const view=project(d,true,"",true,1,now);
  const rows=[entry(dec,1,{name:"Мурад"}),entry(dec,2,{shop:1}),entry(jan,3,{name:"Имя из файла"}),entry(feb,3,{name:"Имя из файла"})];
  const previewWith=(omit=new Set<string>())=>sheetPreview(view,"",rows,new Map(),sheetPeople(view.people),
    [dec,jan,feb],new Map([["Имя из файла","p3"],["Мурад","p1"]]),omit);
  assert.equal(previewWith().issues,1);
  assert.deepEqual([...previewWith().unknown],[["Имя из файла",2]]);
  const filtered=previewWith(new Set([dec]));
  assert.equal(filtered.issues,0);
  assert.deepEqual(filtered.change.people,["p3"]);
  applyChange(d,filtered.change,"",true,now);
  assert.deepEqual(d.drafts[week].filter(s=>s.day===dec),d.live);
});
