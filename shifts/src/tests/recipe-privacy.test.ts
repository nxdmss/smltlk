import { test } from "node:test";
import assert from "node:assert/strict";
import { screenshotShortcut } from "../recipes/privacy";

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
