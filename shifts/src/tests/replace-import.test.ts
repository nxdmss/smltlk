import test from "node:test";
import assert from "node:assert/strict";
import { type Data,type Shift,type Change,add,monday,presetHours,planned } from "../lib/schedule";
import { applyChange,project,Invalid } from "../lib/roster";
import { sheetPeople } from "../lib/sheet-people";
import { prepareSheet,sheetPreview,type SheetEdit } from "../lib/sheet-preview";
import { type SheetEntry } from "../lib/sheet-roster";
import { totalChanges } from "../lib/replace-import";
import { monthGrid } from "../lib/month-grid";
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

function quick(d:Data,rows:SheetEntry[],dates=rows.map(s=>s.day),edits=new Map<string,SheetEdit>()) {
  const view=project(d,true,"",true,3,now);
  const p=prepareSheet(view,"",rows,edits,sheetPeople(view.people),dates);
  assert.ok(p.replacement && p.change.type==="replaceImport");
  return {...p,plan:p.replacement,change:p.change};
}

test("A quick replacement leaves vacancies instead of stale duties on mixed, placeholder-only and blank dates",()=>{
  const next=add(jan,1), blank=add(jan,2);
  const locked=row(jan,"worked","p4",{shop:2,actual:{start:"08:00",end:"15:00"}});
  const absent=row(jan,"absent","p5",{shop:3,absent:true});
  const d=roster(row(jan,"question","p1",{mark:"К"}),row(jan,"former","p2",{shop:1}),
    row(next,"unknown"),row(blank,"blank"),locked,absent,row(feb,"another month"));
  const rows=[entry(jan),entry(jan,1,{name:"??????",mark:""}),entry(jan,2,{name:"Хава",shop:1}),
    entry(jan,3,{name:"Бариста04 (Ш)",shop:1,mark:"К"}),entry(next,0,{name:"?",mark:""}),
    entry(feb,0,{name:"Нет в команде"})];
  const dates=[jan,next,blank,feb];
  const q=quick(d,rows,dates);
  assert.equal(q.issues,0);
  assert.deepEqual(q.change.days,[jan,next,blank]);
  assert.equal(q.change.preserve,undefined);
  assert.equal(q.change.slots.length,1);
  assert.equal(q.plan.totals.removed,4);
  assert.equal(q.plan.protectedCount,2);
  const before=structuredClone(d);
  applyChange(d,q.change,"",true,now);
  assert.deepEqual(d.live,before.live);
  assert.deepEqual(d.notices,before.notices);
  assert.equal(d.drafts[feb],undefined);
  assert.deepEqual(d.drafts[week].filter(s=>s.who!=="p0"),[locked,absent]);
  assert.equal(totalChanges(quick(d,rows,dates).plan.totals),0);
});

test("Quick replacement skips incompatible assignments, deduplicates exact rows and allows manual corrections",()=>{
  const d=roster();
  const rows=[entry(jan),entry(jan,0,{ref:"copy"}),entry(jan,1,{shop:1}),
    entry(jan,1,{ref:"other",shop:2}),entry(jan,1,{ref:"duplicate",shop:2}),
    entry(jan,2,{shop:3,mark:""})];
  const q=quick(d,rows);
  assert.equal(q.issues,0);
  assert.deepEqual(q.change.people,["p0"]);
  assert.equal(q.change.slots.length,1);
  const edits=new Map<string,SheetEdit>([[rows.at(-1)!.ref,{skip:false}]]);
  assert.equal(quick(d,rows,[jan],edits).issues,1);
  edits.set(rows.at(-1)!.ref,{skip:false,mark:"К"});
  const corrected=quick(d,rows,[jan],edits);
  assert.equal(corrected.issues,0);
  assert.deepEqual(corrected.change.people,["p0","p2"]);
});

