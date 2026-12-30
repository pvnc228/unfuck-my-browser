import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import init from "../dist/generated/umb_wasm.js";
import { discard, discardSnapshot, inspect, inspectSnapshot, start, sweep } from "../dist/tabs.js";
import { startRecommendations } from "../dist/recommendations.js";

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

function fixture(initial = [{}], prefs = {}) {
  const base = { url: "https://example.test/", lastAccessed: Date.now() - 90000, active: false,
    pinned: false, audible: false, discarded: false, incognito: false, autoDiscardable: true,
    status: "complete", frozen: false };
  const list = initial.map((tab, index) => ({ ...base, id: index + 1, ...tab }));
  const values = { automatic: true, seconds: 60, warnings: true, ...prefs };
  const exceptions = {};
  const calls = [];
  const writes = [];
  const alarms = [];
  const find = id => list.find(item => item.id === id);
  const api = {
    query: async () => list.map(item => ({ ...item })),
    sendMessage: async () => 85000,
    get: async id => {
      const item = find(id);
      if (!item) throw Error("No tab");
      return { ...item };
    },
    discard: async id => {
      const item = find(id);
      if (!item) throw Error("No tab");
      calls.push(id);
      item.discarded = true;
      return { ...item };
    }
  };
  globalThis.chrome = {
    tabs: api,
    storage: {
      session: { get: async keys => Object.fromEntries(keys.filter(key => exceptions[key]).map(key => [key, true])) },
      local: {
        get: async () => ({ ...values }),
        set: async patch => { writes.push(patch); Object.assign(values, patch); }
      }
    },
    alarms: {
      create: async (...args) => { alarms.push(args); },
      clear: async () => {},
      get: async () => undefined
    }
  };
  return { list, api, values, exceptions, calls, writes, alarms };
}

test("manual inspect counts only clean eligible tabs and discards nothing", async () => {
  const f = fixture([
    {}, { active: true }, { pinned: true }, { audible: true }, { audible: undefined },
    { discarded: true }, { autoDiscardable: false }, { status: "loading" }, { frozen: true },
    { frozen: undefined }, { incognito: true }, { url: "chrome://settings/" },
    { pendingUrl: "https://other.test/" }, { lastAccessed: Date.now() },
    { lastAccessed: undefined }, { url: "https://example.test/dirty" },
    {}, { url: "https://other.test/clean" }, {}
  ]);
  f.exceptions["tab:17"] = true;
  f.exceptions["host:other.test"] = true;
  f.api.sendMessage = async id => id === 16 ? null : 85000;
  const state = await inspect();
  assert.deepEqual(state, { count: 2, automatic: true, seconds: 60 });
  assert.deepEqual(Object.keys(state).sort(), ["automatic", "count", "seconds"]);
  assert.deepEqual(f.calls, []);
  assert.equal(f.list[0].discarded, false);
  assert.equal(f.list[18].discarded, false);
});

test("manual inspect omits unknown, malformed and slow probe replies", async () => {
  for (const reply of [null, undefined, true, "85000", NaN, 59999, Infinity, -1,
    () => { throw new Error("no receiver"); }]) {
    const f = fixture();
    f.api.sendMessage = async () => typeof reply === "function" ? reply() : reply;
    assert.equal((await inspect()).count, 0, String(reply));
    assert.deepEqual(f.calls, []);
  }
  const f = fixture(Array.from({ length: 20 }, () => ({})));
  f.api.sendMessage = () => new Promise(() => {});
  const started = Date.now();
  const inspected = await inspectSnapshot();
  const elapsed = Date.now() - started;
  assert.equal(inspected.state.count, 0);
  assert.equal(inspected.snapshot.size, 0);
  assert.ok(elapsed >= 900 && elapsed < 3000, String(elapsed));
  const result = await discardSnapshot(async () => true, inspected.snapshot);
  assert.deepEqual(result.state, { discarded: 0, skipped: 0, count: 0, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, []);
});

test("manual discard works with automatic off without changing preferences or alarms", async () => {
  const f = fixture([{}], { automatic: false });
  assert.deepEqual(await inspect(), { count: 1, automatic: false, seconds: 60 });
  const inspected = await inspectSnapshot();
  const result = await discard(undefined, inspected.snapshot);
  assert.deepEqual(result, { discarded: 1, skipped: 0, count: 0, automatic: false, seconds: 60 });
  assert.deepEqual(Object.keys(result).sort(), ["automatic", "count", "discarded", "seconds", "skipped"]);
  assert.deepEqual(f.calls, [1]);
  assert.deepEqual(f.values, { automatic: false, seconds: 60, warnings: true });
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.alarms, []);
  assert.equal(f.list[0].discarded, true);
});

