import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomInt } from "node:crypto";
import { store, LOCAL, PUBLIC } from "./store.mjs";
import { application } from "./app.mjs";
import { loadSchedule } from "./import.mjs";

// Installer smoke test, isolated from the installed volume and all user data.
test("Small Talk PIN login", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "check-pin-"));
  const db = store(temp, join(temp, "backups"));
  t.after(() => {
    db.close();
    rmSync(temp, { recursive: true, force: true });
  });
  const a = randomInt(1000);
  const admin = String(a).padStart(3, "0");
  const own = String((a + 1) % 1000).padStart(3, "0");
  db.init(loadSchedule(), admin, own);
  assert.equal(db.login({ pin: admin }, PUBLIC).view.admin, true);
  assert.equal(db.login({ pin: own }, LOCAL).view.profile, "p0");
  assert.equal(db.login({ pin: own }, PUBLIC).view.admin, false);
  assert.throws(() => db.reset("p0", admin), /занят/);
  assert.ok(application(db));
});
