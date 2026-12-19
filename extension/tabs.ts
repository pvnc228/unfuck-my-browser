import init, { eligible, multiplicities } from "./generated/umb_wasm.js";
import { address, keys, settings } from "./settings.js";

const alarm = "discard";
let revision = 0;

function vetoes(t: chrome.tabs.Tab) {
  return [!address(t), t.active, t.pinned, t.audible !== false, t.discarded !== false,
    !t.autoDiscardable, t.status !== "complete", t.frozen !== false, t.id == null]
    .reduce((mask, flag, index) => flag ? mask | (1 << index) : mask, 0);
}

async function probe(id: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(id, "idle", { frameId: 0 }),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 1000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function protectedTab(tab: chrome.tabs.Tab) {
  const rules = await chrome.storage.session.get(keys(tab));
  return Object.keys(rules).length !== 0;
}

async function consider(tab: chrome.tabs.Tab, seconds: number, canDiscard: () => Promise<boolean>) {
  const id = tab.id!;
  if (vetoes(tab) || !Number.isFinite(tab.lastAccessed) || Date.now() - tab.lastAccessed! < seconds * 1000 ||
      await protectedTab(tab)) return;
  const before = revision;
  const hidden = await probe(id);
  if (typeof hidden !== "number") return;
  const [fresh, current, excluded] = await Promise.all([
    chrome.tabs.get(id), settings(), protectedTab(tab)
  ]);
  if (!await canDiscard() || before !== revision || !current.automatic || excluded ||
      fresh.url !== tab.url || fresh.lastAccessed !== tab.lastAccessed ||
      !eligible(hidden, Date.now() - fresh.lastAccessed!, current.seconds, vetoes(fresh))) return;
  const result = await chrome.tabs.discard(id);
  if (result?.id !== id || !(await chrome.tabs.get(id)).discarded) {
    console.warn("Discard not confirmed");
  }
}

let running = false;
export async function sweep(canDiscard = async () => true) {
  if (running) return;
  running = true;
  try {
    const { automatic, seconds } = await settings();
    if (!automatic || !await canDiscard()) return;
    await init();
    for (const tab of await chrome.tabs.query({})) {
      try {
        await consider(tab, seconds, canDiscard);
      } catch {
        // Missing receivers, closed tabs and Chrome refusals leave the tab alone.
      }
    }
  } catch {
    console.warn("Discard sweep unavailable");
  } finally {
    running = false;
  }
}

async function configure() {
  const { automatic, seconds } = await settings();
  if (!automatic) return chrome.alarms.clear(alarm);
  const periodInMinutes = Math.min(seconds, 30) / 60;
  if ((await chrome.alarms.get(alarm))?.periodInMinutes !== periodInMinutes) {
    await chrome.alarms.create(alarm, { periodInMinutes });
  }
}

let refreshing = false;
let pending = false;
async function badges() {
  pending = true;
  if (refreshing) return;
  refreshing = true;
  try {
    while (pending) {
      pending = false;
      const { warnings } = await settings();
      const tabs = await chrome.tabs.query({});
      if (warnings) await init();
      const counts = warnings ? multiplicities(tabs.map(address)) : [];
      await Promise.allSettled(tabs.map((tab, i) => chrome.action.setBadgeText({
        tabId: tab.id, text: counts[i] > 1 ? String(counts[i]) : ""
      })));
    }
  } catch {
    console.warn("Duplicate warnings unavailable");
  } finally {
    refreshing = false;
  }
}

export function start(canDiscard = async () => true) {
  chrome.alarms.onAlarm.addListener(event => {
    if (event.name === alarm) void sweep(canDiscard);
  });
  chrome.tabs.onUpdated.addListener((_, change) => {
    if (change.url !== undefined || change.status === "complete") void badges();
  });
  chrome.tabs.onRemoved.addListener(id => {
    void chrome.storage.session.remove("tab:" + id);
    void badges();
  });
  chrome.tabs.onCreated.addListener(badges);
  chrome.tabs.onReplaced.addListener(async (added, removed) => {
    void badges();
    const old = "tab:" + removed;
    if ((await chrome.storage.session.get(old))[old]) {
      await chrome.storage.session.set({ ["tab:" + added]: true });
      await chrome.storage.session.remove(old);
    }
  });
  chrome.storage.session.onChanged.addListener(() => { revision++; });
  chrome.storage.local.onChanged.addListener(() => {
    revision++;
    void configure();
    void badges();
  });
  chrome.runtime.onStartup.addListener(configure);
  chrome.runtime.onInstalled.addListener(configure);
  void configure();
  void badges();
}
