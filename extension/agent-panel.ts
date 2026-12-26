import { t } from "./messages.js";

type PromptSession = { prompt(text: string): Promise<string>; destroy(): void };
type LanguageModelApi = {
  availability(options: object): Promise<string>;
  create(options: object): Promise<PromptSession>;
};

type PlanTarget = { title: string; host: string };

function languageModel() {
  return (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
}

function builtinOptions(language: string) {
  const languages = [{ type: "text", languages: [language] }];
  return { expectedInputs: languages, expectedOutputs: languages };
}

function planTarget(value: unknown): PlanTarget | undefined {
  if (!value || typeof value !== "object") return undefined;
  const target = value as Record<string, unknown>;
  if (typeof target.title !== "string" || typeof target.host !== "string") return undefined;
  return { title: target.title, host: target.host };
}

export function agentPanel(panel: HTMLElement) {
  const summary = panel.querySelector<HTMLElement>("summary")!;
  const label = panel.querySelector<HTMLElement>("#agent-label")!;
  const input = panel.querySelector<HTMLInputElement>("#agent-request")!;
  const preview = panel.querySelector<HTMLButtonElement>("#agent-preview")!;
  const status = panel.querySelector<HTMLElement>("#agent-status")!;
  const body = panel.querySelector<HTMLElement>("#agent-preview-text")!;
  const planBox = panel.querySelector<HTMLElement>("#agent-plan")!;
  const send = panel.querySelector<HTMLButtonElement>("#agent-send")!;
  const run = panel.querySelector<HTMLButtonElement>("#agent-run")!;
  const cancel = panel.querySelector<HTMLButtonElement>("#agent-cancel")!;
  summary.textContent = t("agent.title");
  label.textContent = t("agent.label");
  preview.textContent = t("agent.preview");
  send.textContent = t("agent.send");
  run.textContent = t("agent.run");
  cancel.textContent = t("agent.cancel");

  let port: chrome.runtime.Port | undefined;
  let session: PromptSession | undefined;
  let timer: number | undefined;
  let builtin = false;
  let builtinModel = "";

  function stopTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function clear() {
    stopTimer();
    session?.destroy();
    session = undefined;
    const channel = port;
    port = undefined;
    builtin = false;
    builtinModel = "";
    channel?.disconnect();
    planBox.replaceChildren();
    planBox.hidden = true;
    body.textContent = "";
    send.hidden = run.hidden = cancel.hidden = true;
    preview.disabled = false;
    status.textContent = "";
    status.dataset.state = "";
  }

  function focusNode(node: HTMLElement) {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }

  function finish(message: string, state: "ok" | "error" | "" = "error") {
    clear();
    status.textContent = message;
    status.dataset.state = state;
    focusNode(status);
  }

  function fail(message = t("agent.reason.failed")) {
    finish(message, "error");
  }

  function reasonMessage(reason: unknown) {
    switch (reason) {
      case "locked": return t("inline.locked");
      case "denied": return t("inline.denied");
      case "page": return t("mode.page");
      case "request": return t("agent.reason.request");
      case "key": return t("agent.reason.key");
      case "invalid": return t("agent.reason.invalid");
      case "none": return t("agent.reason.none");
      case "noMatch": return t("agent.reason.noMatch");
      case "ambiguous": return t("agent.reason.ambiguous");
      case "tooMany": return t("agent.reason.tooMany");
      case "pinned": return t("agent.reason.pinned");
      case "unsupported": return t("agent.reason.unsupported");
      case "stale": return t("agent.reason.stale");
      case "action": return t("agent.reason.action");
      default: return t("agent.reason.failed");
    }
  }

  function limitMessage(limit: unknown) {
    if (typeof limit !== "string" || !["minute", "daily", "budget", "unknown"].includes(limit)) {
      return t("agent.reason.failed");
    }
    return t("models.limit." + limit);
  }

  function renderPlan(plan: unknown) {
    if (!plan || typeof plan !== "object") return false;
    const value = plan as Record<string, unknown>;
    planBox.replaceChildren();
    const heading = document.createElement("strong");
    const warning = () => {
      const line = document.createElement("p");
      line.className = "agent-warning";
      line.textContent = t("agent.warn.close");
      planBox.append(line);
    };
    if (value.action === "open_tab" && typeof value.url === "string" && typeof value.host === "string") {
      heading.textContent = t("agent.plan.open", { url: value.url, host: value.host });
    } else if (value.action === "close_active_tab") {
      const target = planTarget(value.target);
      if (!target) return false;
      heading.textContent = t("agent.plan.closeActive", { title: target.title, host: target.host });
      planBox.append(heading);
      warning();
      planBox.hidden = false;
      return true;
    } else if (value.action === "close_tabs" && Array.isArray(value.targets) && value.targets.length > 0) {
      const targets = value.targets.map(planTarget);
      if (targets.some(target => !target)) return false;
      heading.textContent = t("agent.plan.closeTabs", { count: targets.length });
      const list = document.createElement("ul");
      for (const target of targets) {
        const item = document.createElement("li");
        item.textContent = target!.title + " · " + target!.host;
        list.append(item);
      }
      planBox.append(heading, list);
      warning();
      planBox.hidden = false;
      return true;
    } else if (value.action === "switch_tab") {
      const target = planTarget(value.target);
      if (!target) return false;
      heading.textContent = t("agent.plan.switch", { title: target.title, host: target.host });
      planBox.append(heading);
      if (value.noop === true) {
        const note = document.createElement("p");
        note.textContent = t("agent.plan.noop");
        planBox.append(note);
      }
      planBox.hidden = false;
      return true;
    } else {
      return false;
    }
    planBox.prepend(heading);
    planBox.hidden = false;
    return true;
  }

  function formatDone(done: unknown) {
    if (!done || typeof done !== "object") return t("agent.reason.failed");
    const value = done as Record<string, unknown>;
    if (value.action === "open_tab" && typeof value.url === "string") {
      return t("agent.done.open", { url: value.url });
    }
    if (value.action === "close_active_tab" && typeof value.title === "string" && typeof value.host === "string") {
      return t("agent.done.closeActive", { title: value.title, host: value.host });
    }
    if (value.action === "close_tabs" && typeof value.count === "number" && Number.isInteger(value.count) && value.count > 0) {
      return t("agent.done.closeTabs", { count: value.count });
    }
    if (value.action === "switch_tab" && typeof value.title === "string" && typeof value.host === "string") {
      return t(value.noop === true ? "agent.done.noop" : "agent.done.switch", { title: value.title, host: value.host });
    }
    return t("agent.reason.failed");
  }

  function startPreview() {
    if (preview.disabled) return;
    clear();
    const channel = port = chrome.runtime.connect({ name: "agent" });
    preview.disabled = true;
    cancel.hidden = false;
    status.textContent = t("models.popup.checking");
    status.dataset.state = "";
    timer = window.setTimeout(() => {
      if (port === channel) fail();
    }, 60000);
    channel.onDisconnect.addListener(() => {
      if (port === channel) fail();
    });
    channel.onMessage.addListener(msg => {
      if (port !== channel) return;
      void handleMessage(msg, channel);
    });
    channel.postMessage({ action: "preview", request: input.value });
  }

  async function handleMessage(msg: Record<string, unknown>, channel: chrome.runtime.Port) {
    if (msg.preview && typeof msg.preview === "object") {
      const value = msg.preview as Record<string, unknown>;
      if (typeof value.text !== "string" || typeof value.host !== "string" ||
          typeof value.target !== "string" || typeof value.model !== "string") {
        return fail();
      }
      body.textContent = value.text;
      status.textContent = t(value.masked === true ? "models.preview.masked" : "models.preview", {
        host: value.host, target: value.target, model: value.model
      });
      status.dataset.state = "";
      cancel.hidden = false;
      builtin = value.builtin === true;
      builtinModel = value.model;
      if (builtin) {
        let available = false;
        try {
          const api = languageModel();
          available = !!api && await api.availability(builtinOptions(builtinModel)) === "available";
        } catch {
          available = false;
        }
        if (port !== channel) return;
        if (!available) return finish(t("models.chrome.unavailable"), "error");
      }
      send.hidden = false;
      focusNode(send);
      return;
    }
    if (typeof msg.prompt === "string") {
      if (!builtin || !session) return fail();
      const active = session;
      let output: string;
      try {
        output = await active.prompt(msg.prompt);
      } catch {
        if (port === channel) fail();
        return;
      }
      if (session === active) {
        active.destroy();
        session = undefined;
      }
      if (port !== channel) return;
      if (typeof output !== "string") return finish(t("agent.reason.invalid"), "error");
      channel.postMessage({ action: "result", result: output });
      return;
    }
    if (msg.plan && typeof msg.plan === "object") {
      if (!renderPlan(msg.plan)) return fail();
      stopTimer();
      session?.destroy();
      session = undefined;
      send.hidden = true;
      cancel.hidden = false;
      status.textContent = t("agent.plan.ready");
      status.dataset.state = "ok";
      run.hidden = false;
      focusNode(run);
      return;
    }
    if (msg.none === true) return finish(t("agent.reason.none"), "ok");
    if (msg.done !== undefined) return finish(formatDone(msg.done), "ok");
    if (msg.limit !== undefined) return finish(limitMessage(msg.limit), "error");
    if (msg.reason !== undefined) return finish(reasonMessage(msg.reason), "error");
    if (msg.error) return fail();
    fail();
  }

  preview.onclick = () => startPreview();
  send.onclick = async () => {
    const channel = port;
    if (!channel) return;
    send.hidden = true;
    cancel.hidden = false;
    status.textContent = t("models.sending");
    status.dataset.state = "";
    focusNode(status);
    if (builtin) {
      const api = languageModel();
      if (!api) return finish(t("models.chrome.unavailable"), "error");
      let available = false;
      try {
        available = await api.availability(builtinOptions(builtinModel)) === "available";
      } catch {
        available = false;
      }
      if (port !== channel) return;
      if (!available) return finish(t("models.chrome.unavailable"), "error");
      let created: PromptSession;
      try {
        created = await api.create(builtinOptions(builtinModel));
      } catch {
        if (port === channel) fail();
        return;
      }
      if (port !== channel) {
        created.destroy();
        return;
      }
      session = created;
    }
    channel.postMessage({ action: "send" });
  };
  run.onclick = () => {
    const channel = port;
    if (!channel || run.hidden) return;
    run.hidden = true;
    cancel.hidden = false;
    status.textContent = t("agent.running");
    status.dataset.state = "";
    focusNode(status);
    channel.postMessage({ action: "run" });
  };
  cancel.onclick = () => {
    clear();
    input.focus();
  };

  function leave() {
    const active = !!port || !!session || !send.hidden || !run.hidden;
    if (!active) return false;
    clear();
    input.focus();
    return true;
  }

  panel.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (leave()) event.preventDefault();
      return;
    }
    if (event.key === "Enter" && event.target === input && !event.isComposing) {
      if (preview.disabled) return;
      event.preventDefault();
      startPreview();
    }
  });
  input.addEventListener("input", () => {
    if (port || session) clear();
  });
  chrome.storage.session.onChanged.addListener(changes => {
    if (!changes.vaultRoot) return;
    const active = !!port || !!session || !send.hidden || !run.hidden || !cancel.hidden;
    if (!active) return;
    const locked = !changes.vaultRoot.newValue;
    clear();
    if (locked) {
      status.textContent = t("inline.locked");
      status.dataset.state = "error";
      focusNode(status);
    }
  });
  window.addEventListener("pagehide", () => clear());
}
