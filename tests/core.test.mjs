import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const wasm = readFileSync("dist/generated/umb_wasm_bg.wasm");

test("generated glue rejects corrupt bytes, retries and matches Rust", async () => {
  const { default: init, count } = await import("../dist/generated/umb_wasm.js?direct");
  await assert.rejects(init({ module_or_path: new Uint8Array(4) }), WebAssembly.CompileError);
  await init({ module_or_path: wasm });
  for (const [text, expected] of [["", 0], ["UMB", 3], ["Rust", 4], ["Привет 👋", 8], ["e\u0301", 2]]) {
    assert.equal(count(text), expected);
  }
});

test("worker validates before fetch, retries once and shares the cold load", async t => {
  let listener;
  const getURL = path => "chrome-extension://test/" + path;
  globalThis.chrome = { runtime: { id: "test", getURL, onMessage: { addListener(fn) { listener = fn; } } } };
  const fetch = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.href, new URL("../dist/generated/umb_wasm_bg.wasm", import.meta.url).href);
    if (fetch.mock.callCount() === 0) throw new Error("offline");
    return new Response(wasm, { headers: { "Content-Type": "application/wasm" } });
  });
  await import("../dist/diagnostic.js");
  const sender = { id: "test", url: getURL("popup.html") };
  const a = { type: "count", id: crypto.randomUUID(), text: "UMB" };
  const b = { ...a, id: crypto.randomUUID(), text: "Привет 👋" };
  const send = (msg, from = sender) => new Promise(resolve => listener(msg, from, resolve));
  for (const bad of [null, {}, { ...a, text: 1 }, { ...a, id: "" }, { ...a, type: "other" },
    { ...a, url: "bad" }, { ...a, text: "a".repeat(129) }, { ...a, text: "\ud800" }]) {
    assert.deepEqual(await send(bad), { error: "invalid" });
  }
  assert.deepEqual(await send(a, { ...sender, id: "other" }), { error: "invalid" });
  assert.deepEqual(await send(a, { ...sender, url: getURL("other.html") }), { error: "invalid" });
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await send(a), { id: a.id, error: "core" });
  assert.deepEqual(await Promise.all([send(a), send(b, { ...sender, url: getURL("options.html") })]),
    [{ id: a.id, count: 3 }, { id: b.id, count: 8 }]);
  assert.equal(fetch.mock.callCount(), 2);
});

test("client rejects disconnection, wrong id and timeout, ignores late response", async t => {
  const { check } = await import("../dist/client.js");
  globalThis.window = globalThis;
  const runtime = (globalThis.chrome = { runtime: {} }).runtime;
  runtime.sendMessage = async () => { throw new Error("disconnect"); };
  await assert.rejects(check("UMB"), /disconnect/);
  runtime.sendMessage = async () => ({ id: "old", count: 1 });
  await assert.rejects(check("UMB"), /invalid response/);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let late;
  runtime.sendMessage = ({ id }) => new Promise(resolve => { late = () => resolve({ id, count: 1 }); });
  const first = check("x");
  t.mock.timers.tick(5000);
  await assert.rejects(first, /timeout/);
  runtime.sendMessage = async ({ id }) => ({ id, count: 3 });
  const second = check("UMB");
  late();
  assert.equal(await second, 3);
});

test("session recovery preserves duplicate cardinality across the WASM boundary", async () => {
  const { default: init, reconcile } = await import("../dist/generated/umb_wasm.js");
  await init({ module_or_path: wasm });
  assert.deepEqual([...reconcile(["+a\n-b", "-a", "-a", "-c"], ["-a", "-b\n-a"])], [2, 0, 2, 1]);
  assert.deepEqual([...reconcile(["-a", "-a"], ["-a"])], [0, 1]);
});
