import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, Invalid, project } from "../lib/roster";
import { type Change, type Data, type Shift, type PlanSlot, monday, presetHours } from "../lib/schedule";
import { type ImportItem, validateImport } from "../lib/import-draft";
import { duties, roleLabel, roleChange } from "../lib/full-shifts";
import { testTeam } from "./people";

type Draft = Extract<Change, { type: "importDraft" }>;
const month = "2027-01-01", week = monday(month), now = "2026-12-30T12:00";
function roster(...live: Shift[]): Data {
  return {
    people: testTeam(), live, published: [...new Set(live.map(s => monday(s.day)))], drafts: {}, notices: [],
  };
}
const item: ImportItem = { day: month, shop: 0, period: 0, mark: "Э", who: "p0" };
const first: PlanSlot = [1, 0, 0, "Э", 0];
function draft(...slots: PlanSlot[]): Draft {
  return { type: "importDraft", month, people: ["p0","p1"], slots };
}
function shift(change: Partial<Shift> = {}): Shift {
  return { day: month, shop: 0, who: "p2", id: "original", mark: "Э", note: "Сохранить", ...presetHours(0)[0], ...change };
}
function reject(d: Data, change: Draft, reason: RegExp, owner = true, time = now) {
  const before = structuredClone(d);
  assert.throws(() => applyChange(d,change,"",owner,time), e => e instanceof Invalid && reason.test(e.message));
  assert.deepEqual(d,before);
}

test("An administrator imports manual duties with the weekly hours without disturbing any other records", () => {
  const d = roster(shift({day:"2026-12-31"}),shift({day:"2027-01-08",id:"next"}));
  d.people[0].badge = "management";
  d.people[1].planPreference = { shop:1, priority:"only", onRequest:true };
  d.drafts[week] = [{ ...d.live[0], note:"Ручная правка" }];
  d.draftPatterns = { [week]: { 0: [{start:"08:00",end:"14:30"},{start:"14:30",end:"22:00"}] } };
  d.planSettings = { [month]: { from:month, excluded:["p1"], rules:[], allowFull:false } };
  d.swaps = [{id:"x",from:"p2",to:"p0",give:"original",take:null,signature:"",seen:false}];
  const before = structuredClone(d);
  const c = draft([4,1,1,"К",1],[1,0,2,"Э",0],[1,0,1,"К",1]);
  assert.equal(applyChange(d,c,"",true,now),undefined);
  assert.deepEqual({...d,drafts:before.drafts},before);
  assert.deepEqual(d.drafts[week][0],before.drafts[week][0]);
  assert.deepEqual(d.drafts["2027-01-04"][1],before.live[1]);
  const additions = [...d.drafts[week].slice(1),d.drafts["2027-01-04"][0]];
  assert.deepEqual(additions.map(({id,...s})=>s),[
    { day:month, shop:0, who:"p0", mark:"Э", start:"08:00", end:"22:00", note:"" },
    { day:month, shop:0, who:"p1", mark:"К", start:"14:30", end:"22:00", note:"" },
    { day:"2027-01-04", shop:1, who:"p1", mark:"К", start:"15:00", end:"23:00", note:"" },
  ]);
  assert.equal(new Set(additions.map(s => s.id)).size,3);
  assert.deepEqual(project(d,false,"p0",false,1,now).board,project(before,false,"p0",false,1,now).board);
  reject(d,c,/Уже в графике/);
});

test("Employee collisions and overbooking flag affected rows, in either order", () => {
  const original = roster();
  const full: ImportItem = {...item,period:2};
  for (const other of [item, {...item,period:1}, {...item,shop:1}, {...item,mark:"К"}] as ImportItem[]) {
    for (const batch of [[full,other], [other,full]]) {
      assert.ok(validateImport(original,month,batch,now).every(Boolean));
    }
  }
  assert.ok(validateImport(original,month,[item,{...item,period:1,shop:1}],now).every(Boolean));
  reject(original,draft(first,first),/несовместимые/);
  const crowded:ImportItem[]=[full,{...item,period:1,who:"p1"},{...item,period:1,who:"p2",mark:"К"}];
  assert.ok(validateImport(original,month,crowded,now).every(reason=>reason.includes("больше двух")));
  reject(original,{...draft([1,0,1,"К",1],[1,0,2,"К",0],[1,0,1,"Э",2]),people:["p0","p1","p2"]},/больше двух/);
  reject(original,draft(first,[1,1,1,"Э",0]),/несовместимые/);
  assert.deepEqual(original,roster());
});

test("Additive import keeps both same-role workers and counts each full shift once per half", () => {
  for (const mark of ["Э","К"] as const) {
    const d = roster(shift({mark}));
    if (mark==="К") d.people[1].skill="cashier";
    const incoming:ImportItem[]=[{...item,mark,who:"p2"},{...item,mark,period:2},{...item,mark,period:1,who:"p1"}];
    assert.deepEqual(validateImport(d,month,incoming,now),["Уже в графике","",""]);
    applyChange(d,draft([1,0,1,mark,1],[1,0,2,mark,0]),"",true,now);
    assert.deepEqual(d.drafts[week].map(s=>[s.who,s.mark,s.end]),[
      ["p2",mark,"15:00"],["p0",mark,"23:00"],["p1",mark,"23:00"],
    ]);
    assert.equal(d.drafts[week][0].note,"Сохранить");
    assert.deepEqual(validateImport(d,month,incoming,now),Array(3).fill("Уже в графике"));
  }
});

