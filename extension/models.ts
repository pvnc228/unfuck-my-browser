import { siteRules, presets } from "./presets.js";
import { normalizeHost, parseDomainLines } from "./packs.js";
import { setLanguage, t } from "./messages.js";
import { locale } from "./languages.js";
import init, { admits, mask, completion, pause, agent_prompt } from "./generated/umb_wasm.js";
import { endpoint, generate, type Provider } from "./providers.js";
import { address } from "./settings.js";
import { check, modelAccess, serialize } from "./vault.js";
import { MAX_CLOSE_TABS, MAX_REQUEST, parseProposal, permissionRemovalMatches, resolvePlan, samePlan, tabTarget,
  type Plan, type Proposal } from "./agent.js";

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
  const sites = c.sites.split(/\s+/).filter(Boolean).map(normalizeHost);
  if (c.apiAuto && (c.apiAuto !== true || c.kind === "builtin" || c.mode !== "allow" ||
      !sites.length || !["fixed", "adaptive"].includes(c.trigger ?? ""))) throw Error();
  const domains = parseDomainLines(c.domains ?? "").join("\n");
  if (c.kind === "builtin") {
    if (c.key || c.base || !["en", "ru", "de", "fr", "it", "es"].includes(c.model)) throw Error();
  } else if (c.mode !== "off" || c.key) endpoint(c);
  return { ...c, domains, sites: [...new Set(sites)].join("\n") };
}

async function source() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.incognito) throw Error("incognito");
  const url = tab && address(tab);
  if (!url || tab.id === undefined || tab.status !== "complete") throw Error();
  const parsed = new URL(url);
  if (parsed.username || parsed.password || parsed.hostname.endsWith(".")) throw Error();
  return { id: tab.id, url, host: parsed.hostname, windowId: tab.windowId,
    title: typeof tab.title === "string" ? tab.title : "" };
}

