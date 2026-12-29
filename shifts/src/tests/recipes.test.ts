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
    id:"a", name:"Зелёный", group:"prep", source:1, tip:"", steps:[], art:"jar", color:"#000",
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
