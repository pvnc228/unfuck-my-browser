import * as crypt from "./crypto.js";
import { manage, observe, validateDictionary, type Command, type Dictionary } from "./dictionary.js";

export type Snapshot = { id: string; time: number; windows: string[] };
export type History<T = Snapshot> = { recent: T[]; protected?: T; pending?: number };
type Access = { mode: "password"; wrapped: crypt.Wrapped } | { mode: "windows"; blob: string };
type Vault = {
  version: 1;
  model?: Awaited<ReturnType<typeof crypt.seal>>;
  dictionary?: Awaited<ReturnType<typeof crypt.seal>>;
  keys: crypt.Keys;
  access: Access;
  recovery: Awaited<ReturnType<typeof crypt.seal>>;
  history: History<crypt.Sealed>;
  idle: number;
  launch: string;
};
type Record = { vault: Vault; anchor: CryptoKey; tag: string };
type Request = Command & { action: string; password: string; recovery: string; backup: string; file: string;
  mode: Access["mode"]; idle: number };

export function safeUrl(text: string) {
  if (!/^https?:/.test(text)) return false;
  const url = new URL(text);
  return !url.username && !url.password && url.href === text;
}

function validate(history: History) {
  const valid = (s: Snapshot) => typeof s.id === "string" && Number.isSafeInteger(s.time) &&
    Array.isArray(s.windows) && s.windows.length > 0 && s.windows.every(w =>
      typeof w === "string" && w.split("\n").every(t => /^[+-]/.test(t) && safeUrl(t.slice(1))));
  if (!Array.isArray(history.recent) || history.recent.length > 5 || !history.recent.every(valid) ||
      (history.protected !== undefined && !valid(history.protected)) ||
      (history.pending !== undefined && (!history.protected || !Number.isSafeInteger(history.pending) ||
       history.pending < 0 || history.pending >= history.protected.windows.length))) throw Error("Invalid history");
}

let epoch = 0;
let typingGeneration = 0;
let idle = 0;
let initialized = false;
let queue = Promise.resolve();
export function serialize(work: (ticket: number) => Promise<void>, failed: () => void | Promise<void>) {
  const ticket = epoch;
  queue = queue.then(async () => {
    check(ticket);
    await work(ticket);
  }).catch(failed);
}

export function check(ticket: number) {
  if (epoch !== ticket) throw Error("Locked");
}
let retryCapture: () => void;
let writing: IDBTransaction | undefined;
let sessionWrite = Promise.resolve();
function writeSession(root: string | null, ticket: number) {
  const write = sessionWrite.then(async () => {
    if (root) check(ticket);
    await chrome.storage.session.set({ vaultRoot: root, vaultManual: !root });
  });
  sessionWrite = write.catch(() => {});
  return write;
}

async function lock() {
  epoch++;
  invalidateModels();
  typingGeneration++;
  feedback.clear();
  try { writing?.abort(); } catch { /* Already committed. */ }
  retryCapture();
  await writeSession(null, epoch);
}

async function active(ticket: number) {
  const state = await chrome.idle.queryState(idle || 60);
  check(ticket);
  if (state === "locked" || (idle && state === "idle")) {
    await lock();
    throw Error("Locked");
  }
}

async function database(write?: Record, ticket?: number) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("umb-vault", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("sessions");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    if (ticket !== undefined) check(ticket);
    return await new Promise<Record | undefined>((resolve, reject) => {
      const tx = db.transaction("sessions", write ? "readwrite" : "readonly", { durability: "strict" });
      if (write) writing = tx;
      const records = tx.objectStore("sessions");
      const request = write ? records.put(write, "history") : records.get("history");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(write ?? request.result);
    });
  } finally {
    if (write) writing = undefined;
    db.close();
  }
}

async function save(record: Record, ticket: number) {
  record.tag = await crypt.sign(record.anchor, record.vault);
  await database(record, ticket);
}

async function launchId() {
  const { vaultLaunch } = await chrome.storage.session.get("vaultLaunch");
  if (typeof vaultLaunch === "string") return vaultLaunch;
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ vaultLaunch: id });
  return id;
}

