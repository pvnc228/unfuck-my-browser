import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import init from "../dist/generated/umb_wasm.js";
import { start, sweep } from "../dist/tabs.js";

await init({ module_or_path: readFileSync("dist/generated/umb_wasm_bg.wasm") });

function browser() {
  const clean = { id: 1, url: "https://example.test/", lastAccessed: Date.now() - 90000,
    active: false, pinned: false, audible: false, discarded: false, incognito: false,
    autoDiscardable: true, status: "complete", frozen: false };
  const calls = [];
  const prefs = { automatic: true, seconds: 60, warnings: true };
  const exceptions = {};
  const tabs = {
    query: async () => [{ ...clean }],
    sendMessage: async () => 60000,
    get: async () => ({ ...clean }),
    discard: async id => { calls.push(id); clean.discarded = true; return clean; }
  };
  globalThis.chrome = { tabs, storage: {
    session: { get: async keys => Object.fromEntries(keys.filter(k => exceptions[k]).map(k => [k, true])) },
    local: { get: async () => ({ ...prefs }) }
  }};
  return { tabs, clean, prefs, exceptions, calls };
}

test("a delayed alarm skips stale, protected or unknown candidates", async () => {
  for (const change of [{ active: true }, { pinned: true }, { audible: true }, { audible: undefined },
    { discarded: true }, { autoDiscardable: false }, { status: "loading" }, { frozen: true }, { frozen: undefined },
    { incognito: true }, { lastAccessed: Date.now() }, { url: "chrome://settings/" },
    { pendingUrl: "https://other.test/" }, { url: "https://other.test/" }]) {
    const { tabs, clean, calls } = browser();
    tabs.sendMessage = async () => { Object.assign(clean, change); return 85000; };
    await sweep();
    assert.deepEqual(calls, [], JSON.stringify(change));
  }
});

test("no discard after a missing probe, new exception or switch change", async () => {
  for (const reply of [null, undefined, true, "60000", NaN, 59999, Infinity, -1,
    () => { throw new Error("no receiver"); },
    b => { b.exceptions["tab:1"] = true; return 60000; },
    b => { b.exceptions["host:example.test"] = true; return 60000; },
    b => { b.prefs.automatic = false; return 60000; },
    b => { b.prefs.seconds = 61; return 60000; }]) {
    const b = browser();
    b.tabs.sendMessage = async () => typeof reply === "function" ? reply(b) : reply;
    await sweep();
    assert.deepEqual(b.calls, []);
  }
});

test("overlapping wakeups share a sweep and a refusal cannot stall the queue", async () => {
  const { tabs, clean, calls } = browser();
  tabs.query = async () => Array.from({ length: 100 }, (_, i) => ({ ...clean, id: i + 1 }));
  tabs.get = async id => ({ ...clean, id, discarded: calls.includes(id) });
  tabs.discard = async id => {
    calls.push(id);
    if (id === 1) throw new Error("refused");
    return { id };
  };
  await Promise.all([sweep(), sweep()]);
  assert.deepEqual(calls, Array.from({ length: 100 }, (_, i) => i + 1));
});

test("an exception event during the final tab read cancels a stale approval", async () => {
  const { tabs, clean, calls } = browser();
  const event = { addListener() {} };
  let changed;
  Object.assign(tabs, { onUpdated: event, onCreated: event, onRemoved: event, onReplaced: event });
  chrome.storage.local.onChanged = event;
  chrome.storage.session.onChanged = { addListener(fn) { changed = fn; } };
  chrome.runtime = { onStartup: event, onInstalled: event };
  chrome.action = { setBadgeText: async () => {} };
  chrome.alarms = { onAlarm: event, get: async () => ({ periodInMinutes: 0.5 }) };
  start();
  tabs.get = async () => {
    await Promise.resolve();
    changed();
    return clean;
  };
  await sweep();
  assert.deepEqual(calls, []);
});

test("locking the vault during a probe stops the discard", async () => {
  const { tabs, calls } = browser();
  let unlocked = true;
  tabs.sendMessage = async () => { unlocked = false; return 85000; };
  await sweep(async () => unlocked);
  assert.deepEqual(calls, []);
});
