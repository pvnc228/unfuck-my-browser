import init, { eligible, multiplicities } from "./generated/umb_wasm.js";
import { address, keys, settings } from "./settings.js";

const alarm = "discard";
const scanBudget = 2000;
const concurrency = 8;
let revision = 0;
let queue = Promise.resolve();

function serial<T>(work: () => Promise<T>) {
  const result = queue.then(work);
  queue = result.then(() => {}, () => {});
  return result;
}

export type IdleSnapshot = Map<number, chrome.tabs.Tab>;
export type IdleState = { count: number; automatic: boolean; seconds: number };
export type DiscardState = IdleState & { discarded: number; skipped: number };

function vetoes(t: chrome.tabs.Tab) {
  return [!address(t), t.active, t.pinned, t.audible !== false, t.discarded !== false,
    !t.autoDiscardable, t.status !== "complete", t.frozen !== false, t.id == null]
    .reduce((mask, flag, index) => flag ? mask | (1 << index) : mask, 0);
}

async function probe(id: number, timeout = 1000) {
  if (timeout <= 0) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(id, "idle", { frameId: 0 }),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), Math.min(1000, timeout)); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function protectedTab(tab: chrome.tabs.Tab) {
  const rules = await chrome.storage.session.get(keys(tab));
  return Object.keys(rules).length !== 0;
}

async function assess(tab: chrome.tabs.Tab, seconds: number, canDiscard: () => Promise<boolean>,
  requireAutomatic: boolean, deadline?: number) {
  if (vetoes(tab) || !Number.isFinite(tab.lastAccessed) || Date.now() - tab.lastAccessed! < seconds * 1000 ||
      await protectedTab(tab)) return { status: "ineligible" as const };
  if (deadline !== undefined && Date.now() >= deadline) return { status: "unconfirmed" as const };
  const before = revision;
  const hidden = await probe(tab.id!, deadline === undefined ? 1000 : deadline - Date.now());
  if (typeof hidden !== "number") return { status: "unconfirmed" as const };
  const [fresh, current, excluded] = await Promise.all([
    chrome.tabs.get(tab.id!), settings(), protectedTab(tab)
  ]);
  if (!await canDiscard() || before !== revision || (requireAutomatic && !current.automatic) || excluded ||
      fresh.url !== tab.url || fresh.lastAccessed !== tab.lastAccessed ||
      !eligible(hidden, Date.now() - fresh.lastAccessed!, current.seconds, vetoes(fresh)) ||
      (deadline !== undefined && Date.now() >= deadline)) return { status: "unconfirmed" as const };
  return { status: "eligible" as const, fresh };
}

async function tryDiscard(id: number) {
  const result = await chrome.tabs.discard(id);
  if (result?.id == null) {
    console.warn("Discard not confirmed");
    return false;
  }
  // A discard can replace the tab id; verify the tab returned by Chrome.
  if (!(await chrome.tabs.get(result.id)).discarded) {
    console.warn("Discard not confirmed");
    return false;
  }
  return true;
}

async function bounded<T>(items: T[], work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

async function inspectNow(canDiscard: () => Promise<boolean>) {
  const initial = await settings();
  let available = true;
  try { available = await canDiscard(); } catch { available = false; }
  const snapshot: IdleSnapshot = new Map();
  if (available) {
    await init();
    const deadline = Date.now() + scanBudget;
    await bounded(await chrome.tabs.query({}), async tab => {
      try {
        const result = await assess(tab, initial.seconds, canDiscard, false, deadline);
        if (result.status === "eligible") snapshot.set(tab.id!, result.fresh);
      } catch {
        // Unconfirmed probes past the budget are omitted.
      }
    });
    try { available = await canDiscard(); } catch { available = false; }
    if (!available) snapshot.clear();
  }
  const current = await settings().catch(() => initial);
  return {
    state: { count: snapshot.size, automatic: current.automatic, seconds: current.seconds } satisfies IdleState,
    snapshot
  };
}

async function discardNow(canDiscard: () => Promise<boolean>, previous?: IdleSnapshot) {
  const initial = await settings();
  let available = true;
  try { available = await canDiscard(); } catch { available = false; }
  const remaining: IdleSnapshot = new Map();
  let discarded = 0;
  let skipped = 0;
  if (!available) {
    skipped = previous?.size ?? 0;
  } else {
    await init();
    const deadline = Date.now() + scanBudget;
    const live = await chrome.tabs.query({});
    const current = new Map<number, chrome.tabs.Tab>();
    for (const tab of live) if (tab.id !== undefined) current.set(tab.id, tab);
    const work: Array<{ tab: chrome.tabs.Tab; current?: chrome.tabs.Tab; seen: boolean }> = [];
    const known = new Set<number>();
    for (const [id, tab] of previous ?? []) {
      known.add(id);
      work.push({ tab, current: current.get(id), seen: true });
    }
    for (const tab of live) {
      if (tab.id !== undefined && known.has(tab.id)) continue;
      work.push({ tab, current: tab, seen: false });
    }
    await bounded(work, async item => {
      try {
        if (item.seen && (!item.current || vetoes(item.current) || item.current.url !== item.tab.url ||
            item.current.lastAccessed !== item.tab.lastAccessed)) {
          skipped++;
          return;
        }
        if (Date.now() >= deadline) {
          if (item.seen) skipped++;
          return;
        }
        const result = await assess(item.tab, initial.seconds, canDiscard, false, deadline);
        if (result.status !== "eligible") {
          if (item.seen) skipped++;
          return;
        }
        let confirmed = false;
        try { confirmed = await tryDiscard(item.tab.id!); } catch { confirmed = false; }
        if (confirmed) discarded++;
        else {
          skipped++;
          remaining.set(item.tab.id!, result.fresh);
        }
      } catch {
        if (item.seen) skipped++;
      }
    });
    try { available = await canDiscard(); } catch { available = false; }
    if (!available) remaining.clear();
  }
  const current = await settings().catch(() => initial);
  return {
    state: {
      discarded, skipped, count: remaining.size,
      automatic: current.automatic, seconds: current.seconds
    } satisfies DiscardState,
    snapshot: remaining
  };
}

export async function inspectSnapshot(canDiscard = async () => true) {
  return serial(() => inspectNow(canDiscard));
}

export async function inspect(canDiscard = async () => true): Promise<IdleState> {
  return (await inspectSnapshot(canDiscard)).state;
}

export async function discardSnapshot(canDiscard = async () => true, previous?: IdleSnapshot) {
  return serial(() => discardNow(canDiscard, previous));
}

export async function discard(canDiscard = async () => true, previous?: IdleSnapshot): Promise<DiscardState> {
  return (await discardSnapshot(canDiscard, previous)).state;
}

let running = false;
async function sweepNow(canDiscard: () => Promise<boolean>) {
  const { automatic, seconds } = await settings();
  if (!automatic || !await canDiscard()) return;
  await init();
  for (const tab of await chrome.tabs.query({})) {
    try {
      const result = await assess(tab, seconds, canDiscard, true);
      if (result.status === "eligible") await tryDiscard(tab.id!);
    } catch {
      // Missing receivers, closed tabs and Chrome refusals leave the tab alone.
    }
  }
}

export async function sweep(canDiscard = async () => true) {
  if (running) return;
  running = true;
  try {
    await serial(() => sweepNow(canDiscard));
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