async function read(ticket: number) {
  const record = await database();
  if (!record) { initialized = true; return; }
  const { vault, anchor, tag } = record;
  await crypt.verify(anchor, vault, tag);
  if (vault.version !== 1) throw Error("Unknown version");
  idle = vault.idle;
  initialized = true;
  chrome.idle.setDetectionInterval(idle || 60);
  const launch = await launchId();
  if (vault.launch !== launch) {
    vault.launch = launch;
    vault.history.protected ??= vault.history.recent[0];
    await save(record, ticket);
  }
  return record;
}

async function native(action: "protect" | "unprotect", data: string): Promise<string> {
  const result = await chrome.runtime.sendNativeMessage("org.umb.vault", { action, data });
  if (typeof result?.data !== "string" || !result.data) throw Error("Native unavailable");
  return result.data;
}

async function activate(record: Record, root: string, ticket: number) {
  await crypt.unlock(root, record.vault.keys);
  await active(ticket);
  check(ticket);
  await writeSession(root, ticket);
  check(ticket);
  typingGeneration++;
  feedback.clear();
}

async function current(record: Record, ticket: number) {
  await sessionWrite;
  check(ticket);
  const { vaultRoot, vaultManual } = await chrome.storage.session.get(["vaultRoot", "vaultManual"]);
  if (vaultRoot) {
    await active(ticket);
    return vaultRoot as string;
  }
  const access = record.vault.access;
  if (!vaultManual && access.mode === "windows") {
    await active(ticket);
    await chrome.storage.session.set({ vaultManual: true });
    const root = await native("unprotect", access.blob);
    await activate(record, root, ticket);
    return root;
  }
}

async function unseal(vault: Vault, root: string): Promise<History> {
  const key = await crypt.unlock(root, vault.keys);
  const { recent, protected: target, pending } = vault.history;
  const history = {
    recent: await Promise.all(recent.map(s => crypt.decrypt(key, s))),
    protected: target && await crypt.decrypt(key, target), pending
  };
  validate(history);
  return history;
}

async function encrypted(history: History, key: string): Promise<History<crypt.Sealed>> {
  return {
    recent: await Promise.all(history.recent.map(s => crypt.encrypt(key, s))),
    protected: history.protected && await crypt.encrypt(key, history.protected),
    pending: history.pending
  };
}

export async function load(ticket: number) {
  const record = await read(ticket);
  if (!record) throw Error("No vault");
  const root = await current(record, ticket);
  if (!root) throw Error("Locked");
  const history = await unseal(record.vault, root);
  check(ticket);
  return { history, async store() {
    validate(history);
    record.vault.history = await encrypted(history, record.vault.keys.publicKey);
    await save(record, ticket);
  } };
}

export async function capture(ticket: number, observe: () => Promise<string[]>) {
  const record = await read(ticket);
  if (!record) return;
  const windows = await observe();
  if (!windows.length) return;
  const digest = crypt.encode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(windows))));
  const state = await chrome.storage.session.get(["vaultDigest", "captureFailed"]);
  if (digest === state.vaultDigest) {
    if (state.captureFailed) await chrome.storage.session.set({ captureFailed: false });
    return;
  }
  const { keys, history } = record.vault;
  const snapshot = { id: crypto.randomUUID(), time: Date.now(), windows };
  history.recent.unshift(await crypt.encrypt(keys.publicKey, snapshot));
  history.recent.length = Math.min(history.recent.length, 5);
  await save(record, ticket);
  await chrome.storage.session.set({ vaultDigest: digest, captureFailed: false });
}

const feedback = new Map<string, { word: string; proof: string }>();

async function dictionary(vault: Vault, root: string): Promise<Dictionary> {
  return validateDictionary(vault.dictionary
    ? await crypt.open(crypt.decode(root), "dictionary/v1", vault.dictionary)
    : { mode: "off", entries: [] });
}

async function storeWords(record: Record, root: string, data: Dictionary, ticket: number) {
  record.vault.dictionary = await crypt.seal(crypt.decode(root), "dictionary/v1", data);
  await save(record, ticket);
}

