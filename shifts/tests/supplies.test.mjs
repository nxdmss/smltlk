import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { store, LOCAL } from "../server/store.mjs";
import { loadSchedule } from "../server/import.mjs";

function setup(t) {
  const temp = mkdtempSync(join(tmpdir(), "shop-request-"));
  const open = () => store(join(temp,"db"), join(temp,"backup"));
  let db = open();
  t.after(() => { db.close(); rmSync(temp, { recursive: true, force: true }); });
  const base = loadSchedule();
  base.data.people[0].name = "Первый";
  base.data.people.push({ ...base.data.people[0], id: "p1", name: "Второй" });
  db.init(base, "401", "402");
  db.enroll("Второй", "403");
  const sign = pin => ({ session: db.login({pin}, LOCAL).session, origin: LOCAL });
  const who = { admin: sign("401"), staff: sign("402"), other: sign("403") };
  function action(user, action, fields = {}) {
    return db.perform(who[user], "supplies", { action, ...fields });
  }
  const read = user => db.perform(who[user], "view", {});
  const { items, version } = action("staff", "catalog");
  const id = name => items.find(i => i.name === name).id;
  const draft = () => ({
    shop: 0, token: randomUUID(), version, orderUnit: "шт",
    order: { [id("Круассан")]: 6, [id("Кленовый пекан")]: 4, [id("Сэндвич")]: 0 },
    stock: { [id("Круассан")]: 0, [id("Кленовый пекан")]: 3, [id("Малиновая")]: 1710 },
    kamila: { [id("Милка")]: 0, [id("Куки шоколад")]: 1 },
    needs: [" Лайм   2 кг ", "Стаканы"],
  });
  return { action, read, id, items, version, draft, db, temp, sign,
    restart: () => { db.close(); db = open(); } };
}

test("A single dated submission keeps three kinds of quantity separate and notifies only the manager", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-29T21:15:00Z"));
  const { action, read, items, draft, restart } = setup(t);
  const old = read("admin");
  assert.equal(items.filter(x => ["bases","bottles","food"].includes(x.group)).length, 13);
  assert.equal(items.length, 31);
  assert.ok(items.every(p => !/панини/i.test(p.name)));
  const body = { ...draft(), account: "p0" };
  const sent = action("staff","submit",{ ...body, date:"2025-01-01", author:"Someone else" });
  assert.equal(sent.date, "2026-12-30T00:15");
  assert.match(sent.author, /^Первый/);
  assert.equal(sent.shop,0);
  assert.equal(sent.seen,false);
  assert.deepEqual(sent.counts,{order:2, stock:3, kamila:2});
  assert.deepEqual(sent.contents.total,{workshop:13,shop:18});
  assert.deepEqual(sent.contents.needs,["Лайм 2 кг","Стаканы"]);
  assert.equal(sent.contents.stock.find(p=>p.name==="Малиновая").amount,1710);
  assert.equal(sent.contents.stock.find(p=>p.name==="Круассан").amount,0);
  assert.equal(sent.contents.order.find(p=>p.name==="Круассан").amount,6);
  assert.equal(sent.contents.kamila.find(p=>p.name==="Милка").amount,0);
  assert.equal(read("admin").version,old.version);
  assert.equal(read("admin").supplies.unread[0].id,sent.id);
  assert.equal(read("staff").supplies.unread.length,0);
  assert.equal(action("other","list").entries.length,0);
  assert.throws(()=>action("other","open",{id:sent.id}),e=>e.status===404);
  assert.equal(action("staff","open",{id:sent.id}).seen,false);
  restart();
  assert.throws(()=>action("other","submit",body),e=>e.status===403);
  assert.equal(action("staff","submit",body).id,sent.id);
  assert.equal(action("admin","list").entries.length,1);
  assert.deepEqual(action("admin","open",{id:sent.id}),{ ...sent,seen:true });
  assert.equal(read("admin").supplies.unread.length,0);
});

test("Workshop orders count whole pieces independently of stock units and reject old weight submissions", t => {
  const { action, draft, id } = setup(t);
  const coldBrew = id("Колд брю");
  const body = { ...draft(), order: { [coldBrew]: 10 }, stock: { [coldBrew]: 1710 } };
  const { orderUnit, ...old } = body;
  assert.throws(() => action("staff", "submit", { ...old, order: { [coldBrew]: 3000 } }), /Обновите страницу/);
  assert.throws(() => action("staff", "submit", { ...body, order: { [coldBrew]: 0.5 } }), /количество/);
  const sent = action("staff", "submit", body);
  const { contents } = action("admin", "open", { id: sent.id });
  assert.equal(contents.order[0].amount, 10);
  assert.equal(contents.order[0].unit, "шт");
  assert.equal(contents.stock[0].amount, 1710);
  assert.equal(contents.stock[0].unit, "г");
  assert.equal(action("admin", "list").entries.length, 1);
});

