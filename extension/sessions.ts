import init, { reconcile } from "./generated/umb_wasm.js";

// P3 is wired only in a disposable profile. Never persist arbitrary browser URLs.
const fixtures = new Set([..."abcdef"].map(letter => "https://umb.invalid/" + letter));
type Snapshot = { id: string; time: number; windows: string[] };
type History = { recent: Snapshot[]; protected?: Snapshot; pending?: number };
type Command = { action: "preview" | "open" | "finish"; id?: string; token?: string };

function valid(snapshot: Snapshot) {
  return typeof snapshot.id === "string" && Number.isSafeInteger(snapshot.time) &&
    Array.isArray(snapshot.windows) && snapshot.windows.length > 0 &&
    snapshot.windows.every(w => typeof w === "string" && w.split("\n").every(
      tab => /^[+-]/.test(tab) && fixtures.has(tab.slice(1))));
}

async function store(write?: History): Promise<History> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("umb-fixtures", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("sessions");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<History>((resolve, reject) => {
      const tx = db.transaction("sessions", write ? "readwrite" : "readonly", { durability: "strict" });
      const records = tx.objectStore("sessions");
      const request = write ? records.put(write, "history") : records.get("history");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(write ?? request.result ?? { recent: [] });
    });
  } finally {
    db.close();
  }
}

async function load() {
  const history = await store();
  if (!history.recent.every(valid) || (history.protected && !valid(history.protected))) {
    throw Error("Invalid snapshot");
  }
  if (!(await chrome.storage.session.get("sessionStarted")).sessionStarted) {
    if (!history.protected && history.recent.length) {
      history.protected = history.recent[0];
      await store(history);
    }
    await chrome.storage.session.set({ sessionStarted: true });
  }
  return history;
}

async function observe() {
  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] });
  const result: string[] = [];
  for (const window of windows) {
    if (window.incognito) continue;
    if (!window.tabs) throw Error("Incomplete window");
    const tabs: string[] = [];
    for (const tab of window.tabs) {
      if (tab.incognito) continue;
      if (tab.pendingUrl || !tab.url || (tab.url === "about:blank" && tab.status === "loading")) {
        throw Error("Navigation in progress");
      }
      if (fixtures.has(tab.url)) tabs.push((tab.pinned ? "+" : "-") + tab.url);
    }
    if (tabs.length) result.push(tabs.join("\n"));
  }
  return result.sort();
}

const key = JSON.stringify;
let revision = 0;
async function capture() {
  const history = await load();
  const before = revision;
  const windows = await observe();
  if (!windows.length || key(windows) === key(history.recent[0]?.windows)) return;
  if (key(await observe()) !== key(windows) || revision !== before) return;
  history.recent.unshift({ id: crypto.randomUUID(), time: Date.now(), windows });
  history.recent.length = Math.min(history.recent.length, 5);
  await store(history);
}

async function command(message: Command) {
  await init();
  const history = await load();
  const choices = history.recent.slice();
  const target = history.protected;
  if (target && !choices.some(s => s.id === target.id)) choices.push(target);
  const selected = choices.find(s => s.id === message.id) ?? target ?? choices[0];
  if (!selected) return { choices };
  const live = await observe();
  const states = [...reconcile(selected.windows, live)];
  const token = key([selected.id, live, target?.id, history.pending]);
  const next = states.indexOf(1);
  if (message.action === "preview") {
    return { choices, selected, states, token, target: target?.id, pending: history.pending, next };
  }
  if (message.token !== token || (target && target.id !== selected.id)) throw Error("Stale");
  if (message.action === "finish") {
    if (history.pending === undefined) delete history.protected;
    delete history.pending;
    await store(history);
    return;
  }
  if (message.action !== "open" || next < 0 || history.pending !== undefined) throw Error("Blocked");
  // Newly created tabs may still report a blank URL on the first read.
  await new Promise(resolve => setTimeout(resolve, 250));
  if (key(await observe()) !== key(live)) throw Error("Changing windows");
  history.protected = selected;
  history.pending = next;
  await store(history);
  // A crash from here until verification leaves an explicit unresolved action.
  if (key(await observe().catch(() => null)) !== key(live)) {
    delete history.pending;
    await store(history);
    throw Error("Late window");
  }
  const tabs = selected.windows[next].split("\n");
  const created = await chrome.windows.create({ url: tabs.map(t => t.slice(1)), focused: false });
  if (!created?.tabs || created.id === undefined || created.tabs.length !== tabs.length) throw Error("Incomplete window");
  for (const [i, tab] of created.tabs.entries()) {
    if (tab.id === undefined) throw Error("Missing tab");
    if (tabs[i][0] === "+") await chrome.tabs.update(tab.id, { pinned: true });
  }
  const expected = key([...live, selected.windows[next]].sort());
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    const actual = await chrome.windows.get(created.id, { populate: true });
    if (actual.tabs?.length !== tabs.length || !actual.tabs.every((tab, i) =>
      tab.id === created.tabs?.[i].id && !tab.pendingUrl &&
      (tab.pinned ? "+" : "-") + tab.url === tabs[i])) continue;
    if (key(await observe()) !== expected) break;
    delete history.pending;
    await store(history);
    return;
  }
  throw Error("Review incomplete recovery");
}

export function startSessions() {
  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout>;
  function changed() {
    revision++;
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(capture).catch(() => undefined);
    }, 250);
  }
  chrome.tabs.onCreated.addListener(changed);
  chrome.tabs.onUpdated.addListener(changed);
  chrome.tabs.onMoved.addListener(changed);
  chrome.tabs.onAttached.addListener(changed);
  chrome.tabs.onRemoved.addListener(changed);
  chrome.tabs.onReplaced.addListener(changed);
  chrome.windows.onRemoved.addListener(changed);
  chrome.runtime.onStartup.addListener(changed);
  chrome.runtime.onConnect.addListener(port => {
    const sender = port.sender;
    if (port.name !== "sessions" || sender?.id !== chrome.runtime.id || sender.tab?.incognito ||
        sender.url !== chrome.runtime.getURL("options.html") || sender.frameId !== 0) return;
    port.onMessage.addListener((message: Command) => {
      queue = queue.then(async () => {
        const result = await command(message);
        port.postMessage(result ?? { done: true });
      }).catch(() => {
        try { port.postMessage({ error: true }); } catch { /* Options closed. */ }
      });
    });
  });
  changed();
}
