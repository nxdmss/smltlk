import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { store, LOCAL } from "../server/store.mjs";
import { loadSchedule } from "../server/import.mjs";
import { ordersFor } from "../server/domain.mjs";

const status = code => e => e.status === code;
const day = "2026-12-31";

async function setup(t) {
  let now = Date.parse(day + "T20:59:00Z");
  t.mock.method(Date, "now", () => now);
  const dir = mkdtempSync(join(tmpdir(), "purchasing-"));
  const start = () => store(join(dir,"db"), join(dir,"backup"));
  let db = start();
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = loadSchedule();
  base.data.people[0].rates = { "2026-12-01": 19000 };
  base.data.live = [day, "2027-01-05"].map((date, i) => ({
    id: "s"+i, who:"p0", day:date, shop:0, mark:"К", note:"", start:"07:30", end:"15:00",
  }));
  base.data.published = ["2026-12-28"];
  db.init(base, "401", "402");
  const sign = async (pin,password) => ({ origin:LOCAL, ...await db.passwordLogin({pin,password}, LOCAL) });
  const admin = await sign("401",db.protect());
  const staffPwd = randomUUID();
  await db.setPassword(admin, "staff-password", {id:"p0", password:staffPwd});
  const staff = await sign("402",staffPwd);
  assert.deepEqual(db.perform(admin,"buyer-access",{}),{ active:false, code:null });
  const setBuyer = (pin, password = randomUUID()) => db.setPassword(admin,"buyer-password",{ pin, password });
  const pwd = randomUUID();
  await setBuyer("403", pwd);
  const buyer = await sign("403",pwd);
  const read = auth => db.perform(auth,"view",{});
  const call = (auth,action,fields = {}) => db.perform(auth,"supplies",{ action,...fields });
  const {version,items} = call(staff,"catalog");
  const id = name => items.find(i=>i.name === name).id;
  const empty = {version, orderUnit:"шт", order:{}, stock:{}, kamila:{}, needs:[]};
  const submit = (shop, body) => call(staff,"submit",{ ...empty, shop, token:randomUUID(), ...body });
  return { admin, buyer, staff, pwd, setBuyer, sign, db, read, call, submit, id, empty,
    reopen() { db.close(); db = start(); },
    midnight() { now += 60_000; },
  };
}

test("Purchasing has a separate revocable identity, only the published board, and independent notifications", async t => {
  const { admin, buyer, staff, pwd, setBuyer, sign, db, read, call, submit, id, empty } = await setup(t);
  const view = read(buyer);
  assert.equal(view.buyer,true);
  assert.equal(view.admin,false);
  assert.equal(view.board.length,1);
  assert.equal(view.board[0].day,day);
  for (const k of ["people","live","notices"]) assert.deepEqual(view[k],[]);
  assert.deepEqual(view.drafts,{});
  assert.equal(JSON.stringify(view).includes("19000"),false);
  assert.deepEqual(read(admin).people, admin.view.people);
  assert.equal(read(admin).version,admin.view.version);
  assert.deepEqual(db.perform(admin,"buyer-access",{}), {active:true,code:"403"});
  for (const op of ["change","staff-code","issue-password","options","recipes","recipe-release","buyer-access"]) {
    assert.throws(() => db.perform(buyer,op,{id:"p0",change:{type:"seen"},disable:true}), status(403));
  }
  for (const op of ["manager-password","staff-password","buyer-password"])
    await assert.rejects(db.setPassword(buyer,op,{id:"p0",pin:"404",password:randomUUID()}),status(403));
  for (const op of ["directory","supplier","daily","plan","confirm-order","correct","read-day"])
    assert.throws(() => call(staff,op,{day}),status(403));
  assert.throws(() => db.perform(staff,"buyer-access",{}), status(403));
  assert.throws(() => call(buyer,"submit",{...empty,shop:0,token:randomUUID(),needs:["Лайм"]}),status(403));
  assert.equal(call(buyer,"list").entries.length,0);
  await assert.rejects(setBuyer("402"),/занят/);
  await assert.rejects(setBuyer("403","abc"),status(400));
  const first = submit(0,{kamila:{[id("Милка")]:0}});
  const second = submit(1,{needs:["Лайм"]});
  assert.equal(read(buyer).supplies.unread.length,2);
  call(buyer,"read-day",{day,id:first.id});
  assert.deepEqual(read(buyer).supplies.unread.map(r=>r.id),[second.id]);
  call(buyer,"open",{id:second.id});
  assert.equal(read(buyer).supplies.unread.length,0);
  assert.equal(read(admin).supplies.unread.length,2);
  const next = randomUUID();
  await setBuyer("404",next);
  assert.throws(()=>read(buyer),status(401));
  await assert.rejects(sign("403",pwd),status(403));
  const replacement = await sign("404",next);
  assert.deepEqual(db.perform(admin,"buyer-access",{disable:true}),{active:false,code:null});
  assert.throws(()=>read(replacement),status(401));
  await assert.rejects(sign("404",next),status(403));
  assert.equal(call(admin,"list").entries.length,2);
});