test("Trainee labels keep both Muhammads on the till and only inherit a consistent Murad fill",()=>{
  const d=roster();
  d.people[0].name=d.people[1].name="Мухаммад";
  d.people[0].skill="cashier";
  d.people[2].name=d.people[3].name="Мурад";
  const rows=[entry(jan,0,{name:"Мухаммад",mark:"К"}),entry(jan,1,{name:"Мухаммад стажер",mark:"К",shop:1}),
    entry(jan,2,{name:"Мурад стажер",shop:2,fill:"#E69138"}),entry(feb,3,{name:"Мурад стажёр",fill:"#FFFFFF"})];
  const q=quick(d,rows);
  assert.deepEqual(q.review.map(r=>r.who),["p1","p0","p3","p3"]);
  d.people[0].skill="barista";
  const ambiguous=quick(d,[...rows,entry(dec,4,{name:"Мурад стажер",fill:"#FFFF00"})]);
  assert.equal(ambiguous.review.filter(r=>r.status==="skip").length,3);
  assert.equal(ambiguous.review.find(r=>r.entry.day===feb)?.who,"");
});

test("An administrator can bind a validated Google Sheet in the same transaction as the draft",()=>{
  const d=roster();
  d.sheetSource="Previous-sheet-123456";
  const change={...quick(d,[entry(jan)]).change,sourceId:"Test-suite-sheet-002"};
  const before=structuredClone(d);
  assert.throws(()=>applyChange(d,change,"p0",false,now),/администратор/);
  assert.throws(()=>applyChange(d,{...change,sourceId:"https://bad.example"},"",true,now),/ссылку/);
  assert.throws(()=>applyChange(d,{...change,confirmed:{...change.confirmed,removed:1}},"",true,now),/изменился/);
  assert.deepEqual(d,before);
  applyChange(d,change,"",true,now);
  assert.equal(d.sheetSource,change.sourceId);
  assert.equal(d.drafts[week].length,1);
  assert.equal(project(d,false,"p0",false,4,now).sheetSource,undefined);
});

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

test("A coworker on the same station does not replace a listed time correction",()=>{
  const locked=row(dec,"locked","p0",{actual:{start:"08:00",end:"14:30"}});
  const d=roster(locked);
  const p=preview(d,[entry(dec,1),entry(dec,0)]);
  assert.equal(p.issues,0);
  assert.deepEqual(p.plan.totals,{added:1,replaced:0,removed:0,historical:1});
  applyChange(d,p.change,"",true,now);
  assert.deepEqual(d.drafts[week].find(s=>s.id==="locked"),locked);
  assert.equal(d.drafts[week].length,2);
});

test("Reordering identical positions preserves exact employee ids and notes before pairing replacements",()=>{
  const d=roster();
  const keep=row(jan,"keep","p0");
  d.drafts[week]=[keep,row(jan,"other","p1")];
  const rows=[entry(jan,2),entry(jan,0)];
  const p=preview(d,rows);
  assert.equal(p.issues,0);
  assert.deepEqual(p.plan.totals,{added:0,replaced:1,removed:0,historical:1});
  assert.equal(p.review[0].previous?.id,"other");
  assert.equal(p.review[1].status,"same");
  applyChange(d,p.change,"",true,now);
  assert.deepEqual(d.drafts[week][1],keep);
  assert.equal(totalChanges(preview(d,rows.reverse()).plan.totals),0);
});

test("A supplied morning and evening at different shops stay separate unless hours overlap",()=>{
  const d=roster();
  const rows=[entry(jan,0,{mark:"К"}),entry(jan,0,{ref:"evening",shop:1,period:1,mark:"К"})];
  const p=preview(d,rows);
  assert.equal(p.issues,0);
  applyChange(d,p.change,"",true,now);
  assert.deepEqual(d.drafts[week].map(s=>[s.who,s.shop,s.start,s.end]),[
    ["p0",0,"07:30","15:00"],["p0",1,"15:00","23:00"],
  ]);
  assert.equal(totalChanges(preview(d,rows).plan.totals),0);
  assert.equal(preview(d,[rows[0],{...rows[1],period:0}]).issues,2);
  d.patterns={[week]:{1:[{start:"07:30",end:"14:30"},{start:"14:30",end:"22:00"}]}};
  assert.equal(preview(d,rows).issues,2);
});

