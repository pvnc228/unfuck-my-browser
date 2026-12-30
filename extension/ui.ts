import { savePreferences } from "./portability.js";
import { modelPopup } from "./model-panel.js";
import { agentPanel } from "./agent-panel.js";
import { vaultPanel } from "./vault-panel.js";
import { address, keys, settings } from "./settings.js";
import { check } from "./client.js";
import { numberError, t } from "./messages.js";
import { boot } from "./welcome.js";

// Privileged ports require the exact options URL, including after navigation.
if (location.hash === "#vault" || location.hash === "#models" || location.hash === "#help") {
  sessionStorage.setItem("destination", location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
  location.reload();
} else {
  await initialize();
}

async function initialize() {
  const destination = sessionStorage.getItem("destination");
  sessionStorage.removeItem("destination");
  await boot();

  const run = document.querySelector<HTMLButtonElement>("#run");
  if (run) {
    const status = document.querySelector("output")!;
    const sample = document.querySelector("code")!.textContent!;
    run.onclick = async () => {
      if (run.getAttribute("aria-disabled") === "true") return;
      run.setAttribute("aria-disabled", "true");
      status.dataset.state = "pending";
      status.textContent = t("ui.core.pending");
      try {
        const result = await check(sample);
        status.dataset.state = "ok";
        status.textContent = t("ui.core.ok", { count: result });
      } catch {
        status.dataset.state = "error";
        status.textContent = t("ui.core.error");
      } finally {
        run.removeAttribute("aria-disabled");
      }
    };
  }

  const options = document.querySelector<HTMLButtonElement>("#options");
  if (options) {
    options.onclick = () => chrome.runtime.openOptionsPage();
    document.getElementById("open-help")!.onclick = () => chrome.tabs.create({ url: "options.html#help" });
  } else {
    setupHelp();
  }

  const input = (id: string) => document.querySelector<HTMLInputElement>("#" + id)!;
  const notice = input("notice");
  function failed() {
    notice.textContent = t("ui.settings.error");
  }

  async function setup() {
    const values = await settings();
    const interval = input("interval");
    const seconds = values.seconds;
    interval.textContent = seconds % 60 ? seconds + " " + t("unit.secondShort") : seconds / 60 + " " + t("unit.minuteShort");
    chrome.storage.local.onChanged.addListener(changes => {
      for (const key of ["warnings", "automatic"] as const) {
        if (changes[key]) input(key).checked = changes[key].newValue === true;
      }
    });
    for (const key of ["warnings", "automatic"] as const) {
      const control = input(key);
      control.checked = values[key];
      control.disabled = false;
      control.onchange = async () => {
        try {
          await savePreferences({ [key]: control.checked });
          if (options) await copies();
        } catch {
          control.checked = !control.checked;
          failed();
        }
      };
    }
    if (options) {
      await copies();
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !address(tab)) return;
      const names = keys(tab);
      const rules = await chrome.storage.session.get(names);
      input("hostname").textContent = new URL(address(tab)).hostname;
      input("exceptions").hidden = false;
      names.forEach((key, index) => {
        const control = input(index ? "host" : "tab");
        control.checked = rules[key] === true;
        control.onchange = async () => {
          try {
            if (control.checked) await chrome.storage.session.set({ [key]: true });
            else await chrome.storage.session.remove(key);
          } catch {
            control.checked = !control.checked;
            failed();
          }
        };
      });
      return;
    }
    const typing = document.querySelector<HTMLSelectElement>("#typing")!;
    const readMode = async () => {
      const { mode } = await chrome.storage.local.get({ mode: "tab" });
      typing.value = mode === "auto" || mode === "tab" ? mode : "off";
      typing.disabled = false;
    };
    await readMode();
    chrome.storage.local.onChanged.addListener(changes => {
      if (changes.mode) readMode().catch(failed);
    });
    typing.onchange = () => savePreferences({ mode: typing.value }).catch(() => {
      failed();
      readMode().catch(failed);
    });
    const candidates = document.querySelector<HTMLInputElement>("#candidates")!;
    const readCandidates = async () => {
      const values = await chrome.storage.local.get({ candidates: false });
      candidates.checked = values.candidates === true;
      candidates.disabled = false;
    };
    await readCandidates();
    chrome.storage.local.onChanged.addListener(changes => {
      if (changes.candidates) readCandidates().catch(failed);
    });
    candidates.onchange = () => savePreferences({ candidates: candidates.checked }).catch(() => {
      candidates.checked = !candidates.checked;
      failed();
    });
    const duration = input("duration");
    const unit = document.querySelector<HTMLSelectElement>("#unit")!;
    unit.value = seconds % 60 ? "1" : "60";
    duration.value = String(seconds / Number(unit.value));
    const limit = () => { duration.max = String(Math.floor(0xffffffff / Number(unit.value))); };
    limit();
    unit.onchange = limit;
    duration.oninvalid = event => {
      event.preventDefault();
      notice.textContent = numberError(duration);
      duration.focus();
    };
    document.querySelector("form")!.onsubmit = async event => {
      event.preventDefault();
      try {
        await savePreferences({ seconds: duration.valueAsNumber * Number(unit.value) });
        interval.textContent = duration.value + " " + unit.selectedOptions[0].text;
        notice.textContent = t("ui.saved");
      } catch { failed(); }
    };
    const list = input("rules");
    async function renderRules() {
      const rules = await chrome.storage.session.get(null);
      list.replaceChildren();
      for (const key of Object.keys(rules)) {
        if (!/^(host|tab):/.test(key)) continue;
        const item = document.createElement("li");
        item.textContent = key.startsWith("host:") ? key.slice(5) : t("ui.rule.tab", { id: key.slice(4) });
        const remove = document.createElement("button");
        remove.textContent = t("ui.rule.remove");
        remove.onclick = () => chrome.storage.session.remove(key).catch(failed);
        item.append(remove);
        list.append(item);
      }
      if (!list.children.length) list.textContent = t("ui.rules.empty");
    }
    chrome.storage.session.onChanged.addListener(() => renderRules().catch(failed));
    await renderRules();
  }

  async function copies() {
    if (!input("warnings").checked) {
      input("copies").textContent = "";
      return;
    }
    const tabs = await chrome.tabs.query({});
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = active && address(active);
    const count = url ? tabs.filter(tab => address(tab) === url).length : 0;
    input("copies").textContent = input("warnings").checked && count > 1
      ? t("ui.copies", { count }) : "";
  }

  setup().catch(failed);

  const nav = document.querySelector("nav");
  let firstRender = true;
  function navigate(id: string) {
    const section = document.getElementById(id)!;
    const target = section.querySelector<HTMLElement>("h1,h2") ?? section;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }

  function updateNavigation() {
    if (!nav) return;
    const items = [
      ["preferences", t("nav.general")],
      ["tabs", input("tabs").querySelector("h1")!.textContent!],
      ["editing", input("editing").querySelector("h2")!.textContent!],
      ["vault", t("vault.title")],
      ["models", t("nav.models")],
      ["dictionary", t("dictionary.title")],
      ["sessions", t("sessions.title")],
      ["diagnostics", t("nav.diagnostics")],
      ["help", input("help").querySelector("h2")!.textContent!]
    ];
    nav.replaceChildren();
    for (const [id, label] of items) {
      if (input(id).hidden) continue;
      const link = document.createElement("button");
      link.textContent = label;
      link.dataset.section = id;
      link.onclick = () => { navigate(id); highlight(); };
      nav.append(link);
    }
    if (firstRender && destination === "help") navigate("help");
    if (firstRender && (destination === "vault" || destination === "models")) {
      const id = input(destination).hidden ? "vault" : destination;
      navigate(id);
      document.querySelector<HTMLElement>(id === "models" ? "#ai-mode" : "#vault-mode, #vault-password")?.focus();
    }
    firstRender = false;
    highlight();
  }

  function highlight() {
    if (!nav) return;
    const links = [...nav.querySelectorAll("button")];
    const active = document.activeElement;
    const focused = links.findLast(link => active && input(link.dataset.section!).contains(active) &&
      active.getBoundingClientRect().top >= 0 && active.getBoundingClientRect().top < innerHeight);
    const current = focused ?? links.filter(link => input(link.dataset.section!).getBoundingClientRect().top <= 60).pop() ?? links[0];
    for (const link of links) {
      if (link === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }

  if (nav) document.querySelector("article")!.addEventListener("focusin", highlight);
  vaultPanel(!!options, updateNavigation);
  if (options) {
    cleanupPanel();
    input("site-access").onclick = () => chrome.tabs.create({ url: "options.html#models" });
    modelPopup(input("model-popup"));
    const agent = document.querySelector<HTMLElement>("#agent");
    if (agent) agentPanel(agent);
  } else {
    window.addEventListener("scroll", highlight, { passive: true });
  }
}

function setupHelp() {
  document.getElementById("umb-version")!.textContent = chrome.runtime.getManifest().version;
  const credits = document.querySelector<HTMLDetailsElement>("#credits")!;
  const file = document.querySelector<HTMLSelectElement>("#legal-file")!;
  const text = document.getElementById("legal-text")!;
  const error = document.getElementById("legal-error")!;
  let revision = 0;
  async function display() {
    const current = ++revision;
    error.hidden = true;
    text.textContent = "";
    if (!credits.open) return;
    try {
      const response = await fetch(chrome.runtime.getURL(file.value));
      if (!response.ok) throw Error();
      const contents = await response.text();
      if (current !== revision) return;
      text.textContent = contents;
      text.scrollTop = 0;
    } catch {
      if (current === revision) error.hidden = false;
    }
  }
  file.onchange = display;
  credits.ontoggle = display;
}

type IdleState = { count: number; automatic: boolean; seconds: number };
type DiscardState = IdleState & { discarded: number; skipped: number };
type CleanupReply = IdleState | DiscardState;

function cleanupPanel() {
  const panel = document.querySelector<HTMLElement>("#cleanup");
  const status = document.querySelector<HTMLElement>("#cleanup-status");
  const button = document.querySelector<HTMLButtonElement>("#cleanup-discard");
  const notice = document.querySelector<HTMLElement>("#notice");
  if (!panel || !status || !button || !notice) return;
  const root = panel;
  const line = status;
  const actionButton = button;
  const noticeLine = notice;
  actionButton.textContent = t("tabs.cleanup.button");
  let port: chrome.runtime.Port | undefined;
  let busy = false;
  let refreshing = false;
  let pendingInspect = false;
  let disposed = false;
  let generation = 0;
  let refreshTimer: number | undefined;
  let waiting: { action: "inspect" | "discard"; resolve: (value: CleanupReply) => void;
    reject: (error: Error) => void; timer: number } | undefined;

  function dropped() {
    port = undefined;
    if (!waiting) return;
    const pending = waiting;
    clearTimeout(pending.timer);
    waiting = undefined;
    pending.reject(Error("Disconnected"));
  }

  function parseReply(action: "inspect" | "discard", message: unknown): CleanupReply | null {
    if (!message || typeof message !== "object" || Array.isArray(message)) return null;
    const value = message as Record<string, unknown>;
    const count = value.count;
    const automatic = value.automatic;
    const seconds = value.seconds;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 ||
        typeof automatic !== "boolean" || typeof seconds !== "number" ||
        !Number.isInteger(seconds) || seconds < 1) return null;
    const keys = Object.keys(value).sort().join(",");
    if (action === "inspect") {
      if (keys !== "automatic,count,seconds") return null;
      return { count, automatic, seconds };
    }
    const discarded = value.discarded;
    const skipped = value.skipped;
    if (keys !== "automatic,count,discarded,seconds,skipped" ||
        typeof discarded !== "number" || !Number.isInteger(discarded) || discarded < 0 ||
        typeof skipped !== "number" || !Number.isInteger(skipped) || skipped < 0) return null;
    return { count, automatic, seconds, discarded, skipped };
  }

  function channel() {
    if (port) return port;
    const current = port = chrome.runtime.connect({ name: "recommendations" });
    current.onDisconnect.addListener(() => {
      if (port === current) dropped();
    });
    current.onMessage.addListener((message: unknown) => {
      if (port !== current || !waiting) return;
      const pending = waiting;
      clearTimeout(pending.timer);
      waiting = undefined;
      if (message && typeof message === "object" && (message as { error?: unknown }).error === true) {
        pending.reject(Error("Unavailable"));
        return;
      }
      const reply = parseReply(pending.action, message);
      if (!reply) {
        pending.reject(Error("Invalid reply"));
        current.disconnect();
        return;
      }
      pending.resolve(reply);
    });
    return current;
  }

  function request(action: "inspect"): Promise<IdleState>;
  function request(action: "discard"): Promise<DiscardState>;
  function request(action: "inspect" | "discard"): Promise<CleanupReply> {
    let current: chrome.runtime.Port;
    try { current = channel(); } catch { return Promise.reject(Error("Unavailable")); }
    return new Promise<CleanupReply>((resolve, reject) => {
      if (waiting) { reject(Error("Busy")); return; }
      const timer = window.setTimeout(() => {
        if (waiting?.timer !== timer) return;
        waiting = undefined;
        current.disconnect();
        if (port === current) port = undefined;
        reject(Error("Timeout"));
      }, 10000);
      waiting = { action, resolve, reject, timer };
      try { current.postMessage({ action }); }
      catch {
        clearTimeout(timer);
        if (waiting?.timer === timer) waiting = undefined;
        reject(Error("Unavailable"));
      }
    });
  }

  function duration(seconds: number) {
    return seconds % 60 ? seconds + " " + t("unit.secondShort") : seconds / 60 + " " + t("unit.minuteShort");
  }

  function hide() {
    root.hidden = true;
    actionButton.hidden = true;
    line.textContent = "";
  }

  function show(state: IdleState) {
    if (state.count <= 0) { hide(); return; }
    root.hidden = false;
    actionButton.hidden = false;
    actionButton.disabled = busy || refreshing;
    line.textContent = t(state.automatic ? "tabs.cleanup.auto" : "tabs.cleanup.manual", {
      count: state.count, duration: duration(state.seconds)
    });
  }

  function scheduleRefresh() {
    if (disposed || refreshTimer !== undefined) return;
    refreshTimer = window.setTimeout(() => {
      refreshTimer = undefined;
      void refresh();
    }, 150);
  }

  async function refresh() {
    if (disposed) return;
    if (busy || refreshing) { pendingInspect = true; return; }
    refreshing = true;
    if (!root.hidden) actionButton.disabled = true;
    try {
      do {
        pendingInspect = false;
        const current = ++generation;
        try {
          const state = await request("inspect");
          if (disposed || current !== generation) continue;
          if (!busy) show(state);
        } catch {
          if (disposed || current !== generation) continue;
          if (!busy) hide();
          pendingInspect = false;
          break;
        }
      } while (pendingInspect && !disposed && !busy);
    } finally {
      refreshing = false;
      if (!disposed) {
        if (pendingInspect && !busy) {
          pendingInspect = false;
          scheduleRefresh();
        }
        if (!root.hidden) actionButton.disabled = busy;
      }
    }
  }

  function isPrivateContext() {
    // Action popup senders omit window context; hide suggestions in private windows here.
    if (chrome.extension.inIncognitoContext) return Promise.resolve(true);
    return chrome.windows.getCurrent().then(window => window.incognito === true, () => true);
  }

  const localChanged = (changes: Record<string, chrome.storage.StorageChange>) => {
    if (Object.hasOwn(changes, "automatic") || Object.hasOwn(changes, "seconds")) scheduleRefresh();
  };
  const sessionChanged = (changes: Record<string, chrome.storage.StorageChange>) => {
    if (Object.keys(changes).some(key =>
      key === "vaultRoot" || key.startsWith("tab:") || key.startsWith("host:"))) scheduleRefresh();
  };
  const tabChanged = () => scheduleRefresh();
  const tabUpdated = (_id: number, change: chrome.tabs.OnUpdatedInfo) => {
    if (change.url !== undefined || change.status !== undefined || change.audible !== undefined ||
        change.pinned !== undefined || change.discarded !== undefined || change.frozen !== undefined ||
        change.autoDiscardable !== undefined) scheduleRefresh();
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    generation++;
    if (refreshTimer !== undefined) {
      clearTimeout(refreshTimer);
      refreshTimer = undefined;
    }
    chrome.storage.local.onChanged.removeListener(localChanged);
    chrome.storage.session.onChanged.removeListener(sessionChanged);
    chrome.tabs.onCreated.removeListener(tabChanged);
    chrome.tabs.onRemoved.removeListener(tabChanged);
    chrome.tabs.onUpdated.removeListener(tabUpdated);
    chrome.tabs.onActivated.removeListener(tabChanged);
    chrome.tabs.onReplaced.removeListener(tabChanged);
    if (waiting) {
      clearTimeout(waiting.timer);
      const reject = waiting.reject;
      waiting = undefined;
      reject(Error("Closed"));
    }
    port?.disconnect();
    port = undefined;
  }

  async function start() {
    if (await isPrivateContext()) {
      if (!disposed) hide();
      return;
    }
    if (disposed) return;
    chrome.storage.local.onChanged.addListener(localChanged);
    chrome.storage.session.onChanged.addListener(sessionChanged);
    chrome.tabs.onCreated.addListener(tabChanged);
    chrome.tabs.onRemoved.addListener(tabChanged);
    chrome.tabs.onUpdated.addListener(tabUpdated);
    chrome.tabs.onActivated.addListener(tabChanged);
    chrome.tabs.onReplaced.addListener(tabChanged);
    await refresh();
  }

  window.addEventListener("pagehide", dispose, { once: true });
  void start().catch(hide);

  actionButton.onclick = async () => {
    if (busy || refreshing || disposed) return;
    busy = true;
    actionButton.disabled = true;
    noticeLine.textContent = "";
    generation++;
    try {
      const state = await request("discard");
      if (disposed) return;
      noticeLine.textContent = state.skipped > 0
        ? t("tabs.cleanup.partial", { count: state.discarded, skipped: state.skipped })
        : t("tabs.cleanup.done", { count: state.discarded });
      show(state);
    } catch {
      if (disposed) return;
      noticeLine.textContent = t("tabs.cleanup.error");
      pendingInspect = true;
    } finally {
      busy = false;
      if (!disposed) {
        if (pendingInspect && !refreshing) {
          pendingInspect = false;
          void refresh();
        }
        if (!root.hidden) actionButton.disabled = refreshing;
      }
    }
  };
}
