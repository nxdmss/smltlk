import { test } from "node:test";
import assert from "node:assert/strict";
import { foodCards } from "../server/food.mjs";

const product = (group, name, id = name) => ({ id, name, group, unit: "шт" });

test("The display sheet merges group-specific order aliases and preserves independent shelf times", () => {
  const aliases = [
    product("food", "Чикен с курицей"), product("food", "Чикен-ролл с курицей"),
    product("desserts", "Эклер «Сникерс»"), product("desserts", "Блинный"),
    product("cookies", "Печенье нутелла"), product("fruit", "Голубика"),
    product("fruit", "Клубника в шоколаде"), product("bottles", "Фреш гранат 0,33 л"),
    product("bottles", "Фреш апельсин 0,33 л"), product("bases", "Колд брю"),
  ];
  const cards = foodCards(aliases);
  assert.deepEqual(cards, foodCards([]));
  assert.equal(new Set(cards.map(row => row.id)).size, cards.length);
  assert.equal(new Set(cards.map(row => row.group + row.name)).size, cards.length);
  const shelf = name => cards.find(row => row.name === name).shelf;
  assert.equal(shelf("Чикен-ролл с курицей"), "2 дня");
  assert.equal(shelf("Блинный десерт"), "2 дня");
  assert.equal(shelf("Печенье Nutella"), "5 дней");
  assert.equal(shelf("Голубика в шоколаде"), "5 дней");
  assert.equal(shelf("Клубника в шоколаде"), "2 дня");
  assert.equal(shelf("Гранатовый фреш"), "5 дней");
  assert.equal(shelf("Апельсиновый фреш"), "3 дня");
  assert.equal(shelf("Колд брю в бутылке"), "30 дней");
});

test("Generic, similar and renamed order lines do not inherit another product's shelf time", () => {
  const items = [
    product("food", "Сэндвич", "roll-chicken"),
    product("cookies", "Печенье «Кленовый пекан»"),
    product("cookies", "Куки урбеч"), product("cookies", "Печенье овсяное"),
    product("desserts", "Манго"), product("fruit", "Манго свежее"),
    product("food", "constructor"), product("desserts", "__proto__"),
  ];
  const cards = foodCards(items);
  assert.equal(cards.length, foodCards([]).length + items.length);
  for (const { id, name, group } of items) {
    const row = cards.find(card => card.id === "item-" + id);
    assert.equal(row.name, name);
    assert.equal(row.group, group);
    assert.equal(row.shelf, "");
  }
  assert.equal(cards.find(card => card.name === "Кленовый пекан").shelf, "1 день");
  assert.equal(cards.find(card => card.name === "Куки урбеч").ingredients, "Урбеч");
  assert.equal(cards.find(card => card.name === "Тарт").ingredients, "");
});

test("Cards keep stable IDs across reordering and reflect custom catalog changes", () => {
  const items = [product("food", "Тост", "a"), product("food", "Пита", "b")];
  const cards = foodCards(items);
  const reordered = foodCards(items.toReversed());
  for (const card of cards) {
    assert.deepEqual(Object.keys(card).sort(), ["description", "group", "id", "ingredients", "name", "shelf"]);
    assert.ok(card.name && card.id && card.description);
    assert.ok(Object.values(card).every(value => typeof value === "string"));
    assert.deepEqual(reordered.find(row => row.id === card.id), card);
  }
  const replaced = foodCards([product("food", "Тост", "c")]);
  assert.ok(replaced.some(row => row.id === "item-c"));
  assert.ok(!replaced.some(row => row.id === "item-a" || row.id === "item-b"));
});

test("Current shelf lives from the team replace the old sheet for both display and order names", () => {
  const cards = foodCards([product("food", "Круассан"), product("food", "Кленовый пекан"),
    product("desserts", "Тарт"), product("desserts", "Ягодный тарт"), product("cookies", "Творожное печенье")]);
  assert.deepEqual(cards, foodCards([]));
  for (const [name, shelf] of [["Тарт", "3 дня"], ["Круассан", "1 день"],
      ["Кленовый пекан", "1 день"], ["Творожный кукис", "3 дня"]]) {
    assert.equal(cards.find(card => card.name === name).shelf, shelf);
  }
});
