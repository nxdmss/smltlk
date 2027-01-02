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