test("Moscow day, four points, isolated supplier drafts, corrections, stale edits, and restart",async t=>{
  const { admin, buyer, staff, call, submit, read, id, empty, reopen, midnight } = await setup(t);
  const daily = () => call(buyer,"daily",{day});
  const milk = id("Милка"), mango = id("Манго"), cake = id("Блинный"), cold = id("Колд брю");
  const initial = daily();
  assert.equal(initial.points.length,4);
  assert.ok(initial.points.every(p=>!p.latest));
  const { suppliers } = initial.directory;
  assert.ok(suppliers.every(s=>!s.phone));
  assert.equal(suppliers[0].products.length,4);
  assert.ok(suppliers[0].products.includes(mango));
  assert.deepEqual(suppliers[1].products,[milk,cake]);
  const edit = (dir,entry) => call(buyer,"supplier",{version:dir.version,catalog:dir.catalog,entry});
  const dir = edit(initial.directory,{...suppliers[1],phone:"+1 202 555 0100"});
  assert.throws(()=>edit(initial.directory,suppliers[1]),status(409));
  assert.throws(()=>edit(dir,{...suppliers[0],products:[cold]}),/Проверьте список товаров/);
  submit(0,{kamila:{[mango]:0,[milk]:5}});
  submit(1,{needs:["Стаканы"]});
  submit(2,{kamila:{[cake]:0}});
  submit(3,{kamila:{[milk]:10}});
  const r = submit(3,{kamila:{[milk]:1,[mango]:4}, needs:["Лайм"]});
  submit(3,{stock:{[cold]:1450}});
  submit(3,{order:{[cold]:10}});
  const d = daily();
  assert.equal(d.points[3].order.lines[0].unit,"шт");
  assert.equal(d.points[3].stock.lines[0].unit,"г");
  assert.equal(d.points[3].kamila.lines[0].amount,1);
  assert.deepEqual(d.points[3].needs.values,["Лайм"]);
  assert.equal(d.directory.suppliers[1].phone,"12025550100");
  const plan = (token,targets) => call(buyer,"plan",{day,token,targets});
  assert.throws(()=>plan(d.token,[{},{[milk]:3},{},{}]),/нет остатка/);
  assert.throws(()=>plan(d.token,[{},{},{},{[milk]:1.5}]),/количество/);
  const targets = [{[mango]:10,[milk]:4},{},{[cake]:2},{[milk]:3,[mango]:4}];
  const saved = plan(d.token,targets);
  assert.throws(()=>plan(d.token,targets),status(409));
  assert.deepEqual(call(admin,"daily",{day}).targets,targets);
  const order = data => ordersFor(data.points,data.targets,data.directory.suppliers);
  const [fruit, desserts] = order(saved);
  assert.match(fruit.message,/ST-1\n• Манго в шоколаде × 10 шт\./);
  assert.doesNotMatch(fruit.message,/ST-4|Милка|Блинный|Лайм/);
  assert.match(desserts.message,/ST-3\n• Блинный торт × 2 шт\.\n\nST-4\n• Милка × 2 шт\./);
  assert.doesNotMatch(desserts.message,/Манго|ST-1|Лайм/);
  const correction = {...empty,id:r.id,revision:0,kamila:{[milk]:2,[mango]:4},shop:1,needs:["Лайм"]};
  const fixed = call(buyer,"correct",correction);
  assert.equal(fixed.shop,3);
  assert.equal(fixed.author,r.author);
  assert.equal(fixed.editor,"Камилла");
  assert.equal(fixed.original.kamila[0].amount,1);
  assert.throws(()=>call(admin,"correct",correction),status(409));
  const confirm = (token,undo=false) => call(buyer,"confirm-order",{day,token,id:"cake",undo});
  assert.throws(()=>confirm(saved.token),status(409));
  const revised = daily();
  assert.match(order(revised)[1].message,/Милка × 1 шт\./);
  assert.equal(order(revised)[1].message,confirm(revised.token).sent.cake.message);
  assert.throws(()=>confirm(daily().token),status(409));
  reopen();
  assert.equal(read(buyer).buyer,true);
  assert.deepEqual(daily().targets,targets);
  assert.equal(daily().sent.cake.by,"Камилла");
  assert.deepEqual(confirm(daily().token,true).sent,{});
  assert.equal(call(staff,"open",{id:r.id}).original.kamila[0].amount,1);
  midnight();
  submit(3,{kamila:{[milk]:0}});
  const tomorrow = call(buyer,"daily",{day:"2027-01-01"});
  assert.equal(tomorrow.points[3].kamila.lines[0].amount,0);
  assert.deepEqual(tomorrow.targets,[{},{},{},{}]);
  assert.equal(daily().points[3].kamila.lines[0].amount,2);
});
