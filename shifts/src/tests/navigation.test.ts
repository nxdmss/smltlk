import test from "node:test";
import assert from "node:assert/strict";
import { bookArea, mainTab, navigationRole, primaryTabs, sectionFor, suggestedPoint } from "../app/navigation";
import type { Person, Shift } from "../lib/schedule";

const person: Person = { id: "p0", name: "Алиса", job: "Бариста", code: "", email: "", skill: "barista" };
const shift: Shift = {
  id: "a", day: "2027-01-08", shop: 2, who: "p0", note: "", start: "15:00", end: "00:00",
};

test("Every role has three distinct shortcuts, backed by available destinations", () => {
  for (const role of Object.keys(primaryTabs) as (keyof typeof primaryTabs)[]) {
    const keys = primaryTabs[role].map(([key]) => key);
    assert.equal(keys.length, 3);
    assert.equal(new Set(keys).size, 3);
    for (const key of keys) {
      const hash = key === "book" ? "techcards" : key;
      assert.equal(mainTab(role, sectionFor(role, hash), bookArea(hash)), key);
    }
  }
  assert.equal(navigationRole(false, false, { ...person, badge: "senior" }), "barista");
  assert.equal(navigationRole(false, false, { ...person, skill: "cashier" }), "cashier");
  assert.equal(navigationRole(true, false), "admin");
  assert.equal(navigationRole(false, true), "buyer");
});

test("Management label does not unlock payroll, staff settings or purchasing", () => {
  const role = navigationRole(false, false, { ...person, badge: "management" });
  assert.equal(role, "management");
  assert.equal(sectionFor(role, "team"), "team");
  assert.equal(sectionFor(role, "history"), "history");
  for (const staff of [role, "barista", "cashier"] as const) {
    assert.equal(sectionFor(staff, "payroll"), "schedule");
    assert.equal(sectionFor(staff, "settings"), "schedule");
  }
  assert.equal(sectionFor("cashier", "team"), "schedule");
  assert.equal(sectionFor("admin", "payroll"), "payroll");
  assert.equal(mainTab("admin", "payroll"), "team");
  assert.equal(mainTab("barista", "history"), "requests");
  assert.equal(mainTab(role, "history"), "history");
  assert.equal(sectionFor("buyer", "settings"), "settings");
  assert.equal(sectionFor("buyer", "techcards"), "requests");
});

test("Only known handbook sections can be restored", () => {
  for (const hash of ["food", "knowledge", "techcards", "training", "regulations"]) {
    assert.equal(bookArea(hash), hash);
    assert.equal(sectionFor("admin", hash), "book");
  }
  assert.equal(bookArea("payroll"), undefined);
  assert.equal(bookArea(null), undefined);
  assert.equal(mainTab("cashier", "book", "training"), "training");
  assert.equal(mainTab("cashier", "book", "regulations"), "training");
  assert.equal(sectionFor("buyer", "regulations"), "requests");
  assert.equal(mainTab("cashier", "book", "food"), "book");
});

test("Point suggestion uses current shift through midnight, next shift, then most recent", () => {
  const future = { ...shift, id: "b", day: "2027-01-12", shop: 0 };
  const skipped = { ...shift, id: "c", day: "2027-01-09", shop: 1, absent: true as const };
  const shifts = [future, skipped, shift];
  assert.equal(suggestedPoint(shifts, "2027-01-08T23:59"), 2);
  assert.equal(suggestedPoint(shifts, "2027-01-09T00:00"), 0);
  assert.equal(suggestedPoint(shifts, "2027-02-01T00:00"), 0);
  assert.equal(suggestedPoint([skipped], "2027-01-09T20:00"), undefined);
  assert.equal(suggestedPoint([], "2027-01-09T20:00"), undefined);
});