test("manual discard only acts on the inspected snapshot and rebuilds remaining state", async () => {
  const f = fixture([{}]);
  const inspected = await inspectSnapshot();
  assert.equal(inspected.state.count, 1);
  f.list.push({ ...f.list[0], id: 2, discarded: false });
  const result = await discardSnapshot(async () => true, inspected.snapshot);
  assert.deepEqual(result.state, { discarded: 1, skipped: 0, count: 1, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, [1]);
  assert.equal(f.list[0].discarded, true);
  assert.equal(f.list[1].discarded, false);
  assert.equal(result.snapshot.size, 1);
  assert.equal(result.snapshot.has(2), true);
});

test("discarding without an inspected snapshot refuses and re-inspection reports live state", async () => {
  const f = fixture([{}]);
  const result = await discard();
  assert.deepEqual(result, { discarded: 0, skipped: 0, count: 0, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, []);
  assert.equal(f.list[0].discarded, false);
  const inspected = await inspectSnapshot();
  assert.equal(inspected.state.count, 1);
  assert.equal(inspected.snapshot.size, 1);
});

test("remaining count drops a tab that disappears during a failed discard", async () => {
  const f = fixture([{}]);
  const inspected = await inspectSnapshot();
  f.api.discard = async id => {
    f.calls.push(id);
    f.list.splice(0, 1);
    throw Error("closed");
  };
  const result = await discardSnapshot(async () => true, inspected.snapshot);
  assert.deepEqual(result.state, { discarded: 0, skipped: 1, count: 0, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, [1]);
  assert.equal(result.snapshot.size, 0);
});

test("stale or failed candidates leave zero discards and report skipped", async () => {
  const cases = [
    async f => { f.api.sendMessage = async () => null; },
    async f => { f.exceptions["tab:1"] = true; },
    async f => { f.exceptions["host:example.test"] = true; },
    async f => { f.values.seconds = 200; },
    async f => { f.api.sendMessage = async () => { f.values.seconds = 61; return 60000; }; },
    async f => { f.api.sendMessage = async () => { f.list[0].active = true; return 85000; }; },
    async f => { f.api.sendMessage = async () => { f.list.splice(0, 1); return 85000; }; },
    async f => { f.api.sendMessage = async () => { f.list[0].url = "chrome://settings/"; return 85000; }; },
    async f => { f.api.sendMessage = async () => { f.list[0].lastAccessed = Date.now(); return 85000; }; },
    async f => { f.list[0].discarded = true; },
    async f => { f.list.splice(0, 1); }
  ];
  for (const change of cases) {
    const f = fixture();
    const inspected = await inspectSnapshot();
    assert.equal(inspected.state.count, 1);
    await change(f);
    const result = await discardSnapshot(async () => true, inspected.snapshot);
    assert.equal(result.state.discarded, 0, change.toString());
    assert.equal(result.state.skipped, 1, change.toString());
    assert.equal(result.state.count, 0, change.toString());
    assert.deepEqual(f.calls, [], change.toString());
  }
  let unlocked = true;
  const f = fixture();
  const inspected = await inspectSnapshot();
  f.api.sendMessage = async () => { unlocked = false; return 85000; };
  const result = await discardSnapshot(async () => unlocked, inspected.snapshot);
  assert.equal(result.state.discarded, 0);
  assert.equal(result.state.skipped, 1);
  assert.deepEqual(f.calls, []);
  const locked = await discardSnapshot(async () => false, inspected.snapshot);
  assert.equal(locked.state.discarded, 0);
  assert.equal(locked.state.skipped, 1);
  assert.deepEqual(f.calls, []);
});

test("refused or unconfirmed discards are skipped, not reported confirmed", async () => {
  const f = fixture([{}, {}]);
  const inspected = await inspectSnapshot();
  f.api.discard = async id => {
    f.calls.push(id);
    if (id === 1) throw new Error("refused");
    const tab = f.list.find(item => item.id === id);
    tab.discarded = true;
    return { ...tab };
  };
  const state = await discard(undefined, inspected.snapshot);
  assert.equal(state.discarded, 1);
  assert.equal(state.skipped, 1);
  assert.equal(state.count, 1);
  assert.deepEqual(f.calls.sort(), [1, 2]);
  assert.deepEqual(f.list.map(tab => tab.discarded), [false, true]);

  const unconfirmed = fixture();
  const inspectedUnconfirmed = await inspectSnapshot();
  unconfirmed.api.discard = async id => { unconfirmed.calls.push(id); return { id }; };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const result = await discard(undefined, inspectedUnconfirmed.snapshot);
    assert.equal(result.discarded, 0);
    assert.equal(result.skipped, 1);
    assert.equal(result.count, 1);
    assert.equal(unconfirmed.list[0].discarded, false);
  } finally {
    console.warn = warn;
  }
});

test("discard confirmation follows a replaced tab id", async () => {
  const f = fixture();
  const inspected = await inspectSnapshot();
  f.api.discard = async id => {
    f.calls.push(id);
    const replacement = { ...f.list[0], id: id + 1000, discarded: true };
    f.list[0] = replacement;
    return replacement;
  };
  const result = await discard(undefined, inspected.snapshot);
  assert.deepEqual(result, { discarded: 1, skipped: 0, count: 0, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, [1]);
});

test("overlapping alarm and manual requests serialize without duplicate discards", async () => {
  for (const order of ["sweep-first", "manual-first"]) {
    const f = fixture();
    const inspected = await inspectSnapshot();
    const manual = discard(undefined, inspected.snapshot);
    const sweepRun = sweep();
    await Promise.all(order === "sweep-first" ? [sweepRun, manual] : [manual, sweepRun]);
    assert.deepEqual(f.calls, [1], order);
    assert.equal(f.list[0].discarded, true);
  }
  const f = fixture();
  const inspected = await inspectSnapshot();
  const [first, second] = await Promise.all([
    discard(undefined, inspected.snapshot), discard(undefined, inspected.snapshot)
  ]);
  assert.deepEqual(f.calls, [1]);
  assert.equal(first.discarded + second.discarded, 1);
  assert.equal(first.skipped + second.skipped, 1);
});

test("recommendations port validates sender and messages and posts aggregates only", async () => {
  const f = fixture();
  let onConnect;
  globalThis.chrome.runtime = {
    id: "extid",
    getURL: path => "chrome-extension://extid/" + path,
    onConnect: { addListener: fn => { onConnect = fn; } }
  };
  startRecommendations();
  function port(sender) {
    const messages = [];
    let listener;
    let disconnected = false;
    return {
      name: "recommendations", sender,
      onMessage: { addListener: fn => { listener = fn; } },
      onDisconnect: { addListener: () => {} },
      postMessage: message => messages.push(message),
      disconnect: () => { disconnected = true; },
      send: message => listener(message),
      messages,
      get disconnected() { return disconnected; }
    };
  }
  const valid = { id: "extid", url: "chrome-extension://extid/popup.html", origin: "chrome-extension://extid" };
  for (const sender of [
    { ...valid, url: "chrome-extension://extid/options.html" },
    { ...valid, origin: "https://example.test" },
    { ...valid, origin: undefined },
    { ...valid, frameId: 1 },
    { ...valid, frameId: 0 },
    { ...valid, documentId: "document" },
    { ...valid, tab: { incognito: false }, frameId: undefined },
    { ...valid, id: "other" },
    { ...valid, tab: { incognito: true }, frameId: 0 }
  ]) {
    const rejected = port(sender);
    onConnect(rejected);
    assert.equal(rejected.disconnected, true, JSON.stringify(sender));
  }
  const accepted = port(valid);
  onConnect(accepted);
  for (const message of [{ action: "inspect", extra: true }, { action: "discard", ids: [1] },
    { action: "open" }, null, "inspect", []]) {
    accepted.send(message);
    assert.deepEqual(accepted.messages.at(-1), { error: true });
  }
  async function next(count) {
    const deadline = Date.now() + 2000;
    while (accepted.messages.length <= count) {
      if (Date.now() > deadline) throw Error("Port reply timeout");
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return accepted.messages[count];
  }
  let count = accepted.messages.length;
  accepted.send({ action: "discard" });
  assert.deepEqual(await next(count++), { error: true });
  assert.deepEqual(f.calls, []);
  accepted.send({ action: "inspect" });
  assert.deepEqual(await next(count++), { count: 1, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, []);
  accepted.send({ action: "discard" });
  assert.deepEqual(await next(count++), { discarded: 1, skipped: 0, count: 0, automatic: true, seconds: 60 });
  assert.deepEqual(f.calls, [1]);
  assert.doesNotMatch(JSON.stringify(accepted.messages), /example\.test|https?:|title|url/i);
});
