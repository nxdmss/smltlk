import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "../app/api";
import type { View } from "../lib/schedule";

const week = "2026-12-28";
const discard = { type: "discard", week } as const;
const initial = { profile: "", admin: true, version: 10, drafts: { [week]: [] } } as unknown as View;
const refused = { error: "Войдите снова." };
const response = (body: unknown, status = 200) => Response.json(body, { status });

test("A transient rejected discard recovers once with the same admin and draft version", async (t) => {
  const saved = { ...initial, version: 11, drafts: {} };
  const calls: string[] = [];
  const results = [response(refused, 401), response(initial), response(saved)];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls.push(url);
    assert.equal(options.credentials, "same-origin");
    if (url === "/api/change")
      assert.deepEqual(JSON.parse(options.body as string), { change: discard, version: 10 });
    return results.shift()!;
  });
  assert.deepEqual(await request(discard, initial), saved);
  assert.deepEqual(calls, ["/api/change", "/api/resume", "/api/change"]);
});
test("Do not replay after sign out, account switch, version change or access denial", async (t) => {
  const replies: Response[] = [];
  t.mock.method(globalThis, "fetch", async () => replies.shift()!);
  for (const [view, status, expected] of [
    [null, 401, 401],
    [{ ...initial, admin: false, profile: "p0" }, 401, 401],
    [{ ...initial, version: 11 }, 401, 409],
    [initial, 403, undefined],
  ] as const) {
    replies.push(response(refused, status), response(view));
    await assert.rejects(
      request(discard, initial),
      (e: Error & { status?: number }) => e.status === expected,
    );
    assert.equal(replies.length, 0);
  }
  replies.push(response(refused, 401), response(initial));
  await assert.rejects(request({ type: "publish", week }, initial), /Сеанс активен/);
  replies.push(response(refused, 401), response(initial));
  assert.deepEqual(await request(), initial);
});
