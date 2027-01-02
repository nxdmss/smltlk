import test from "node:test";
import assert from "node:assert/strict";
import { delimitedSheet, schedules, wholeBook } from "../lib/sheet-roster";
import type { ImportSheet } from "../lib/sheet-xlsx";

const jan="2027-01-01", feb="2027-02-01";
function grid(name:string, dates:string[]):ImportSheet {
  const rows:string[][]=Array.from({length:21},()=>dates.map(()=>""));
  rows[0]=dates;
  for (let shop=0;shop<4;shop++) rows[1+shop*5].fill("ST-"+(shop+1));
  rows[2][0]="Мурад 1 Э";
  return {name,rows,merges:[]};
}

test("A workbook keeps all months and conflicting rows with independent cell references",()=>{
  const a=grid("Бариста",[jan,"2027-01-02"]);
  const b=grid("Касса",[jan]);
  b.rows[2][0]="Мурад 2 Э";
  const c=grid("Февраль",[feb]);
  const sheets=schedules([a,b,c]);
  const book=wholeBook(sheets);
  assert.deepEqual(book.days,[jan,"2027-01-02",feb]);
  assert.equal(book.months.size,2);
  const rows=[...book.months.values()].flat();
  assert.deepEqual(rows.map(r=>r.name),["Мурад 1","Мурад 2","Мурад 1"]);
  assert.equal(new Set(rows.map(r=>r.ref)).size,3);
  assert.match(rows[1].ref,/Касса.*A3/);
  assert.equal(wholeBook([sheets[0]]).months.get(jan)?.[0].ref,"A3");
});

test("Only intact calendar columns can be cleared, and a blank month is not a request to delete it",()=>{
  const sheet=grid("Январь",["2027-01-29","2027-01-30","2027-01-31",feb]);
  sheet.rows[6][2]="ST-3";
  const book=wholeBook(schedules([sheet]));
  assert.deepEqual(book.days,["2027-01-29","2027-01-30"]);
  assert.deepEqual([...book.months.keys()],[jan]);
  assert.equal(book.months.get(jan)?.length,1);
  assert.match(book.warnings[0].text,/2027-01-31/);
});

test("A list covers only explicit days. Warnings from unreadable worksheets are not lost or repeated",()=>{
  const list=delimitedSheet("Дата;Точка;Смена;Позиция;Имя\n01.01.2027;ST-1;1;К;Умар\n03.01.2027;ST-1;2;К;Умар");
  const bad=grid("Испорченный",["2027-03-01"]);
  bad.rows[16][0]="ST-3";
  const book=wholeBook(schedules([bad,list,grid("Февраль",[feb])]));
  assert.deepEqual(book.days,[jan,"2027-01-03",feb]);
  assert.equal(book.warnings.length,1);
  assert.match(book.warnings[0].text,/Испорченный.*2027-03-01/);
});

test("Historic helper rows do not shift morning, full-day and evening assignments",()=>{
  for (const leading of [false,true]) {
    const sheet=grid("Архив",[jan]);
    sheet.rows[12][0]="Умар Э";
    sheet.rows[13][0]="Мурад 2 К";
    sheet.rows[20][0]="Мурад 1 К";
    sheet.rows.splice(16,0,["Помощник П"]);
    if (leading) sheet.rows.splice(12,0,["Помощник П"]);
    sheet.rows.push(["Помощник П"]);
    sheet.merges=[leading?"A15:A16":"A14:A15"];
    const book=wholeBook(schedules([sheet]));
    assert.deepEqual(book.months.get(jan)?.map(r=>[r.shop,r.period,r.mark]),[
      [0,0,"Э"],[2,0,"Э"],[2,2,"К"],[3,1,"К"],
    ]);
    assert.match(book.warnings[0].text,/«П»/);
    sheet.rows[16+(leading?1:0)]=["Неясная смена К"];
    assert.throws(()=>schedules([sheet]),/День пропущен/);
  }
});

test("A whole week accidentally dated a year earlier cannot replace the wrong month",()=>{
  const sheet=grid("График",["2027-01-04"]);
  sheet.rows.push(...grid("Ошибочная неделя",["2026-01-11"]).rows,...grid("Последняя",["2027-01-18"]).rows);
  const book=wholeBook(schedules([sheet]));
  assert.deepEqual(book.days,["2027-01-04","2027-01-18"]);
  assert.match(book.warnings[0].text,/даты недели/);
});

const dates=[jan,"2027-01-02","2027-01-03","2027-01-04","2027-01-05","2027-01-06"];
test("Only a unanimous row of four shop labels can restore an empty header with real shifts",()=>{
  const sheet=grid("Январь",dates);
  sheet.rows[6][4]="  ";
  sheet.rows[6][5]="";
  sheet.rows[8][4]="Умар Э";
  sheet.merges=["E9:E10"];
  const read=()=>schedules([sheet])[0];
  const restored=read();
  assert.deepEqual(restored.days,dates.slice(0,5));
  assert.match(restored.warnings[0].text,/E7/);
  const item=restored.months.get(jan)?.find(r=>r.day===dates[4]);
  assert.deepEqual([item?.shop,item?.period,item?.ref],[1,2,"E9"]);
  // A shift on a different shop cannot authorize wiping the unlabelled block.
  sheet.rows[2][5]="Гаджи К";
  assert.ok(!read().days?.includes(dates[5]));
  sheet.rows[6][3]="";
  assert.ok(!read().days?.includes(dates[4]));
  sheet.rows[6][3]="ST-2";
  sheet.rows[6][5]="ST-3";
  assert.ok(!read().days?.includes(dates[4]));
  assert.ok(!read().days?.includes(dates[5]));
});

test("The four ordinary positions survive notes outside matching blocks, but not uncertain layouts",()=>{
  for (const leading of [false,true]) {
    const sheet=grid("Архив",dates.slice(0,5));
    const helper=()=>Array(5).fill("Помощник П");
    for (const offset of [12,15,17,20]) sheet.rows[offset].fill("Умар Э");
    sheet.rows.splice(16,0,helper());
    if (leading) sheet.rows.splice(12,0,helper());
    sheet.rows.push(helper());
    const note=leading?17:16;
    sheet.rows[note][4]="Дополнительная запись";
    sheet.rows[note+6][4]="Ещё одна запись";
    const read=()=>schedules([sheet])[0];
    const book=read();
    assert.deepEqual(book.days,dates.slice(0,5));
    assert.deepEqual(book.months.get(jan)?.filter(e=>e.day===dates[4]).map(e=>[e.shop,e.period]),
      [[2,0],[2,1],[3,0],[3,1]]);
    assert.ok(book.warnings.some(w=>w.text.includes("E"+(note+1)+", E"+(note+7))));
    sheet.rows[note+5][0]="";
    assert.ok(!read().days?.includes(dates[4]));
    sheet.rows[note+5][0]="Умар Э";
    for (const i of [note-4,note-1,note+2,note+5]) sheet.rows[i][4]="";
    assert.ok(!read().days?.includes(dates[4]));
  }
});