test("A role change joins adjacent halves at one point, with no second insertion on retry", () => {
  const d = roster();
  const second: ImportItem = {...item,period:1,mark:"К"};
  assert.deepEqual(validateImport(d,month,[item,second],now),["",""]);
  applyChange(d,draft(first),"",true,now);
  assert.deepEqual(validateImport(d,month,[item,second],now),["Уже в графике",""]);
  applyChange(d,draft([1,0,1,"К",0]),"",true,now);
  const merged = duties(d.drafts[week],d);
  assert.equal(merged.length,1);
  assert.equal(merged[0].full,true);
  assert.equal(roleLabel({...merged[0],switchAt:roleChange(merged[0])}),"Э → К");
  assert.deepEqual(validateImport(d,month,[item,second],now),["Уже в графике","Уже в графике"]);
  const gap = roster();
  gap.patterns = { [week]: { 0:[{start:"08:00",end:"14:00"},{start:"15:00",end:"22:00"}] } };
  reject(gap,draft([1,0,2,"Э",0]),/перерыв/);
  reject(gap,draft(first,[1,0,1,"К",0]),/несовместимые/);
});

test("Neither live nor draft occupations or corrections are overwritten, including custom hours", () => {
  const d = roster(shift(),shift({id:"also",who:"p3"}));
  d.drafts[week] = [shift({mark:"К"})];
  reject(d,draft(first),/занята/);
  d.live.pop();
  d.drafts[week].push(shift({id:"another",who:"p4",mark:"К"}));
  reject(d,draft([1,0,0,"К",1]),/занята/);
  reject(roster(shift({mark:"Э/К"})),draft([1,0,2,"К",0]),/занята/);
  reject(roster(shift({end:"16:00"})),draft([1,0,1,"Э",0]),/занята/);
  reject(roster(shift({who:"p0",actual:{start:"08:00",end:"16:00"}})),draft([1,0,1,"К",0]),/уже есть/);
  reject(roster(shift({who:"p0",absent:true})),draft([1,0,1,"Э",0]),/уже есть/);
  reject(roster(shift({who:"p0"})),draft([1,1,1,"Э",0]),/уже есть/);
  reject(roster(shift({who:"p0"})),draft(first),/Уже в графике/);
});

test("Untrusted import payloads cannot bypass access, date checks, station grants or atomicity", () => {
  const d = roster();
  const c = draft(first);
  reject(d,c,/администратор/,false);
  reject(d,c,/началась/,true,month+"T07:30");
  reject(d,c,/началась/,true,"2027-01-02T00:00");
  reject(d,{ ...c,month:"2027-01-02" },/месяц/);
  reject(d,{ ...draft([29,0,0,"Э",0]),month:"2027-02-01" },/Дата/);
  reject(d,draft(),/количество/);
  reject(d,draft(...Array(497).fill(first)),/количество/);
  for (const slot of [null, [], [1,0,0,"Э",0,"unsafe"], [1,0,0,"Э",-1], ["1",0,0,"К",0], [1,-1,0,"К",1],
    [1,0,0,"Э/К",0], [1,0,3,"Э",0], [1,0,2,"Э",2], [1,0,2,"Э",0.5]])
    reject(d,draft(first,slot as PlanSlot),/./);
  for (const people of [["p1","p1"],[],["missing"]]) reject(d,{ ...c,people },/список/);
  d.people[1].skill = "cashier";
  d.drafts[week] = [shift({day:"2026-12-31"})];
  reject(d,draft(first,[14,2,1,"К",1],[31,3,2,"Э",1]),/допуска/);
  delete d.people[1].skill;
  reject(d,draft(first,[31,3,0,"К",1]),/допуска/);
  d.people[1].archived = true;
  reject(d,c,/список/);
});

test("A complete month fits one request, with no automatic scheduling limits or duplicate shifts", () => {
  const d = roster();
  const c = draft();
  c.people = d.people.slice(0,8).map(p=>p.id);
  for (let day=1;day<=31;day++) {
    for (let i=0;i<8;i++) {
      const shop = Math.floor(i/2);
      c.slots.push([day,shop,0,i%2 ? "К" : "Э",i], [day,shop,1,i%2 ? "Э" : "К",i]);
    }
  }
  assert.ok(Buffer.byteLength(JSON.stringify({version:1,change:c})) < 32768);
  applyChange(d,c,"",true,now);
  const shifts = Object.values(d.drafts).flat();
  assert.equal(shifts.length,496);
  assert.equal(duties(shifts,d).length,248);
  assert.deepEqual(d.live,[]);
  reject(d,c,/Уже в графике/);
});