function sourceReason(error: unknown) {
  return error instanceof Error && error.message === "incognito" ? "denied" : "page";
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
  setLanguage(locale(typeof language === "string" ? language : "auto", chrome.i18n.getUILanguage()));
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

type AgentActive = { id: number; url: string; host: string; title: string; windowId: number };
type AgentPromptState = {
  phase: "preview" | "sending" | "builtin";
  request: string;
  prompt: string;
  active: AgentActive;
  windowId: number;
  signal: AbortSignal;
  ticket: number;
  destination?: URL;
  config: Config;
  operation?: AbortController;
};
type AgentPlanState = {
  phase: "plan";
  proposal: Proposal;
  plan: Plan;
  active: AgentActive;
  windowId: number;
  signal: AbortSignal;
  ticket: number;
  destination?: URL;
  config: Config;
};
type AgentState = AgentPromptState | AgentPlanState;

function agentPlanView(plan: Plan) {
  if (plan.action === "open_tab") return { action: plan.action, url: plan.url, host: plan.host };
  if (plan.action === "close_active_tab") {
    return { action: plan.action, target: { title: plan.target.title, host: plan.target.host } };
  }
  if (plan.action === "close_tabs") {
    return {
      action: plan.action,
      targets: plan.targets.map(target => ({ title: target.title, host: target.host }))
    };
  }
  if (plan.action === "switch_tab") {
    return {
      action: plan.action,
      target: { title: plan.target.title, host: plan.target.host },
      noop: plan.noop
    };
  }
  return { action: "none" };
}

function agent(port: chrome.runtime.Port) {
  const sender = port.sender;
  const popupUrl = chrome.runtime.getURL("popup.html");
  // Chrome 159 action-popup senders expose only id, url and origin. Any tab,
  // frame or document sender (including popup.html opened as a tab) is rejected.
  if (sender?.id !== chrome.runtime.id || sender.url !== popupUrl ||
      sender.origin !== new URL(popupUrl).origin || sender.tab !== undefined ||
      sender.frameId !== undefined || sender.documentId !== undefined) return port.disconnect();

  const lifetime = new AbortController();
  let state: AgentState | undefined;
  let operation: AbortController | undefined;
  let generation = 0;
  let replied = false;

  function reply(value: unknown) {
    if (lifetime.signal.aborted) return;
    replied = true;
    try { port.postMessage(value); } catch { lifetime.abort(); }
  }

  function clearState() {
    state = undefined;
    operation?.abort();
    operation = undefined;
    generation++;
  }

  function fail() {
    clearState();
    if (!replied) reply({ error: true });
  }

  function expired(ticket: number, signal: AbortSignal) {
    if (!signal.aborted) return undefined;
    try { check(ticket); return "stale" as const; } catch { return "locked" as const; }
  }

  function guard(current: AgentPromptState | AgentPlanState, ticket: number) {
    current.signal.addEventListener("abort", () => {
      if (state !== current) return;
      state = undefined;
      operation?.abort();
      operation = undefined;
      generation++;
      reply({ reason: expired(ticket, current.signal) ?? "stale" });
    }, { once: true, signal: lifetime.signal });
  }

  function watchedIds(current: AgentState) {
    const ids = new Set<number>([current.active.id]);
    if (current.phase === "plan") {
      if (current.plan.action === "close_active_tab" || current.plan.action === "switch_tab") {
        ids.add(current.plan.target.id);
      } else if (current.plan.action === "close_tabs") {
        for (const target of current.plan.targets) ids.add(target.id);
      }
    }
    return ids;
  }

  function staleNow() {
    if (!state) return;
    clearState();
    reply({ reason: "stale" });
  }

  const onActivated = (info: chrome.tabs.OnActivatedInfo) => {
    const current = state;
    if (!current || current.windowId !== info.windowId || info.tabId === current.active.id) return;
    staleNow();
  };
  const onRemoved = (tabId: number) => {
    const current = state;
    if (!current || !watchedIds(current).has(tabId)) return;
    staleNow();
  };
  const onUpdated = (tabId: number, change: chrome.tabs.OnUpdatedInfo) => {
    if (change.url === undefined && change.title === undefined && change.pinned === undefined) return;
    const current = state;
    if (!current || !watchedIds(current).has(tabId)) return;
    staleNow();
  };
  const onPermissionsRemoved = (removed: chrome.permissions.Permissions) => {
    const current = state;
    if (!current || !current.destination) return;
    const origin = current.destination.protocol + "//" + current.destination.hostname + "/*";
    if (!permissionRemovalMatches(origin, removed.origins)) return;
    clearState();
    reply({ reason: "denied" });
  };
  chrome.tabs.onActivated.addListener(onActivated);
  chrome.tabs.onRemoved.addListener(onRemoved);
  chrome.tabs.onUpdated.addListener(onUpdated);
  chrome.permissions.onRemoved.addListener(onPermissionsRemoved);

  function cleanup() {
    state = undefined;
    operation?.abort();
    operation = undefined;
    generation++;
    lifetime.abort();
    chrome.tabs.onActivated.removeListener(onActivated);
    chrome.tabs.onRemoved.removeListener(onRemoved);
    chrome.tabs.onUpdated.removeListener(onUpdated);
    chrome.permissions.onRemoved.removeListener(onPermissionsRemoved);
  }
  port.onDisconnect.addListener(cleanup);

  async function activeSource(): Promise<AgentActive> {
    const current = await source();
    return { id: current.id, url: current.url, host: current.host, title: current.title,
      windowId: current.windowId };
  }

  function vaultJob<T>(work: (ticket: number) => Promise<T>) {
    return new Promise<T | undefined>(resolve => {
      let settled = false;
      const finish = (value: T | undefined) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      serialize(async ticket => {
        const value = await work(ticket);
        finish(value);
      }, () => {
        fail();
        finish(undefined);
      });
    });
  }

  async function previewAgent(ticket: number, id: number, request: unknown) {
    if (lifetime.signal.aborted || id !== generation) return;
    if (typeof request !== "string" || !request.isWellFormed() || request.length > MAX_REQUEST) {
      return reply({ reason: "request" });
    }
    await init();
    if (lifetime.signal.aborted || id !== generation) return;
    const prompt = agent_prompt(request);
    const masked = mask(request);
    if (!prompt || masked === undefined) return reply({ reason: "request" });
    const access = await modelAccess(ticket).catch(error => {
      if (error instanceof Error && ["Locked", "No vault"].includes(error.message)) return undefined;
      throw error;
    });
    if (lifetime.signal.aborted || id !== generation) return;
    if (!access) return reply({ reason: "locked" });
    const { value, signal } = access;
    const dead = expired(ticket, signal);
    if (dead) return reply({ reason: dead });
    const config: Config = value ?? offline;
    if (config.mode === "off") return reply({ reason: "denied" });
    const destination = config.kind === "builtin" ? undefined : endpoint(config);
    if (!await permitted(destination)) {
      if (lifetime.signal.aborted || id !== generation) return;
      return reply({ reason: "denied" });
    }
    if (lifetime.signal.aborted || id !== generation) return;
    if (signal.aborted) return reply({ reason: expired(ticket, signal) ?? "stale" });
    let active: AgentActive;
    try { active = await activeSource(); } catch (error) {
      if (lifetime.signal.aborted || id !== generation) return;
      return reply({ reason: sourceReason(error) });
    }
    if (lifetime.signal.aborted || id !== generation) return;
    if (!admits(config.mode, active.host, config.sites)) return reply({ reason: "denied" });
    if (config.key && (request.includes(config.key) || prompt.includes(config.key))) {
      return reply({ reason: "key" });
    }
    try { check(ticket); } catch {
      if (lifetime.signal.aborted || id !== generation) return;
      return reply({ reason: "locked" });
    }
    const deadFinal = expired(ticket, signal);
    if (deadFinal) return reply({ reason: deadFinal });
    if (lifetime.signal.aborted || id !== generation) return;
    const next: AgentPromptState = {
      phase: "preview", request, prompt, active, windowId: active.windowId, signal, ticket,
      destination, config
    };
    state = next;
    guard(next, ticket);
    reply({
      preview: {
        text: masked, host: active.host, target: destination?.href ?? "Chrome",
        model: config.model, builtin: !destination, masked: masked.includes("[REDACTED]")
      }
    });
  }

  async function sendAgent() {
    const current = state;
    if (!current || current.phase !== "preview") return reply({ reason: "stale" });
    if (lifetime.signal.aborted) return;
    current.phase = "sending";
    const access = await vaultJob(async ticket => {
      const access = await modelAccess(ticket).catch(error => {
        if (error instanceof Error && ["Locked", "No vault"].includes(error.message)) return undefined;
        throw error;
      });
      if (state !== current) return { stop: true as const };
      if (!access) return { reason: "locked" as const };
      const dead = expired(ticket, access.signal);
      if (dead) return { reason: dead };
      if (access.signal !== current.signal || !access.value) return { reason: "stale" as const };
      const config: Config = access.value;
      if (config.mode === "off") return { reason: "denied" as const };
      return { config };
    });
    if (!access || lifetime.signal.aborted || state !== current) return;
    if ("stop" in access) return;
    if ("reason" in access) { clearState(); return reply({ reason: access.reason }); }
    const { config } = access;
    const destination = config.kind === "builtin" ? undefined : endpoint(config);
    let allowed: boolean;
    try {
      allowed = await permitted(destination);
    } catch {
      if (state !== current) return;
      clearState();
      return reply({ error: true });
    }
    if (state !== current) return;
    if (!allowed) {
      clearState();
      return reply({ reason: "denied" });
    }
    if (lifetime.signal.aborted) return;
    let active: AgentActive;
    try {
      active = await activeSource();
    } catch (error) {
      if (state !== current) return;
      clearState();
      return reply({ reason: sourceReason(error) });
    }
    if (state !== current) return;
    if (lifetime.signal.aborted) return;
    if (current.signal.aborted) { clearState(); return reply({ reason: "stale" }); }
    if (active.id !== current.active.id || active.url !== current.active.url ||
        active.windowId !== current.windowId) {
      clearState();
      return reply({ reason: "stale" });
    }
    if (!admits(config.mode, active.host, config.sites)) {
      clearState();
      return reply({ reason: "denied" });
    }
    if (config.key && (current.request.includes(config.key) || current.prompt.includes(config.key))) {
      clearState();
      return reply({ reason: "key" });
    }
    const result = await vaultJob(async ticket => {
      if (state !== current || lifetime.signal.aborted) return { stop: true as const };
      const access = await modelAccess(ticket).catch(error => {
        if (error instanceof Error && ["Locked", "No vault"].includes(error.message)) return undefined;
        throw error;
      });
      if (state !== current) return { stop: true as const };
      if (!access) return { reason: "locked" as const };
      const { value, signal } = access;
      const dead = expired(ticket, signal);
      if (dead) return { reason: dead };
      if (signal !== current.signal || !value) return { reason: "stale" as const };
      const latest: Config = value;
      if (latest.mode === "off") return { reason: "denied" as const };
      if (latest.kind !== config.kind || latest.base !== config.base || latest.model !== config.model ||
          latest.key !== config.key || latest.mode !== config.mode || latest.sites !== config.sites) {
        return { reason: "stale" as const };
      }
      if (latest.key && (current.request.includes(latest.key) || current.prompt.includes(latest.key))) {
        return { reason: "key" as const };
      }
      const liveDestination = latest.kind === "builtin" ? undefined : endpoint(latest);
      if ((liveDestination?.href ?? "Chrome") !== (destination?.href ?? "Chrome")) {
        return { reason: "stale" as const };
      }
      const settle = await reserve(ticket, latest);
      if (typeof settle === "string") {
        if (state !== current) return { stop: true as const };
        return { limit: settle };
      }
      const late = expired(ticket, signal);
      if (state !== current || lifetime.signal.aborted || late || signal.aborted) {
        // No provider request started: release the hold and undo the attempt counts.
        try { await modelAccess(ticket, latest, true); }
        catch { /* Keep the reservation on lock or write failure. */ }
        if (state === current) {
          clearState();
          if (!lifetime.signal.aborted) reply({ reason: late ?? "stale" });
        }
        return { stopped: true as const };
      }
      // Recheck the live destination after reservation and before any dispatch.
      let allowed: boolean | "error";
      try { allowed = await permitted(liveDestination); }
      catch { allowed = "error"; }
      const lateAfter = expired(ticket, signal);
      if (state !== current || lifetime.signal.aborted || lateAfter || signal.aborted) {
        try { await modelAccess(ticket, latest, true); }
        catch { /* Keep the reservation on lock or write failure. */ }
        if (state === current) {
          clearState();
          if (!lifetime.signal.aborted) reply({ reason: lateAfter ?? "stale" });
        }
        return { stopped: true as const };
      }
      if (allowed !== true) {
        // No provider request or built-in prompt started: release the hold and undo attempts.
        try { await modelAccess(ticket, latest, true); }
        catch { /* Keep the reservation on lock or write failure. */ }
        if (state === current) {
          clearState();
          reply(allowed === "error" ? { error: true } : { reason: "denied" });
        }
        return { stopped: true as const };
      }
      operation?.abort();
      const op = new AbortController();
      operation = op;
      const next: AgentPromptState = {
        ...current, phase: liveDestination ? "sending" : "builtin", active,
        destination: liveDestination, config: latest, operation: op
      };
      state = next;
      guard(next, ticket);
      if (!liveDestination) {
        reply({ prompt: current.prompt, model: latest.model });
        return { launched: true as const };
      }
      const abort = AbortSignal.any([signal, lifetime.signal, op.signal, AbortSignal.timeout(25000)]);
      void requestModel(latest, current.prompt, abort, settle).then(result => {
        if (state !== next || lifetime.signal.aborted || signal.aborted || op.signal.aborted) return;
        serialize(async nextTicket => {
          if (state !== next) return;
          await completeAgent(nextTicket, next, result);
        }, fail);
      }, () => {
        if (state !== next) return;
        clearState();
        reply({ error: true });
      });
      return { launched: true as const };
    });
    if (!result || lifetime.signal.aborted) return;
    if ("reason" in result) {
      if (state === current) { clearState(); reply({ reason: result.reason }); }
    } else if ("limit" in result) {
      if (state === current) { clearState(); reply({ limit: result.limit }); }
    }
  }

  async function completeAgent(ticket: number, current: AgentPromptState, raw: unknown) {
    if (state !== current) return;
    if (lifetime.signal.aborted) return;
    const dead = expired(ticket, current.signal);
    if (dead) { clearState(); return reply({ reason: dead }); }
    const proposal = parseProposal(raw);
    if (!proposal) { clearState(); return reply({ reason: "invalid" }); }
    if (proposal.action === "none") { clearState(); return reply({ none: true }); }
    let active: AgentActive;
    try { active = await activeSource(); } catch (error) {
      if (state !== current) return;
      clearState();
      return reply({ reason: sourceReason(error) });
    }
    if (state !== current) return;
    if (active.id !== current.active.id || active.url !== current.active.url ||
        active.windowId !== current.windowId) {
      clearState();
      return reply({ reason: "stale" });
    }
    if (!admits(current.config.mode, active.host, current.config.sites)) {
      clearState();
      return reply({ reason: "denied" });
    }
    if (current.destination && !await permitted(current.destination)) {
      if (state !== current) return;
      clearState();
      return reply({ reason: "denied" });
    }
    if (state !== current) return;
    const deadAgain = expired(ticket, current.signal);
    if (deadAgain) { clearState(); return reply({ reason: deadAgain }); }
    let tabs: chrome.tabs.Tab[];
    try { tabs = await chrome.tabs.query({ windowId: current.windowId }); } catch {
      if (state !== current) return;
      clearState();
      return reply({ reason: "stale" });
    }
    if (state !== current) return;
    const deadTabs = expired(ticket, current.signal);
    if (deadTabs) { clearState(); return reply({ reason: deadTabs }); }
    const resolved = resolvePlan(proposal, tabs, current.windowId);
    if ("reason" in resolved) {
      clearState();
      return reply({ reason: resolved.reason });
    }
    if (resolved.plan.action === "none") { clearState(); return reply({ none: true }); }
    const next: AgentPlanState = {
      phase: "plan", proposal, plan: resolved.plan, active, windowId: current.windowId,
      signal: current.signal, ticket, destination: current.destination, config: current.config
    };
    state = next;
    operation = undefined;
    guard(next, ticket);
    reply({ plan: agentPlanView(resolved.plan) });
  }

  async function resultAgent(ticket: number, msg: any) {
    const current = state;
    if (!current || current.phase !== "builtin") return reply({ reason: "stale" });
    if (lifetime.signal.aborted) return;
    await completeAgent(ticket, current, msg.result);
  }

  async function runAgent(ticket: number, _msg: unknown) {
    const current = state;
    if (!current || current.phase !== "plan") return reply({ reason: "stale" });
    state = undefined;
    operation = undefined;
    generation++;
    const access = await modelAccess(ticket).catch(error => {
      if (error instanceof Error && ["Locked", "No vault"].includes(error.message)) return undefined;
      throw error;
    });
    if (lifetime.signal.aborted) return;
    if (!access) return reply({ reason: "locked" });
    const { value, signal } = access;
    const dead = expired(ticket, signal);
    if (dead) return reply({ reason: dead });
    if (signal !== current.signal || !value) return reply({ reason: "stale" });
    const config: Config = value;
    if (config.mode === "off") return reply({ reason: "denied" });
    const destination = config.kind === "builtin" ? undefined : endpoint(config);
    if (!await permitted(destination)) {
      if (lifetime.signal.aborted) return;
      return reply({ reason: "denied" });
    }
    let active: AgentActive;
    try { active = await activeSource(); } catch (error) {
      if (lifetime.signal.aborted) return;
      return reply({ reason: sourceReason(error) });
    }
    if (lifetime.signal.aborted) return;
    const deadActive = expired(ticket, signal);
    if (deadActive) return reply({ reason: deadActive });
    if (active.id !== current.active.id || active.url !== current.active.url ||
        active.windowId !== current.windowId) return reply({ reason: "stale" });
    if (!admits(config.mode, active.host, config.sites)) return reply({ reason: "denied" });
    let tabs: chrome.tabs.Tab[];
    try { tabs = await chrome.tabs.query({ windowId: current.windowId }); } catch {
      if (lifetime.signal.aborted) return;
      return reply({ reason: "stale" });
    }
    if (lifetime.signal.aborted) return;
    const deadTabs = expired(ticket, signal);
    if (deadTabs) return reply({ reason: deadTabs });
    const activeTab = tabs.find(tab => tab.active === true);
    const activeTarget = tabTarget(activeTab);
    if (!activeTarget || activeTarget.id !== current.active.id || activeTarget.url !== current.active.url ||
        activeTarget.title !== current.active.title) return reply({ reason: "stale" });
    const resolved = resolvePlan(current.proposal, tabs, current.windowId);
    if ("reason" in resolved || !samePlan(resolved.plan, current.plan)) {
      return reply({ reason: "stale" });
    }
    try { check(ticket); } catch { return reply({ reason: "locked" }); }
    const deadFinal = expired(ticket, signal);
    if (deadFinal) return reply({ reason: deadFinal });
    if (lifetime.signal.aborted) return;
    try {
      const plan = resolved.plan;
      if (plan.action === "open_tab") {
        await chrome.tabs.create({ windowId: current.windowId, url: plan.url, active: true });
        return reply({ done: { action: "open_tab", url: plan.url, host: plan.host } });
      }
      if (plan.action === "close_active_tab") {
        await chrome.tabs.remove(plan.target.id);
        return reply({ done: { action: "close_active_tab", title: plan.target.title, host: plan.target.host } });
      }
      if (plan.action === "close_tabs") {
        if (plan.targets.length < 1 || plan.targets.length > MAX_CLOSE_TABS) throw Error();
        await chrome.tabs.remove(plan.targets.map(target => target.id));
        return reply({ done: { action: "close_tabs", count: plan.targets.length } });
      }
      if (plan.action === "switch_tab") {
        if (plan.target.active) {
          return reply({ done: { action: "switch_tab", title: plan.target.title,
            host: plan.target.host, noop: true } });
        }
        await chrome.tabs.update(plan.target.id, { active: true });
        return reply({ done: { action: "switch_tab", title: plan.target.title,
          host: plan.target.host, noop: false } });
      }
      return reply({ reason: "invalid" });
    } catch {
      return reply({ reason: "action" });
    }
  }

  port.onMessage.addListener(msg => {
    replied = false;
    if (!msg || typeof msg !== "object") return fail();
    if (msg.action === "cancel") {
      const had = !!state;
      clearState();
      if (had) reply({ cancelled: true });
      return;
    }
    if (msg.action === "preview") {
      const id = ++generation;
      operation?.abort();
      operation = undefined;
      state = undefined;
      serialize(async ticket => { await previewAgent(ticket, id, msg.request); }, fail);
      return;
    }
    if (msg.action === "send") {
      void sendAgent().catch(fail);
      return;
    }
    if (msg.action === "run") {
      serialize(async ticket => { await runAgent(ticket, msg); }, fail);
      return;
    }
    if (msg.action === "result") {
      serialize(async ticket => { await resultAgent(ticket, msg); }, fail);
      return;
    }
    fail();
  });
}

type Approval = { completion: boolean; id: number; url: string; field: string; digest: string; signal: AbortSignal };

chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (port.name === "completion") return inline(port);
  if (port.name === "prepare-model") return prepare(port);
  if (port.name === "agent") return agent(port);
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
