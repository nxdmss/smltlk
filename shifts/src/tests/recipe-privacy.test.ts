import { test } from "node:test";
import assert from "node:assert/strict";
import { recipeMark, screenshotShortcut } from "../recipes/privacy";

test("Recipe marks keep the visible staff label, duplicate number and server time", () => {
  const now = "2026-12-31T23:59";
  const mark = decodeURIComponent(recipeMark("Саша · Бариста · 2", now));
  assert.match(mark, /Саша · Бариста · 2/);
  assert.match(mark, /31\.12\.2026\s+23:59/);
  assert.notEqual(mark, decodeURIComponent(recipeMark("Саша · Бариста · 1", now)));
  assert.doesNotMatch(decodeURIComponent(recipeMark('Имя</text><svg>', now)), /<svg>/);
});

test("Only capture shortcuts trigger the recipe cover, even with a Russian keyboard layout", () => {
  const plain = { key: "", code: "", shiftKey: false, ctrlKey: false, metaKey: false };
  assert.ok(screenshotShortcut({ ...plain, key: "PrintScreen" }));
  assert.ok(screenshotShortcut({ ...plain, code: "PrintScreen" }));
  const meta = { ...plain, metaKey: true, shiftKey: true };
  for (const code of ["Digit3", "Digit4", "Digit5", "KeyS"])
    assert.ok(screenshotShortcut({ ...meta, code }));
  const s = { ...plain, key: "Ы", code: "KeyS", shiftKey: true };
  assert.ok(screenshotShortcut({ ...s, ctrlKey: true }));
  assert.equal(screenshotShortcut(s), false);
  assert.equal(screenshotShortcut({ ...plain, code: "Digit4" }), false);
  assert.equal(screenshotShortcut({ ...meta, code: "KeyC" }), false);
});