// A cold dictionary load or queued unlock must not admit input received while locked.
export function typingAccess() {
  const generation = typingGeneration;
  return chrome.storage.session.get("vaultRoot").then(
    state => state.vaultRoot ? generation : undefined,
    () => undefined
  );
}

// Only the most recent suggestion in a document can receive feedback.
export function personalize(access: number | undefined, documentId: string, word: string, replacement: string | undefined,
  proof: string | undefined, reply: (value: { replacement?: string; manual?: boolean; proof?: string } | null) => void) {
  const fallback = () => reply(proof ? null : { replacement });
  if (access !== typingGeneration) return fallback();
  serialize(async ticket => {
    if (access !== typingGeneration) return fallback();
    const last = feedback.get(documentId);
    feedback.delete(documentId);
    if (proof && (last?.proof !== proof || last.word !== word)) return fallback();
    const record = await read(ticket);
    if (!record?.vault.dictionary) return fallback();
    const root = await current(record, ticket);
    if (!root) return fallback();
    const data = await dictionary(record.vault, root);
    check(ticket);
    const result = observe(data, word, !!proof);
    if (result === "skip") return reply(null);
    if (result !== "save") return fallback();
    await storeWords(record, root, data, ticket);
    check(ticket);
    if (proof || !replacement) return fallback();
    const token = crypto.randomUUID();
    if (feedback.size >= 64) feedback.delete(feedback.keys().next().value!);
    feedback.set(documentId, { word, proof: token });
    const manual = data.entries.some(e => e.word === word && e.reversals > 0);
    reply({ replacement, proof: token, manual });
  }, fallback);
}

async function provision(msg: Request, history: History, ticket: number, words?: Dictionary) {
  validate(history);
  const root = crypt.encode(crypt.random());
  const recovery = msg.recovery;
  if (crypt.decode(recovery).length !== 32) throw Error("Missing recovery key");
  if (msg.mode !== "password" && msg.mode !== "windows") throw Error("Invalid mode");
  const access: Access = msg.mode === "password"
    ? { mode: msg.mode, wrapped: await crypt.wrap(msg.password, "root/v1", root) }
    : { mode: msg.mode, blob: await native("protect", root) };
  if (access.mode === "windows" && await native("unprotect", access.blob) !== root) throw Error("Native mismatch");
  const keys = await crypt.generate(root);
  const record: Record = { anchor: await crypt.anchor(), tag: "", vault: {
    version: 1, access, keys, idle: 0, launch: await launchId(),
    history: await encrypted(history, keys.publicKey),
    recovery: await crypt.seal(crypt.decode(recovery), "recovery/v1", root)
  }};
  if (words !== undefined) {
    record.vault.dictionary = await crypt.seal(crypt.decode(root), "dictionary/v1", await validateDictionary(words));
  }
  await active(ticket);
  await save(record, ticket);
  await activate(record, root, ticket);
  return { done: true };
}

