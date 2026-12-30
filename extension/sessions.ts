import init, { reconcile } from "./generated/umb_wasm.js";
import { capture, check, load, safeUrl, serialize, startVault } from "./vault.js";

type Command = { action: "preview" | "open" | "finish"; id?: string; token?: string };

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
      if (safeUrl(tab.url)) tabs.push((tab.pinned ? "+" : "-") + tab.url);
    }
    if (tabs.length) result.push(tabs.join("\n"));
  }
  return result.sort();
}

const key = JSON.stringify;
let revision = 0;
async function stable() {
  const before = revision;
  const windows = await observe();
  if (key(await observe()) !== key(windows) || revision !== before) return [];
  return windows;
}

async function command(message: Command, ticket: number) {
  await init();
  const { history, store } = await load(ticket);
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
    await store();
    return;
  }
  if (message.action !== "open" || next < 0 || history.pending !== undefined) throw Error("Blocked");
  // Newly created tabs may still report a blank URL on the first read.
  await new Promise(resolve => setTimeout(resolve, 250));
  if (key(await observe()) !== key(live)) throw Error("Changing windows");
  history.protected = selected;
  history.pending = next;
  await store();
  // A crash from here until verification leaves an explicit unresolved action.
  if (key(await observe().catch(() => null)) !== key(live)) {
    delete history.pending;
    await store();
    throw Error("Late window");
  }
  const tabs = selected.windows[next].split("\n");
  check(ticket);
  const created = await chrome.windows.create({ url: tabs.map(t => t.slice(1)), focused: false });
  if (!created?.tabs || created.id === undefined || created.tabs.length !== tabs.length) throw Error("Incomplete window");
  for (const [i, tab] of created.tabs.entries()) {
    check(ticket);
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
    await store();
    return;
  }
  throw Error("Review incomplete recovery");
}

export function startSessions() {
  startVault(changed);
  let timer: ReturnType<typeof setTimeout>;
  function changed() {
    revision++;
    clearTimeout(timer);
    timer = setTimeout(() => {
      serialize(ticket => capture(ticket, stable), async () => {
        try { await chrome.storage.session.set({ captureFailed: true }); } catch { /* Keep capture queue moving. */ }
      });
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
      serialize(async ticket => {
        const result = await command(message, ticket);
        check(ticket);
        port.postMessage(result ?? { done: true });
      }, () => {
        try { port.postMessage({ error: true }); } catch { /* Options closed. */ }
      });
    });
  });
  changed();
}
