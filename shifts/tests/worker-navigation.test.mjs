import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { workerSource } from "../server/navigation.mjs";

const origin = "https://smalltalk.test";
const apps = [
  { file: "push-worker.mjs", path: "/", name: "Small Talk" },
  { file: "buy-worker.mjs", path: "/buy/", name: "Small Talk Buy" },
];

function worker(app, fetch) {
  const handlers = {};
  const self = {
    location: { origin },
    addEventListener(type, handler) { handlers[type] = handler; },
  };
  runInNewContext(workerSource(app.file).toString(), {
    self, fetch, URL, Response, AbortController, setTimeout, clearTimeout,
  });
  assert.equal(typeof handlers.install, "function");
  assert.equal(typeof handlers.activate, "function");
  if (app.path === "/") {
    assert.equal(typeof handlers.push, "function");
    assert.equal(typeof handlers.notificationclick, "function");
  }
  return (overrides = {}) => {
    let response;
    handlers.fetch({
      request: { url: origin + app.path + "?from=icon", method: "GET", mode: "navigate", ...overrides },
      respondWith(value) { response = value; },
    });
    return response;
  };
}

for (const app of apps) {
  test(app.name + " only handles GET navigations to its own page", async () => {
    let attempts = 0;
    const redirect = Response.redirect(origin + "/buy/", 308);
    const open = worker(app, async () => { attempts++; return redirect; });
    assert.equal(open({ method: "POST" }), undefined);
    assert.equal(open({ method: "HEAD" }), undefined);
    assert.equal(open({ mode: "cors" }), undefined);
    assert.equal(open({ url: "https://other.invalid" + app.path }), undefined);
    assert.equal(open({ url: origin + "/api/resume" }), undefined);
    assert.equal(open({ url: origin + (app.path === "/" ? "/buy/" : "/") }), undefined);
    assert.equal(open({ url: origin + "/Buy" }), undefined);
    assert.equal(await open(), redirect);
    assert.equal(attempts, 1);
  });

  test(app.name + " retries temporary failures once and lets slow bodies finish", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    for (const status of [502, 503, 504, null]) {
      const attempts = [];
      const ok = new Response("menu");
      const open = worker(app, async (request, options) => {
        attempts.push({ request, options });
        if (attempts.length > 1) return ok;
        if (!status) throw new TypeError("disconnected");
        return new Response("temporarily unavailable", { status });
      });
      const result = open();
      await setImmediate();
      assert.equal(attempts.length, 1);
      t.mock.timers.tick(1000);
      assert.equal(await result, ok);
      assert.equal(attempts.length, 2);
      assert.equal(attempts[0].request, attempts[1].request);
      assert.equal(attempts[0].options.cache, "no-store");
      assert.equal(attempts[1].options.cache, "no-store");
      t.mock.timers.tick(30000);
      assert.equal(attempts[1].options.signal.aborted, false);
      assert.equal(await ok.text(), "menu");
    }
  });

  test(app.name + " bounds stalled requests and returns a standalone retry page", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let attempts = 0;
    const open = worker(app, (_, { signal }) => new Promise((resolve, reject) => {
      attempts++;
      signal.addEventListener("abort", () => reject(signal.reason));
    }));
    const result = open();
    for (let second = 0; second < 16; second++) {
      t.mock.timers.tick(1000);
      await setImmediate();
    }
    const offline = await result;
    assert.equal(attempts, 2);
    assert.equal(offline.status, 503);
    assert.equal(offline.headers.get("cache-control"), "no-store");
    assert.match(offline.headers.get("content-type"), /text\/html/);
    const page = await offline.text();
    assert.ok(page.includes(`<title>${app.name}</title>`));
    assert.ok(page.includes(`<a data-retry href="${app.path}">Повторить</a>`));
    assert.doesNotMatch(page, /src=|https?:|from=icon/);
    const js = page.match(/<script>(.*?)<\/script>/)[1];
    const hash = createHash("sha256").update(js).digest("base64");
    assert.ok(offline.headers.get("content-security-policy").includes(`script-src 'sha256-${hash}'`));
  });
}