async function handle(msg: Request, ticket: number) {
  const record = await read(ticket);
  if (!record) {
    if (msg.action === "status") return { mode: "none" };
    if (msg.action === "setup") return provision(msg, { recent: [] }, ticket);
    if (msg.action === "import" && msg.file.length <= 32000000) {
      const file = JSON.parse(msg.file);
      if (file.version === 2) {
        const { history, words } = await crypt.unwrap(msg.backup, "backup/v2", file.payload);
        return provision(msg, history, ticket, words);
      }
      return provision(msg, await crypt.unwrap(msg.backup, "backup/v1", file), ticket);
    }
    throw Error("No vault");
  }
  const { vault } = record;
  const { access } = vault;
  if (msg.action === "status") {
    const root = await current(record, ticket).catch(() => undefined);
    return { mode: access.mode, unlocked: !!root, idle: vault.idle };
  }
  await active(ticket);
  if (msg.action === "unlock") {
    const root = access.mode === "windows" ? await native("unprotect", access.blob)
      : await crypt.unwrap(msg.password, "root/v1", access.wrapped);
    await activate(record, root, ticket);
  } else if (msg.action === "recover") {
    const root = await crypt.open(crypt.decode(msg.recovery), "recovery/v1", vault.recovery);
    await crypt.unlock(root, vault.keys);
    vault.access = { mode: "password", wrapped: await crypt.wrap(msg.password, "root/v1", root) };
    await save(record, ticket);
    await activate(record, root, ticket);
  } else {
    const root = await current(record, ticket);
    if (!root) throw Error("Locked");
    if (msg.action === "dictionary") {
      const data = await dictionary(vault, root);
      check(ticket);
      if (msg.op !== "list") {
        manage(data, msg);
        await storeWords(record, root, data, ticket);
        feedback.clear();
      }
      return { data };
    }
    if (msg.action === "idle" && Number.isInteger(msg.idle) && msg.idle >= 0 && msg.idle <= 86400 &&
        (msg.idle === 0 || msg.idle >= 15)) {
      vault.idle = msg.idle;
      await save(record, ticket);
      idle = msg.idle;
      chrome.idle.setDetectionInterval(idle || 60);
    } else if (msg.action === "export") {
      if (access.mode === "password" && await crypt.unwrap(msg.backup, "root/v1", access.wrapped)
        .then(() => true, () => false)) throw Error("Use a separate password");
      const history = await unseal(vault, root);
      const words = await dictionary(vault, root);
      const file = JSON.stringify({ version: 2, payload: await crypt.wrap(msg.backup, "backup/v2", { history, words }) });
      if (file.length > 32000000) throw Error("Backup too large");
      return { file };
    } else throw Error("Unknown action");
  }
  return { done: true };
}

export function startVault(changed: () => void) {
  retryCapture = changed;
  chrome.idle.onStateChanged.addListener(state => {
    if (state === "locked" || (state === "idle" && idle)) void lock();
    else if (state === "idle" && !initialized) {
      // The event can wake a cold worker before it has loaded the timer.
      serialize(async ticket => {
        if ((await read(ticket))?.vault.idle) await lock();
      }, () => {});
    }
  });
  serialize(async ticket => {
    const record = await read(ticket);
    if (record) await current(record, ticket);
  }, () => {});
  chrome.runtime.onConnect.addListener(port => {
    const sender = port.sender;
    const popup = sender?.url === chrome.runtime.getURL("popup.html");
    if (port.name !== "vault" || sender?.id !== chrome.runtime.id || sender.tab?.incognito ||
        (!popup && (sender.url !== chrome.runtime.getURL("options.html") || sender.frameId !== 0))) return;
    function reply(value: unknown) {
      try { port.postMessage(value); } catch { /* Closed page. */ }
    }
    port.onMessage.addListener((msg: Request) => {
      if (msg.action === "lock") {
        void lock().then(() => reply({ done: true }), () => reply({ error: true }));
      } else if (!popup || msg.action === "status") {
        serialize(async ticket => {
          const result = await handle(msg, ticket);
          check(ticket);
          reply(result);
          if (msg.action === "setup" || msg.action === "import") changed();
        }, () => reply({ error: true }));
      }
    });
  });
}

export async function canDiscard() {
  const ticket = epoch;
  await sessionWrite;
  const { vaultRoot } = await chrome.storage.session.get(["vaultRoot"]);
  check(ticket);
  if (vaultRoot) {
    await active(ticket);
    return true;
  }
  return !await database();
}

let access = new AbortController();
function invalidateModels() {
  access.abort();
  access = new AbortController();
}

export async function modelAccess(ticket: number, update?: unknown, accounting = false) {
  const record = await read(ticket);
  if (!record) throw Error("No vault");
  const root = await current(record, ticket);
  if (!root) throw Error("Locked");
  const raw = crypt.decode(root);
  if (update !== undefined) {
    record.vault.model = await crypt.seal(raw, "model/v1", update);
    await save(record, ticket);
    if (!accounting) invalidateModels();
  }
  const value = record.vault.model && await crypt.open(raw, "model/v1", record.vault.model);
  check(ticket);
  return { value, signal: access.signal };
}
