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

function worker(app, fetch, assets, environment) {
  const handlers = {};
  const self = {
    location: { origin },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    registration: {},
    ...environment,
    addEventListener(type, handler) { handlers[type] = handler; },
  };
  runInNewContext(workerSource(app.file, assets).toString(), {
    self, fetch, URL, Response, Request, TextDecoder, AbortController, setTimeout, clearTimeout,
  });
  assert.equal(typeof handlers.install, "function");
  assert.equal(typeof handlers.activate, "function");
  if (app.path === "/") {
    assert.equal(typeof handlers.push, "function");
    assert.equal(typeof handlers.notificationclick, "function");
  }
  const open = (overrides = {}) => {
    let response;
    handlers.fetch({
      request: { url: origin + app.path + "?from=icon", method: "GET", mode: "navigate", ...overrides },
      respondWith(value) { response = value; },
      waitUntil() {},
    });
    return response;
  };
  open.dispatch = type => new Promise(resolve => handlers[type]({ waitUntil: resolve }));
  return open;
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
    const js = page.match(/<script>([\s\S]*?)<\/script>/)[1];
    const hash = createHash("sha256").update(js).digest("base64");
    assert.ok(offline.headers.get("content-security-policy").includes(`script-src 'sha256-${hash}'`));
  });
}

for (const app of apps) {
  test(app.name + " never commits a stalled or truncated HTML head after a 200", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const headers = { "content-type": "text/html;charset=utf-8" };
    let stream;
    let attempts = 0;
    const open = worker(app, async () => {
      if (++attempts === 1) return new Response(new ReadableStream({
        start(controller) {
          stream = controller;
          controller.enqueue(new TextEncoder().encode("<html><head><style>"));
        },
      }), { headers });
      return new Response("<html><body>", { headers });
    });
    const result = open();
    for (let second = 0; second < 6; second++) {
      await setImmediate();
      t.mock.timers.tick(1000);
    }
    const offline = await result;
    stream.close();
    assert.equal(attempts, 2);
    assert.equal(offline.status, 503);
    assert.match(await offline.text(), /Повторить/);
  });
}

const assets = { home: "<html>Small Talk</html>", entry: "/app.js?v=test", script: "start()" };

test("Schedule launch stores one verified, credential-free pair and never intercepts other data", async () => {
  const values = new Map();
  const deleted = [];
  let version;
  const caches = {
    async open(name) {
      version = name;
      return {
        async addAll(requests) {
          assert.equal(requests.length, 2);
          for (const [i, request] of requests.entries()) {
            const url = i ? assets.entry : "/";
            const bytes = i ? assets.script : assets.home;
            assert.equal(request.url, origin + url);
            assert.equal(request.credentials, "omit");
            assert.equal(request.redirect, "error");
            assert.equal(request.integrity, "sha256-" + createHash("sha256").update(bytes).digest("base64"));
            values.set(url, new Response(bytes));
          }
        },
      };
    },
    async match(url, options) {
      assert.equal(options.cacheName, version);
      return values.get(url);
    },
    async keys() { return [version, "st-shifts-shell-old", "other-app"]; },
    async delete(name) { deleted.push(name); },
  };
  const open = worker(apps[0], () => assert.fail("network hit on cached launch"), assets, { caches });
  await open.dispatch("install");
  await open.dispatch("activate");
  assert.deepEqual(deleted, ["st-shifts-shell-old"]);
  assert.equal(await (await open({ url: origin + "/?shiftDay=2027-01-02" })).text(), assets.home);
  const script = { mode: "cors", destination: "script", url: origin + assets.entry };
  assert.equal(await (await open(script)).text(), assets.script);
  assert.equal(open({ ...script, url: origin + "/app.js?v=other" }), undefined);
  assert.equal(open({ ...script, url: origin + "/buy/boot.js" }), undefined);
  assert.equal(open({ url: origin + "/buy/" }), undefined);
  assert.equal(open({ url: origin + "/api/view", method: "POST" }), undefined);
});

test("Failed update preserves prior release, missing storage still supports startup", async () => {
  const caches = {
    async open() { throw Error("offline"); },
    async keys() { return ["st-shifts-shell-old"]; },
  };
  const changing = worker(apps[0], null, assets, { caches, registration: { active: {} } });
  await assert.rejects(changing.dispatch("install"), /offline/);
  const fallback = worker(apps[0], async () => new Response("<div data-retry></div><script></script>", {
    headers: { "content-type": "text/html" },
  }), assets);
  await fallback.dispatch("install");
  await fallback.dispatch("activate");
  assert.equal((await fallback()).status, 200);
});