test("Catalog changes are admin-only, immutable for receipts and shared by orders and stock",t=>{
  const {action, id, version, draft, db, temp, sign} = setup(t);
  const item = { name:"Пробный сироп", group:"bases", unit:"л" };
  const change = {id:"", item};
  const snapshot = action("staff","submit",draft());
  const file = db.backup();
  assert.throws(()=>action("staff","edit",{version,change}), e=>e.status===403);
  const add=action("admin","edit",{version,change});
  assert.throws(()=>action("admin","edit",{version,change}),e=>e.status===409);
  assert.throws(()=>action("admin","edit",{version:add.version,change}),/уже есть/);
  assert.throws(()=>action("staff","submit",draft()),e=>e.status===409);
  const key=add.items.at(-1).id;
  assert.throws(()=>action("staff","submit",{...draft(),version:add.version,order:{[key]:1.25}}),/количество/);
  const saved=action("staff","submit",{...draft(),version:add.version,order:{[key]:2},stock:{[key]:1.25}});
  assert.equal(saved.contents.order[0].unit,"шт");
  assert.equal(saved.contents.stock[0].unit,"л");
  assert.equal(saved.contents.stock[0].amount,1.25);
  assert.equal(saved.contents.stock[0].name,item.name);
  const edit = action("admin","edit",{version:add.version,change:{id:key,item:{...item,unit:"г"}}});
  assert.notEqual(edit.items.at(-1).id,key);
  const remove=action("admin","edit",{version:edit.version,change:{id:id("Круассан")}});
  assert.ok(!remove.items.some(p=>p.name==="Круассан"));
  assert.equal(action("admin","open",{id:saved.id}).contents.order[0].unit,"шт");
  assert.equal(action("admin","open",{id:saved.id}).contents.stock[0].unit,"л");
  assert.ok(action("admin","open",{id:snapshot.id}).contents.stock.some(p=>p.name==="Круассан"));
  db.restore(join(temp,"backup",file));
  const admin=sign("401");
  assert.equal(db.perform(admin,"supplies",{action:"catalog"}).items.length,31);
  assert.equal(db.perform(admin,"supplies",{action:"list"}).entries.length,1);
  assert.deepEqual(db.perform(admin,"supplies",{action:"open",id:snapshot.id}).contents,snapshot.contents);
});

test("Reject invalid amounts, mixed lists, unknown items and empty forms. Keep zero counts and free text",t=>{
  const {action,id,draft} = setup(t);
  const submit=partial=>action("staff","submit",{...draft(),...partial});
  const empty={stock:{},order:{},kamila:{},needs:[]};
  const key=id("Круассан");
  for (const fail of [empty,{shop:-1},{shop:4},{shop:"0"},{needs:[null]}, {needs:[" "]},
    {stock:{invalid:2}},{stock:{[id("Милка")]:1}},{kamila:{[key]:2}},{order:[1,2]},
    ...[-1,0.5,NaN,null,"2",1000000].map(amount=>({order:{[key]:amount}}))]) {
    assert.throws(()=>submit(fail));
  }
  assert.equal(action("admin","list").entries.length,0);
  assert.equal(submit({...empty,needs:["Лайм"]}).needsCount,1);
  assert.equal(submit({...empty,stock:{[key]:0}}).counts.stock,1);
  assert.equal(submit({...empty,kamila:{[id("Милка")]:0}}).counts.kamila,1);
});

test("Filter by shop, Moscow date and sender with stable pages", t=>{
  const {action,draft} = setup(t);
  const first=action("staff","submit",draft());
  for(let n=0;n<31;n++) action("other","submit",{...draft(),shop:3});
  const all=action("admin","list");
  assert.equal(all.more,true);
  assert.equal(all.entries.length,30);
  assert.equal(action("admin","list",{before:all.entries.at(-1).id}).entries.length,2);
  assert.equal(action("admin","list",{shop:0,day:first.date.slice(0,10)}).entries.length,1);
  assert.equal(action("admin","list",{shop:1}).entries.length,0);
  assert.equal(action("staff","list",{shop:3}).entries.length,0);
  assert.throws(()=>action("admin","list",{day:"2026-02-31"}));
});
