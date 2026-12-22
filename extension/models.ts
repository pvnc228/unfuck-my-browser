import { siteRules, presets } from "./presets.js";
import { setLanguage, t } from "./messages.js";
import init, { admits, mask, completion, pause } from "./generated/umb_wasm.js";
import { endpoint, generate, type Provider } from "./providers.js";
import { address } from "./settings.js";
import { check, modelAccess, serialize } from "./vault.js";

import { admit, currentLedger, validateLimits, type Ledger, type Limits } from "./budget.js";

export type Config = Provider & Limits & { mode: string; sites: string; trigger?: string; apiAuto?: boolean;
  context?: string; rules?: string; domains?: string; presets?: string; disablePresets?: boolean };
const offline: Config = { mode: "off", sites: "", kind: "openai", base: "https://api.openai.com/v1", key: "", model: "" };

function validate(c: Config) {
  validateLimits(c);
  if (![c.mode, c.sites, c.kind, c.base, c.key, c.model].every(v => typeof v === "string") ||
      !["off", "allow", "deny"].includes(c.mode) || c.sites.length > 8192) throw Error();
  if (!["manual", "fixed", "adaptive"].includes(c.trigger ?? "manual") ||
      !["draft", "chat", "page", "site"].includes(c.context ?? "draft") ||
      typeof (c.rules ?? "") !== "string" || (c.rules?.length ?? 0) > 1024 ||
      typeof (c.domains ?? "") !== "string" || (c.domains?.length ?? 0) > 8192) throw Error();
  if (c.disablePresets !== undefined && typeof c.disablePresets !== "boolean") throw Error();
  if (c.presets !== undefined) {
    if (typeof c.presets !== "string" || c.presets.length > 8192) throw Error();
    const hosts = new Set(presets.split("\n").map(line => line.split(" ")[0]));
    for (const line of c.presets.split("\n").filter(line => line.trim())) {
      const match = /^(\S+) (.+)$/u.exec(line);
      if (!match || !hosts.delete(match[1])) throw Error();
    }
  }
  function normalize(host: string) {
    if (/[/\\@?#:%]/.test(host)) throw Error();
    const url = new URL("https://" + host);
    if (!url.hostname || url.hostname.endsWith(".") || url.hostname.includes("*")) throw Error();
    return url.hostname;
  }
  const sites = c.sites.split(/\s+/).filter(Boolean).map(normalize);
  if (c.apiAuto && (c.apiAuto !== true || c.kind === "builtin" || c.mode !== "allow" ||
      !sites.length || !["fixed", "adaptive"].includes(c.trigger ?? ""))) throw Error();
  const domains = (c.domains ?? "").split(/\r?\n/).filter(line => line.trim()).map(line => {
    const match = /^(\S+)\s+(.+)$/.exec(line.trim());
    if (!match) throw Error();
    return normalize(match[1]) + " " + match[2];
  }).join("\n");
  if (c.kind === "builtin") {
    if (c.key || c.base || !["en", "ru", "de", "fr", "it", "es"].includes(c.model)) throw Error();
  } else if (c.mode !== "off" || c.key) endpoint(c);
  return { ...c, domains, sites: [...new Set(sites)].join("\n") };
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

function promptFor(config: Config, host: string, draft: { text: string; context: string }) {
  if (typeof draft.text !== "string" || draft.text.length > 4096 || !draft.text.isWellFormed() ||
      typeof draft.context !== "string" || draft.context.length > 2048 || !draft.context.isWellFormed() ||
      (draft.context && (!config.context || config.context === "draft"))) throw Error();
  const rules = siteRules(host, config.domains, config.disablePresets ? "" : config.presets);
  const prompt = completion(host, config.rules ?? "", rules, draft.context, draft.text);
  if (!prompt || (config.key && prompt.includes(config.key))) throw Error();
  return prompt;
}

type Watch = { port: chrome.runtime.Port; life: AbortSignal; stop: () => void };
const watching = new Map<string, Watch>();

async function reserve(ticket: number, config: Config & { ledger?: Ledger }) {
  const ledger = currentLedger(config.ledger, Date.now());
  const cloud = !["builtin", "ollama", "llama"].includes(config.kind);
  const result = admit(ledger, config, cloud);
  if (typeof result === "string") return result;
  await modelAccess(ticket, { ...config, ledger }, true);
  return result;
}

function permitted(destination?: URL) {
  return !destination || chrome.permissions.contains({
    origins: [destination.protocol + "//" + destination.hostname + "/*"]
  });
}

function requestModel(config: Config, text: string, abort: AbortSignal,
    settle: Exclude<Awaited<ReturnType<typeof reserve>>, string>) {
  // Do not hold the vault queue during network I/O.
  return generate(config, text, abort, usage => {
    serialize(async currentTicket => {
      if (!(await chrome.storage.session.get("vaultRoot")).vaultRoot) return;
      const { value: latest } = await modelAccess(currentTicket);
      if (!latest?.ledger) return;
      settle(latest.ledger, usage);
      await modelAccess(currentTicket, latest, true);
    }, () => { /* Keep the original reservation on lock or write failure. */ });
  });
}

async function loadLanguage() {
  const { language } = await chrome.storage.local.get("language");
  setLanguage(typeof language === "string" ? language : chrome.i18n.getUILanguage());
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "unsupportedField" || sender.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito) return;
  void loadLanguage().then(() => reply(t("inline.field")));
  return true;
});

function inline(port: chrome.runtime.Port) {
  const sender = port.sender;
  if (sender?.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito ||
      sender.frameId !== 0 || !sender.documentId || !/^https?:/.test(sender.url ?? "")) return port.disconnect();
  const life = new AbortController();
  let field = "";
  let policy: AbortSignal | undefined;
  let stage: "start" | "generate" | "confirm" | "done" = "start";
  let shortcut = false;
  let preview: string | undefined;
  function notice(key: string) {
    if (!life.signal.aborted) port.postMessage({ notice: t(key) });
  }
  function stop() {
    if (life.signal.aborted) return;
    life.abort();
    if (watching.get(field)?.port === port) watching.delete(field);
    port.disconnect();
  }
  port.onDisconnect.addListener(stop);
  const timeout = setTimeout(stop, 90000);
  life.signal.addEventListener("abort", () => clearTimeout(timeout));
  port.onMessage.addListener(msg => {
    if (!field && stage === "start" && msg.action === "watch" && typeof msg.field === "string" && msg.field && !watching.has(msg.field)) {
      field = msg.field;
      watching.set(field, { port, life: life.signal, stop });
      return;
    }
    const first = stage === "start";
    if (field || stage === "done" || (first ? !["auto", "shortcut"].includes(msg.action) : msg.action !== stage)) return stop();
    if (first) shortcut = msg.action === "shortcut";
    stage = "done";
    serialize(async ticket => {
      if (life.signal.aborted) return;
      await loadLanguage();
      if (!(await chrome.storage.session.get("vaultRoot")).vaultRoot) return shortcut ? notice("inline.locked") : stop();
      check(ticket);
      const { value, signal } = await modelAccess(ticket);
      const builtin = value?.kind === "builtin";
      if (!value || value.mode === "off" || (shortcut && builtin)) return shortcut ? notice("inline.denied") : stop();
      if (!shortcut && (!["fixed", "adaptive"].includes(value.trigger) ||
          (!builtin && (value.apiAuto !== true || value.mode !== "allow")))) return stop();
      if (!first && policy !== signal) return stop();
      await init();
      const { id, url, host } = await source();
      check(ticket);
      if (life.signal.aborted || id !== sender.tab?.id || url !== sender.url) return stop();
      const destination = builtin ? undefined : endpoint(value);
      if (!admits(value.mode, host, value.sites) || !await permitted(destination))
        return shortcut ? notice("inline.denied") : stop();
      if (first) {
        policy = signal;
        signal.throwIfAborted();
        signal.addEventListener("abort", stop, { once: true, signal: life.signal });
        const delay = shortcut ? 0 : value.trigger === "fixed" ? 800 : pause(Math.round(msg.interval), msg.ignored);
        stage = "generate";
        void Promise.resolve(builtin ? preparing : undefined).then(() => {
          if (!life.signal.aborted && !signal.aborted) port.postMessage({ delay, context: value.context ?? "draft",
            unsupported: t("inline.field") });
        }).catch(stop);
        return;
      }
      const prompt = promptFor(value, host, msg);
      if (destination && !preview && (shortcut || prompt.includes("[REDACTED]"))) {
        preview = prompt;
        stage = "confirm";
        port.postMessage({ preview: t("inline.confirm") + "\n" + host + " → " + destination.href + " · " + value.model + "\n" + prompt });
        return;
      }
      if (preview && preview !== prompt) return stop();
      const settle = await reserve(ticket, value);
      if (typeof settle === "string") return notice("models.limit." + settle);
      if (!destination) {
        if (!life.signal.aborted && !signal.aborted) port.postMessage({ prompt, model: value.model });
        return;
      }
      const abort = AbortSignal.any([signal, life.signal, AbortSignal.timeout(25000)]);
      try {
        if (!await permitted(destination)) throw Error();
        const active = await source();
        if (active.id !== id || active.url !== url) throw Error();
        const current = await chrome.tabs.sendMessage(id, { type: "inlineCurrent", field: msg.field },
          { documentId: sender.documentId });
        if (current !== true) throw Error();
        check(ticket);
        abort.throwIfAborted();
      } catch (error) {
        await modelAccess(ticket, value, true);
        throw error;
      }
      void requestModel(value, prompt, abort, settle).then(result => {
        if (!abort.aborted) port.postMessage({ result });
        else stop();
      }).catch(() => notice("models.popup.error"));
    }, stop);
  });
}

type Approval = { completion: boolean; id: number; url: string; field: string; digest: string; signal: AbortSignal };

chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (port.name === "completion") return inline(port);
  if (port.name === "prepare-model") return prepare(port);
  const popup = sender?.url === chrome.runtime.getURL("popup.html");
  if (port.name !== "models" || sender?.id !== chrome.runtime.id || sender.tab?.incognito ||
      (!popup && (sender.url !== chrome.runtime.getURL("options.html") || sender.frameId !== 0))) return;
  let approval: Approval | undefined;
  let local: Approval | undefined;
  function deliver(request: Approval, result: string) {
    const target = watching.get(request.field);
    if (!target || target.port.sender?.tab?.id !== request.id || request.signal.aborted ||
        lifetime.signal.aborted || typeof result !== "string" || !result.trim() || result.length > 512) return failed();
    try {
      target.port.postMessage({ result });
      reply({ delivered: true });
    } catch { failed(); }
  }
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
    const access = await modelAccess(ticket).catch(error => {
      if (popup && error instanceof Error && ["Locked", "No vault"].includes(error.message)) return undefined;
      throw error;
    });
    if (!access) return reply({ reason: "locked" });
    const { value, signal } = access;
    const config: Config = value ?? offline;
    if (!popup) {
      if (msg.action === "save") {
        const next = validate(msg.config);
        if (msg.keep && next.kind === config.kind && next.base === config.base) next.key = config.key;
        await modelAccess(ticket, { ...validate(next), ledger: value?.ledger });
        check(ticket);
        return reply({ saved: true });
      }
      if (msg.action !== "get") throw Error();
      const { ledger, ...settings } = value ?? offline;
      const { day, week, month, spent, held, unknown } = currentLedger(ledger, Date.now());
      return reply({ config: { ...settings, key: "" }, hasKey: !!config.key,
        totals: { day, week, month, spent, held, unknown } });
    }

    if (msg.action === "mode") {
      signal.addEventListener("abort", () => reply({ changed: true }), { once: true, signal: lifetime.signal });
      if (config.mode === "off") return reply({ mode: "off" });
      const tab = await source().catch(() => undefined);
      if (!tab) return reply({ mode: "page" });
      await init();
      if (!admits(config.mode, tab.host, config.sites)) return reply({ mode: "site" });
      const builtin = config.kind === "builtin";
      if (!builtin && !await permitted(endpoint(config))) return reply({ mode: "api" });
      check(ticket);
      const automatic = builtin || (config.apiAuto && config.mode === "allow");
      return reply({ mode: automatic ? config.trigger ?? "manual" : "manual", builtin });
    }
    const pending = local;
    local = undefined;
    if (msg.action === "result") {
      if (!pending || signal !== pending.signal) throw Error();
      return deliver(pending, msg.result);
    }
    const prior = approval;
    approval = undefined;
    const sending = msg.action === "send";
    if (config.mode === "off") return reply({ reason: "denied" });
    if (sending ? !prior || prior.signal !== signal : msg.action !== "preview") throw Error();
    const destination = config.kind === "builtin" ? undefined : endpoint(config);
    if (!await permitted(destination)) return reply({ reason: "denied" });
    await init();
    const { id, url, host } = await source();
    if (!admits(config.mode, host, config.sites)) return reply({ reason: "denied" });
    if (sending && (prior!.id !== id || prior!.url !== url)) throw Error();
    check(ticket);
    lifetime.signal.throwIfAborted();
    const completing = sending ? prior!.completion : msg.completion === true;
    const readDraft = () => chrome.tabs.sendMessage(id, { type: "draft", url, completion: completing,
      context: config.context ?? "draft", field: sending ? prior!.field : "" }, { frameId: 0 });
    const draft = await readDraft();
    if (!draft?.field || typeof draft.text !== "string" || !draft.text.trim() ||
        draft.text.length > 4096 || !draft.text.isWellFormed()) return reply({ reason: "field" });
    const text = completing ? promptFor(config, host, draft) : mask(draft.text);
    if (!text || (config.key && text.includes(config.key))) throw Error();
    const digest = String(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(completing ? JSON.stringify([draft.text, draft.context]) : draft.text))));
    const current = await source();
    if (id !== current.id || url !== current.url) throw Error();
    check(ticket);
    lifetime.signal.throwIfAborted();
    if (!sending) {
      approval = { completion: completing, id, url, field: draft.field, digest, signal };
      signal.addEventListener("abort", failed, { once: true, signal: lifetime.signal });
      const preview = { text, host, target: destination?.href ?? "Chrome", model: config.model,
        builtin: !destination, masked: text.includes("[REDACTED]") };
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
    const target = completing ? watching.get(draft.field) : undefined;
    if (completing) {
      if (!target || target.port.sender?.tab?.id !== id) throw Error();
      signal.addEventListener("abort", target.stop, { once: true, signal: target.life });
    }
    const settle = await reserve(ticket, config);
    if (typeof settle === "string") return reply({ limit: settle });
    const ensureLive = () => {
      check(ticket);
      lifetime.signal.throwIfAborted();
      signal.throwIfAborted();
      target?.life.throwIfAborted();
    };
    // Reservation persists asynchronously. Approval must still match at dispatch.
    try {
      if (!await permitted(destination)) throw Error();
      const active = await source();
      if (active.id !== id || active.url !== url) throw Error();
      ensureLive();
      const latest = await readDraft();
      if (latest?.field !== draft.field || latest.text !== draft.text || latest.context !== draft.context) throw Error();
      ensureLive();
    } catch (error) {
      // The vault queue still excludes other ledger writers. No request has started.
      await modelAccess(ticket, config, true);
      throw error;
    }
    if (!destination) {
      if (completing) local = prior;
      return reply({ prompt: text });
    }
    const abort = AbortSignal.any([signal, lifetime.signal, ...(target ? [target.life] : []), AbortSignal.timeout(25000)]);
    void requestModel(config, text, abort, settle).then(result => {
      if (!abort.aborted && completing) deliver(prior!, result);
      else if (!abort.aborted) reply({ result });
      else failed();
    }, failed);
  }, failed));
});
