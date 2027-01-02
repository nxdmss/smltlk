import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { request, resume } from "../app/api";
import { checkedView, sessionRecovery } from "../lib/session-recovery";
import type { View } from "../lib/schedule";

test("A malformed 200 response cannot become a signed-in schedule", () => {
  const view: View = {
    profile: "", admin: true, people: [], live: [], board: [], drafts: {}, published: [],
    notices: [], version: 1, now: "2027-01-01T10:00",
  };
  assert.equal(checkedView(view), view);
  for (const broken of [null, {}, { ...view, people: null }, { ...view, now: "" }])
    assert.throws(() => checkedView(broken as View), /неполный график/);
});

test("A stalled response body times out even if fetch ignores the abort signal", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal: AbortSignal | undefined;
  const json = t.mock.fn(() => new Promise<never>(() => {}));
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    signal = options.signal!;
    return { headers: new Headers({ "content-type": "application/json" }), json };
  });
  const check = assert.rejects(resume(), { status: 408 });
  await flush();
  assert.equal(json.mock.callCount(), 1);
  t.mock.timers.tick(9000);
  await check;
  assert.equal(signal?.aborted, true);
});

test("A write with an unknown outcome is never retried after a network timeout", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string) => {
    calls.push(url);
    return new Promise<never>(() => {});
  });
  const saved = assert.rejects(request({ type: "publish", week: "2027-01-04" }), { status: 408 });
  t.mock.timers.tick(15000);
  await saved;
  t.mock.timers.tick(60000);
  assert.deepEqual(calls, ["/api/change"]);
});

test("Background cancellation settles a pending view without waiting for the network", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => new Promise<never>(() => {}));
  const controller = new AbortController();
  const read = () => request(undefined, undefined, undefined, controller.signal);
  const pending = read();
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(read(), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("Startup backs off after a lost connection and stops on a revoked session", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (calls.length === 1) throw new TypeError("network unavailable");
    if (calls.length === 2) return Response.json({ error: "unavailable" }, { status: 503 });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  });
  const ready = t.mock.fn();
  const offline = t.mock.fn();
  const recovery = sessionRecovery(resume, ready, offline);
  recovery.start();
  await flush();
  assert.equal(ready.mock.callCount(), 0);
  t.mock.timers.tick(3000);
  await flush();
  t.mock.timers.tick(5999);
  assert.equal(offline.mock.callCount(), 2);
  assert.equal(calls.length, 2);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(ready.mock.callCount(), 1);
  assert.deepEqual(ready.mock.calls[0].arguments, [null]);
  await recovery.retry(true);
  t.mock.timers.tick(60000);
  assert.deepEqual(calls, ["/api/resume", "/api/resume", "/api/resume"]);
});

test("A late response after backgrounding, reconnecting or logout cannot restore the old profile", async () => {
  const reads: { signal: AbortSignal; finish: (user: string) => void }[] = [];
  const ready: string[] = [];
  const recovery = sessionRecovery(
    signal => new Promise<string>(finish => reads.push({ signal, finish })),
    user => ready.push(user), () => assert.fail("Cancelling a stale session is not a network error"),
  );
  recovery.start();
  await recovery.retry();
  assert.equal(reads.length, 1);
  recovery.pause();
  assert.equal(reads[0].signal.aborted, true);
  void recovery.retry();
  const reconnected = recovery.retry(true);
  assert.equal(reads[1].signal.aborted, true);
  reads[2].finish("current");
  await reconnected;
  reads[0].finish("hidden");
  reads[1].finish("stale");
  recovery.start();
  recovery.stop();
  reads[3].finish("logged out");
  await flush();
  assert.deepEqual(ready, ["current"]);
});
