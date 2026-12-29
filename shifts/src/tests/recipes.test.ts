import { sheetEntries } from "../recipes/sheet";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Card } from "../recipes/catalog";
import { indexCards, matchingVariant, measures } from "../recipes/measures";

test("Recipe totals keep weight, volume and garnish separate", () => {
  const x = measures([
    { name:"А", amount:0.3, unit:"г" },
    { name:"Б", amount:10, unit:"мл" },
    { name:"В", amount:1, high:2, unit:"кубик" },
    { name:"Г", amount:null, unit:"", text:"по вкусу" },
  ], 3);
  assert.equal(x.total.replaceAll("\u00a0"," "), "0,9 г + 30 мл");
  assert.equal(x.values[2],"3–6\u00a0кубиков");
  assert.equal(x.values[3],"по вкусу");
  assert.equal(measures([{name:"Д",amount:5,unit:""}]).total, "");
});

test("Search finds sizes, aliases and linked preparations in the loaded menu", () => {
  const sample: Card = {
    id:"a", name:"Зелёный", group:"prep", source:1, tip:"", steps:[],
    variants:[{label:"Порция", items:[]}],
  };
  const tea: Card = {
    ...sample, id:"b", group:"tea", name:"Чай", aliases:"фирменный",
    variants:[{label:"Маленький",items:[]},{label:"Большой",items:[{name:"Основа",ref:"a",amount:1,unit:"г"}]}],
  };
  const {search} = indexCards([sample,tea]);
  assert.deepEqual(search("зеленый чай"),[tea]);
  assert.deepEqual(search("ФИРМЕННЫЙ"),[tea]);
  assert.equal(matchingVariant(tea,"чай большой"),1);
  assert.deepEqual(indexCards([]).search("чай"),[]);
});


const drink: Card = {
  id:"example", name:"Напиток", group:"sweet", source:2, tip:"", steps:[],
  variants:[
    {label:"100 мл", items:[{name:"Основа",amount:25,unit:"г"}], temp:"60 °C"},
    {label:"200 мл", items:[{name:"Основа",amount:50,unit:"г"}], temp:"65 °C"},
  ],
};

test("Every size shows its own amounts and opens that exact serving", () => {
  const entries = sheetEntries(drink, "");
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map(c => c.variant), [0,1]);
  assert.deepEqual(entries.map(c => c.temperature), ["60 °C","65 °C"]);
  assert.deepEqual(entries.map(c => c.rows[0].value), ["25 г","50 г"]);
  assert.deepEqual(sheetEntries(drink,"напиток 200 мл"), [entries[1]]);
  assert.equal(sheetEntries(drink,"мл").length, 2);
});

test("Fruit alternatives share a cell only if every quantity agrees", () => {
  const fruit: Card = {...drink, variants: ["Яблоко","Груша"].map(label => ({
    label, items:[{name:label,amount:30,unit:"г"},{name:"Вода",amount:50,unit:"мл"}],
  }))};
  const entries = sheetEntries(fruit, "");
  assert.equal(entries.length,1);
  assert.equal(entries[0].rows[0].name,"Яблоко или груша");
  assert.equal(sheetEntries(fruit,"груша")[0].variant,1);
  fruit.variants[1].items[0].unit = "мл";
  assert.equal(sheetEntries(fruit,"").length,2);
});

test("An unknown unit or garnish is never given a guessed weight on the sheet", () => {
  const entries = sheetEntries({...drink, variants:[{label:"",items:[
    {name:"Сок",amount:120,unit:""},{name:"Лёд",amount:null,unit:"",text:"Без дозировки"},
  ]}]}, "");
  assert.deepEqual(entries[0].rows.map(r => r.value),["120","Без дозировки"]);
});
