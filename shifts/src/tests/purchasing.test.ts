import test from "node:test";
import assert from "node:assert/strict";
import { changeSupplier, chatLink, needed, ordersFor, phoneNumber } from "../requests/purchasing";
import type { Product } from "../requests/model";

test("Top-ups use only positive deficits, including fractional units", () => {
  assert.equal(needed(1,3),2);
  assert.equal(needed(1),0);
  assert.equal(needed(3,3),0);
  assert.equal(needed(4,3),0);
  assert.equal(needed(.999,1.001),.002);
});

test("The click-to-chat URL has one encoded message and a normalized number", () => {
  const message = "ST-4\n• Милка × 2 шт.\nЧай & кофе? #1";
  const link = new URL(chatLink("+1 (202) 555-0101",message));
  assert.equal(link.origin,"https://wa.me");
  assert.equal(link.pathname,"/12025550101");
  assert.deepEqual([...link.searchParams],[["text",message]]);
  assert.equal(phoneNumber("8 (900) 000-00-00"),"79000000000");
  assert.throws(()=>phoneNumber("123"));
  assert.throws(()=>phoneNumber("12025550101?text=other"));
});

test("Without a supplier number WhatsApp lets the user pick a chat with the order already filled in", () => {
  const message = "ST-4\n• Манго в шоколаде × 10 шт.\nЧай & кофе? #1";
  const link = new URL(chatLink("",message));
  assert.equal(link.origin,"https://wa.me");
  assert.equal(link.pathname,"/");
  assert.deepEqual([...link.searchParams],[["text",message]]);
});

test("Reassigning and removing a supplier never sends products to the previous supplier", () => {
  const milk: Product = { id:"milk", name:"Милка", group:"desserts", unit:"шт" };
  const fruit = { id:"fruit", name:"Фрукты", products:[], phone:"" };
  const cake = { id:"cake", name:"Десерты", products:["milk"], phone:"12025550101" };
  const book = { version:1, catalog:1, suppliers:[fruit,cake] };
  const points = [{ kamila:{ id:1, author:"Автор", date:"2026-12-31T12:04", revision:0, lines:[{...milk,amount:1}] } }];
  const moved = changeSupplier(book,[milk],{...fruit,products:["milk"]},false);
  assert.deepEqual(moved[1].products,[]);
  assert.equal(ordersFor(points,[{milk:3}],moved)[0].supplier?.id,"fruit");
  const removed = changeSupplier({...book,suppliers:moved},[milk],fruit,true);
  assert.equal(ordersFor(points,[{milk:3}],removed)[0].supplier,undefined);
  assert.throws(()=>changeSupplier(book,[milk],{...fruit, phone:cake.phone},false));
});