test("Islam names resolve independently of old trainee labels, other rows, fill or station",()=>{
  const d=roster();
  d.people[0].name=d.people[1].name="Ислам";
  const directory=sheetPeople(d.people);
  for (const name of ["Ислам","ислам 1","Ислам №1"]) assert.equal(directory.resolve(name,"#E69138").who,"p0");
  for (const name of ["Ислам 2","Ислам № 2","Ислам стажёр","ИСЛАМ СТАЖЕР","Ислам новенький","Ислам  новенький стажёр"])
    assert.equal(directory.resolve(name,"#FFFF00").who,"p1");
  assert.equal(directory.resolve("Ислам 1 стажёр").who,"");
  assert.equal(directory.resolve("Ислам 3").who,"");
  d.people[1].archived=true;
  assert.equal(sheetPeople(d.people).resolve("Ислам стажер").outside,"archived");
  d.people.splice(1,1);
  assert.equal(sheetPeople(d.people).resolve("Ислам стажёр").who,"");
});

test("Both Islam cards keep their sheet roles in drafts and published day columns, including a full shift",()=>{
  const d=roster();
  d.people[0].name=d.people[1].name="Ислам";
  const day=add(jan,6);
  const rows=[
    entry(day,0,{name:"Ислам стажер",shop:1}),entry(day,1,{name:"Ислам",shop:2,period:1}),
    entry(day,2,{mark:"К"}),entry(day,3,{mark:"К"}),
    entry(add(day,2),0,{name:"Ислам",shop:2,period:1}),entry(add(day,2),1,{name:"Ислам новенький",shop:2,period:2}),
  ];
  const p=preview(d,rows);
  assert.equal(p.issues,0);
  applyChange(d,p.change,"",true,now);
  const grid=monthGrid(project(d,true,"",true,1,now),jan);
  assert.deepEqual(grid.groups[0].sections[6].am.map(s=>s.mark),["К","К"]);
  assert.equal(grid.groups[1].sections[6].am[0].duty?.who,"p1");
  assert.equal(grid.groups[2].sections[6].pm[0].duty?.who,"p0");
  const ninth=grid.groups[2].sections[8];
  assert.deepEqual([...ninth.full,...ninth.pm].map(s=>[s.duty?.who,s.mark]),[["p1","Э"],["p0","Э"]]);
  assert.equal(totalChanges(preview(d,rows).plan.totals),0);
  applyChange(d,{type:"publishMonth",month:jan},"",true,now);
  assert.equal(d.live.length,rows.length);
  const published=monthGrid(project(d,false,"p0",false,1,now),jan).groups[2].sections[8];
  assert.deepEqual([...published.full,...published.pm].map(s=>[s.mine,s.mark]),[[false,"Э"],[true,"Э"]]);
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

test("Outside and archived staff never block an active employee in the same day or clear a skipped position",()=>{
  const existing=row(dec,"existing","p5",{mark:"К",note:"Ручная смена"});
  const removed=row(dec,"really-empty","p6",{shop:2});
  const allOutside=row(jan,"keep-entire-day","p7");
  const inDraft=row(dec,"in-draft","p8",{mark:"К",shop:1});
  const d=roster(existing,removed,allOutside);
  d.people[3].archived=true;
  d.drafts[week]=[existing,removed,inDraft,allOutside];
  const rows=[
    entry(dec,0),entry(dec,1,{name:"Хава",mark:"К"}),
    entry(dec,3,{shop:1,mark:"К"}),entry(jan,1,{name:"Бика"}),entry(jan,2,{name:"Сания",mark:"К"}),
  ];
  const p=preview(d,rows,[dec,jan]);
  assert.equal(p.issues,0);
  assert.deepEqual(p.change.people,["p0"]);
  assert.deepEqual(p.change.days,[dec]);
  assert.equal(p.review.filter(r=>r.outside).length,4);
  assert.equal(p.plan.preservedCount,2);
  assert.deepEqual(p.plan.removed,[removed]);
  const before=structuredClone(d);
  applyChange(d,p.change,"",true,now);
  assert.deepEqual({...d,drafts:{}},{...before,drafts:{}});
  for (const original of [existing,inDraft,allOutside]) assert.deepEqual(d.drafts[week].find(s=>s.id===original.id),original);
  assert.ok(d.drafts[week].some(s=>s.who==="p0" && s.day===dec));
  assert.equal(totalChanges(preview(d,rows).plan.totals),0);
});

test("A skipped full day slot preserves both halves, with no exemptions for an invalid preserve mask",()=>{
  const first=row(dec,"first","p1",{shop:3,mark:"К"});
  const second=row(dec,"second","p2",{shop:3,mark:"К",...presetHours(3)[1]});
  const d=roster(first,second);
  const rows=[entry(dec,0),entry(dec,1,{name:"Сания",shop:3,period:2,mark:"К"})];
  const {change,plan}=preview(d,rows);
  assert.equal(plan.preservedCount,2);
  const before=structuredClone(d);
  for (const preserve of [[],[-1],[0.1],[65536],[0,0],[0]]) {
    assert.throws(()=>applyChange(d,{...change,preserve},"",true,now),Invalid);
    assert.deepEqual(d,before);
  }
  applyChange(d,change,"",true,now);
  assert.equal(d.drafts[week].length,3);
  assert.deepEqual(d.drafts[week].filter(s=>s.shop===3),[first,second]);
});

test("An active assignment wins over another entry with an unknown name in that position",()=>{
  const d=roster(row(dec,"old"));
  const p=preview(d,[entry(dec,1,{name:"Хава"}),entry(dec,0)]);
  assert.equal(p.issues,0);
  assert.equal(p.plan.totals.replaced,1);
  assert.equal(p.plan.preservedCount,0);
  applyChange(d,p.change,"",true,now);
  assert.deepEqual(d.drafts[week].map(s=>s.who),["p0"]);
});

test("Current and historic name variants preserve identity and distinguish paired trainees from namesakes",()=>{
  const d=roster();
  ["Умар","Ислам","Ислам стажёр","Мурад","Мурад стажер"].forEach((name,i)=>{d.people[i].name=name});
  const rows=[
    entry(jan,0,{name:"УМАР стажер"}),
    entry(jan,1,{name:"Ислам",shop:1}),
    entry(jan,2,{name:"Ислам стажер",shop:1,mark:"К"}),
    entry(jan,3,{name:"Мурад",shop:2}),
    entry(jan,4,{name:"Мурад стажер",shop:2,mark:"К",fill:"#E69138"}),
  ];
  const p=preview(d,rows);
  assert.deepEqual(p.review.map(r=>r.who),["p0","p1","p2","","p4"]);
  assert.equal(p.issues,1);
  assert.equal(p.review[3].outside,false);
  d.people[5].name="Умар";
  assert.equal(preview(d,rows).review[0].status,"check");
});

test("Additive import also ignores names outside the roster and allows a typo to be corrected",()=>{
  const d=roster();
  const view=project(d,true,"",true,1,now);
  const rows=[entry(feb,0),entry(feb,1,{name:"Хава",mark:"К"})];
  const check=(edits=new Map<string,SheetEdit>())=>sheetPreview(view,feb,rows,edits,sheetPeople(view.people));
  assert.equal(check().issues,0);
  assert.equal(check().review[1].status,"skip");
  assert.deepEqual(check().change.people,["p0"]);
  assert.equal(check(new Map([[rows[1].ref,{skip:false}]])).issues,1);
  assert.deepEqual(check(new Map([[rows[1].ref,{skip:false,who:"p1"}]])).change.people,["p0","p1"]);
});
