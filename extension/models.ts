import init, { admits, mask } from "./generated/umb_wasm.js";
import { endpoint, generate, type Provider } from "./providers.js";
import { address } from "./settings.js";
import { check, modelAccess, serialize } from "./vault.js";

export type Config = Provider & { mode: string; sites: string };
const offline: Config = { mode: "off", sites: "", kind: "openai", base: "https://api.openai.com/v1", key: "", model: "" };

function validate(c: Config) {
  if (![c.mode, c.sites, c.kind, c.base, c.key, c.model].every(v => typeof v === "string") ||
      !["off", "allow", "deny"].includes(c.mode) || c.sites.length > 8192) throw Error();
  const sites = c.sites.split(/\s+/).filter(Boolean).map(host => {
    if (/[/\\@?#:%]/.test(host)) throw Error();
    const url = new URL("https://" + host);
    if (!url.hostname || url.hostname.endsWith(".") || url.hostname.includes("*")) throw Error();
    return url.hostname;
  });
  if (c.kind === "builtin") {
    if (c.key || c.base || !["en", "ru", "de", "fr", "it", "es"].includes(c.model)) throw Error();
  } else if (c.mode !== "off" || c.key) endpoint(c);
  return { ...c, sites: [...new Set(sites)].join("\n") };
}

async function source() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const url = tab && address(tab);
  if (!url || tab.id === undefined || tab.status !== "complete") throw Error();
  const parsed = new URL(url);
  if (parsed.username || parsed.password || parsed.hostname.endsWith(".")) throw Error();
  return { id: tab.id, url, host: parsed.hostname };
}

let preparing: Promise<void> | undefined;
let prepared: { signal: AbortSignal; until: number } | undefined;

function prepare(port: chrome.runtime.Port) {
  const sender = port.sender;
  if (preparing || (prepared && !prepared.signal.aborted && performance.now() < prepared.until) ||
      sender?.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito ||
      sender.frameId !== 0 || !sender.documentId || !/^https?:/.test(sender.url ?? "")) return port.disconnect();

  const tabId = sender.tab.id;
  const lifetime = new AbortController();
  const stopped = lifetime.signal;
  function finish() {
    if (stopped.aborted) return;
    lifetime.abort();
    preparing = undefined;
    port.disconnect();
  }
  preparing = new Promise(resolve => stopped.addEventListener("abort", () => resolve()));
  port.onDisconnect.addListener(finish);
  const timeout = setTimeout(finish, 15000);
  stopped.addEventListener("abort", () => clearTimeout(timeout));
  serialize(async ticket => {
    // Background focus must never initiate a Windows unlock.
    if (stopped.aborted || !(await chrome.storage.session.get("vaultRoot")).vaultRoot) return finish();
    check(ticket);
    const { value, signal } = await modelAccess(ticket);
    if (value?.kind !== "builtin" || value.mode === "off") return finish();
    await init();
    const { id, url, host } = await source();
    check(ticket);
    if (stopped.aborted || id !== tabId || url !== sender.url ||
        !admits(value.mode, host, value.sites)) return finish();
    signal.addEventListener("abort", finish, { once: true, signal: stopped });
    const started = performance.now();
    port.onMessage.addListener(message => {
      if (message === "ready" && !stopped.aborted && !signal.aborted) {
        const elapsed = performance.now() - started;
        prepared = { signal, until: performance.now() + 30000 };
        // Chrome may resolve cold creation before it can process context. See P6.R.
        if (elapsed > 1000 && elapsed < 12000) {
          const settle = setTimeout(finish, 12000 - elapsed);
          stopped.addEventListener("abort", () => clearTimeout(settle));
          return;
        }
      }
      finish();
    });
    port.postMessage(value.model);
  }, finish);
}

type Approval = { id: number; url: string; field: string; digest: string; signal: AbortSignal };

chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (port.name === "prepare-model") return prepare(port);
  const popup = sender?.url === chrome.runtime.getURL("popup.html");
  if (port.name !== "models" || sender?.id !== chrome.runtime.id || sender.tab?.incognito ||
      (!popup && (sender.url !== chrome.runtime.getURL("options.html") || sender.frameId !== 0))) return;
  let approval: Approval | undefined;
  const lifetime = new AbortController();
  port.onDisconnect.addListener(() => lifetime.abort());
  function reply(value: unknown) {
    if (!lifetime.signal.aborted) {
      try { port.postMessage(value); } catch { lifetime.abort(); }
    }
  }
  function failed() {
    approval = undefined;
    reply({ error: true });
  }
  port.onMessage.addListener(msg => serialize(async ticket => {
    lifetime.signal.throwIfAborted();
    const { value, signal } = await modelAccess(ticket);
    const config: Config = value ?? offline;
    if (!popup) {
      if (msg.action === "save") {
        const next = validate(msg.config);
        if (msg.keep && next.kind === config.kind && next.base === config.base) next.key = config.key;
        await modelAccess(ticket, validate(next));
        check(ticket);
        return reply({ saved: true });
      }
      if (msg.action !== "get") throw Error();
      return reply({ config: { ...config, key: "" }, hasKey: !!config.key });
    }

    const prior = approval;
    approval = undefined;
    const sending = msg.action === "send";
    if (config.mode === "off" || (sending ? !prior || prior.signal !== signal : msg.action !== "preview")) throw Error();
    const destination = config.kind === "builtin" ? undefined : endpoint(config);
    if (destination && !await chrome.permissions.contains({ origins: [destination.protocol + "//" + destination.hostname + "/*"] })) throw Error();
    await init();
    const { id, url, host } = await source();
    if (!admits(config.mode, host, config.sites) ||
        (sending && (prior!.id !== id || prior!.url !== url))) throw Error();
    check(ticket);
    lifetime.signal.throwIfAborted();
    const draft = await chrome.tabs.sendMessage(id, { type: "draft", url, field: sending ? prior!.field : "" }, { frameId: 0 });
    if (!draft?.field || typeof draft.text !== "string" || !draft.text.trim() ||
        draft.text.length > 4096 || !draft.text.isWellFormed()) throw Error();
    const text = mask(draft.text);
    if (!text || (config.key && text.includes(config.key))) throw Error();
    const digest = String(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(draft.text))));
    const current = await source();
    if (id !== current.id || url !== current.url) throw Error();
    check(ticket);
    lifetime.signal.throwIfAborted();
    if (!sending) {
      approval = { id, url, field: draft.field, digest, signal };
      signal.addEventListener("abort", failed, { once: true, signal: lifetime.signal });
      const preview = { text, host, target: destination?.href ?? "Chrome", model: config.model,
        builtin: !destination, masked: text !== draft.text };
      if (!destination && preparing) {
        reply({ ...preview, preparing: true });
        // Do not block lock, settings or session capture while the model loads.
        const pending = approval;
        void preparing.then(() => {
          if (approval === pending && !signal.aborted) reply(preview);
        });
        return;
      }
      return reply(preview);
    }
    if (prior!.digest !== digest || prior!.field !== draft.field) throw Error();
    if (!destination) return reply({ prompt: text });
    const abort = AbortSignal.any([signal, lifetime.signal, AbortSignal.timeout(25000)]);
    // Do not hold the vault queue during network I/O.
    void generate(config, text, abort).then(result => {
      if (!abort.aborted) reply({ result });
      else failed();
    }, failed);
  }, failed));
});
