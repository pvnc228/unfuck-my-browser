import { presets } from "./presets.js";
import { exportPack, maxPackBytes, mergePack, PackError, parsePack, type MergeResult } from "./packs.js";
import { endpoint, routerBase, routerPrices } from "./providers.js";
import type { Config } from "./models.js";
import { numberError, t } from "./messages.js";

export function modelSettings(panel: HTMLElement) {
  const control = (name: string) => panel.querySelector<HTMLInputElement>("#ai-" + name)!;
  const status = control("status");
  const button = control("save");
  const kind = control("kind");
  const key = control("key");
  const base = control("base");
  const model = control("model");
  const mode = control("mode");
  const sites = control("sites");
  const auto = control("auto");
  const trigger = control("trigger");
  const domains = control("domains");
  const presetList = control("presets");
  const disablePresets = control("disable-presets");
  const packFile = panel.querySelector<HTMLInputElement>("#pack-file")!;
  const packExport = panel.querySelector<HTMLButtonElement>("#pack-export")!;
  const packStatus = panel.querySelector<HTMLParagraphElement>("#pack-status")!;
  const packPreview = panel.querySelector<HTMLDivElement>("#pack-preview")!;
  const packHeading = panel.querySelector<HTMLHeadingElement>("#pack-preview-title")!;
  const packRules = panel.querySelector<HTMLUListElement>("#pack-rules")!;
  const packReplaced = panel.querySelector<HTMLUListElement>("#pack-replaced")!;
  const packResult = panel.querySelector<HTMLTextAreaElement>("#pack-result")!;
  const packApply = panel.querySelector<HTMLButtonElement>("#pack-apply")!;
  const packCancel = panel.querySelector<HTMLButtonElement>("#pack-cancel")!;
  let preview: MergeResult | undefined;
  let generation = 0;
  function discardPreview() {
    generation++;
    preview = undefined;
    packPreview.hidden = true;
    packRules.replaceChildren();
    packReplaced.replaceChildren();
    packResult.value = "";
  }
  for (const field of [domains, presetList, disablePresets]) field.addEventListener("input", discardPreview);
  packFile.onchange = async () => {
    const file = packFile.files?.[0];
    packFile.value = "";
    if (!file) return;
    discardPreview();
    packStatus.textContent = "";
    const id = generation;
    if (file.size > maxPackBytes) {
      packStatus.textContent = t("packs.importError");
      return;
    }
    try {
      const text = await file.text();
      if (id !== generation || !panel.isConnected) return;
      let pack: ReturnType<typeof parsePack>;
      try { pack = parsePack(text); }
      catch {
        packStatus.textContent = t("packs.importError");
        return;
      }
      let merged: MergeResult;
      try { merged = mergePack(pack, domains.value, presetList.value, disablePresets.checked); }
      catch (error) {
        const key = error instanceof PackError && error.reason === "rules" ? "packs.invalidRules" :
          error instanceof PackError && error.reason === "limit" ? "packs.limit" : "packs.importError";
        packStatus.textContent = t(key);
        return;
      }
      preview = merged;
      for (const rule of merged.rules) {
        const item = document.createElement("li");
        item.textContent = rule.present ? t("packs.present", { rule: rule.line }) : rule.line;
        packRules.append(item);
      }
      for (const entry of merged.replaced) {
        for (const preset of entry.lines) {
          const item = document.createElement("li");
          item.textContent = t("packs.replacePreset", { host: entry.host, preset });
          packReplaced.append(item);
        }
      }
      packResult.value = merged.domains;
      packPreview.hidden = false;
      packHeading.focus();
    } catch {
      if (id === generation && panel.isConnected) packStatus.textContent = t("packs.importError");
    }
  };
  packCancel.onclick = () => {
    discardPreview();
    packFile.focus();
  };
  packApply.onclick = () => {
    if (!preview) return;
    domains.value = preview.domains;
    // Treat Apply like a manual edit so the auto-send opt-in is cleared before saving.
    domains.dispatchEvent(new Event("input", { bubbles: true }));
    packStatus.textContent = t("packs.applied");
    if (button.disabled) domains.focus();
    else button.focus();
  };
  packExport.onclick = () => {
    packStatus.textContent = "";
    try {
      const file = exportPack(domains.value);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([file], { type: "application/json" }));
      link.download = "umb-site-rules.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (error) {
      const key = error instanceof PackError && error.reason === "duplicate" ? "packs.exportDuplicate" :
        error instanceof PackError && error.reason === "size" ? "packs.exportSize" : "packs.exportError";
      packStatus.textContent = t(key);
    }
  };
  function updateAuto() {
    auto.parentElement!.hidden = kind.value === "builtin" || trigger.value === "manual";
    auto.disabled = mode.value !== "allow" || !sites.value.trim();
  }
  panel.addEventListener("input", event => {
    // Choosing a pack file is not a model-setting edit; only a manual change clears consent.
    if (event.target !== auto && event.target !== packFile) auto.checked = false;
    updateAuto();
  });
  control("reset-presets").onclick = () => {
    control("presets").value = presets;
    control("disable-presets").checked = false;
    auto.checked = false;
    discardPreview();
  };
  let previous: Config;
  const fields = ["minute", "daily", "budget", "inputRate", "cacheRate", "outputRate", "ceiling"] as const;
  const scale = (name: string) => ["budget", "inputRate", "cacheRate", "outputRate"].includes(name) ? 1e6 : 1;
  const lookup = control("import");
  function resetQuote() {
    for (const name of ["inputRate", "cacheRate", "outputRate", "ceiling"]) control(name).value = "";
    show();
  }
  base.oninput = model.oninput = resetQuote;
  lookup.onclick = async () => {
    const id = model.value.trim();
    if (kind.value !== "openai" || base.value.trim() !== routerBase || !id) return;
    lookup.disabled = true;
    try {
      if (!await chrome.permissions.request({ origins: [new URL(routerBase).origin + "/*"] })) throw Error();
      const quote = await routerPrices(id);
      if (base.value.trim() !== routerBase || model.value.trim() !== id || kind.value !== "openai") return;
      for (const name of ["inputRate", "cacheRate", "outputRate", "ceiling"] as const) {
        if (!control(name).value && quote[name] !== undefined) control(name).value = String(quote[name]);
      }
      status.textContent = t("models.quote.check");
    } catch { status.textContent = t("models.quote.error"); }
    finally { lookup.disabled = false; }
  };
  function show() {
    const local = ["llama", "ollama"].includes(kind.value);
    control("prices").hidden = local || kind.value === "builtin";
    lookup.hidden = kind.value !== "openai" || base.value.trim() !== routerBase;
    base.parentElement!.hidden = !(local || kind.value === "openai");
    key.parentElement!.hidden = local || kind.value === "builtin";
    model.placeholder = kind.value === "builtin" ? "en, ru, de, fr, it, es" : t("models.modelId");
    base.placeholder = local ? "http://127.0.0.1:11434" : "https://api.openai.com/v1";
  }
  kind.onchange = () => {
    key.value = "";
    model.value = kind.value === "builtin" ? "en" : "";
    base.value = ({ ollama: "http://127.0.0.1:11434", llama: "http://127.0.0.1:8080",
      openai: "https://api.openai.com/v1" } as Record<string, string>)[kind.value] ?? "";
    resetQuote();
  };
  function failed() {
    status.textContent = t("models.validation");
    button.disabled = !previous;
  }
  function request(message: object) {
    const port = chrome.runtime.connect({ name: "models" });
    port.onDisconnect.addListener(failed);
    port.onMessage.addListener(msg => {
      port.disconnect();
      if (msg.error) return failed();
      if (msg.saved) {
        key.value = "";
        status.textContent = t("models.saved");
        packStatus.textContent = "";
        request({ action: "get" });
        return;
      }
      previous = msg.config;
      for (const name of fields) {
        const value = previous[name];
        control(name).value = value === undefined ? "" : String(value / scale(name));
      }
      const totals = msg.totals;
      control("totals").textContent = t("models.totals", {
        day: totals.day, week: totals.week, month: totals.month, spent: totals.spent / 1e6,
        held: totals.held / 1e6, unknown: totals.unknown
      });
      for (const name of ["mode", "kind", "model", "base", "sites"] as const) control(name).value = previous[name];
      trigger.value = previous.kind === "builtin" || previous.apiAuto ? previous.trigger ?? "manual" : "manual";
      auto.checked = previous.apiAuto === true;
      updateAuto();
      const selected = (name: string) => panel.querySelector<HTMLOptionElement>("#ai-" + name + " option:checked")!.text;
      control("effective").textContent = previous.mode === "off" ? selected("mode") :
        [selected("trigger"), previous.kind === "builtin" ? "Chrome" : endpoint(previous).href,
          previous.model, selected("mode"), previous.sites].join(" · ");
      control("context").value = previous.context ?? "draft";
      control("presets").value = previous.presets ?? presets;
      control("disable-presets").checked = previous.disablePresets === true;
      control("rules").value = previous.rules ?? "";
      control("domains").value = previous.domains ?? "";
      discardPreview();
      key.placeholder = msg.hasKey ? t("models.keySaved") : "";
      control("forget").checked = false;
      show();
      button.disabled = false;
    });
    port.postMessage(message);
  }
  button.onclick = async () => {
    status.textContent = "";
    if (mode.value === "deny" && !confirm(t("models.allowConfirm"))) return;
    const config: Config = { kind: kind.value, mode: mode.value, model: model.value.trim(), key: key.value.trim(),
      trigger: trigger.value, apiAuto: auto.checked, context: control("context").value,
      presets: control("presets").value, disablePresets: control("disable-presets").checked,
      rules: control("rules").value, domains: control("domains").value,
      sites: sites.value, base: base.value.trim() };
    button.disabled = true;
    try {
      for (const name of fields) {
        const input = control(name);
        const value = Math.round(input.valueAsNumber * scale(name));
        if (!input.validity.valid || (input.value && value / scale(name) !== input.valueAsNumber)) {
          status.textContent = numberError(input);
          button.disabled = false;
          input.focus();
          return;
        }
        if (input.value) config[name] = value;
      }
      if (config.mode !== "off" && config.kind !== "builtin") {
        const url = endpoint(config);
        if (config.apiAuto && !confirm([auto.parentElement!.innerText, url.href, config.model, config.sites,
            panel.querySelector("#ai-context option:checked")!.textContent].join("\n"))) {
          button.disabled = false;
          return;
        }
        if (!await chrome.permissions.request({ origins: [url.protocol + "//" + url.hostname + "/*"] })) throw Error();
      }
      request({ action: "save", config, keep: !config.key && !control("forget").checked });
    } catch { failed(); }
  };
  request({ action: "get" });
}

type Session = { prompt(text: string): Promise<string>; destroy(): void };
type LanguageModel = { availability(options: object): Promise<string>; create(options: object): Promise<Session> };

export function modelPopup(panel: HTMLElement) {
  const summary = panel.querySelector<HTMLElement>("#site-mode")!;
  let query: chrome.runtime.Port | undefined;
  function refresh() {
    query?.disconnect();
    summary.textContent = "";
    const channel = query = chrome.runtime.connect({ name: "models" });
    channel.onMessage.addListener(msg => {
      if (channel !== query) return;
      if (msg.changed) return refresh();
      summary.textContent = msg.reason === "locked" ? t("mode.locked") :
        msg.mode ? (msg.builtin ? "Chrome · " : "") + t("mode." + msg.mode) : t("mode.page");
    });
    channel.onDisconnect.addListener(() => {
      if (query === channel) summary.textContent = t("mode.page");
    });
    channel.postMessage({ action: "mode" });
  }
  refresh();
  chrome.permissions.onRemoved.addListener(refresh);
  chrome.permissions.onAdded.addListener(refresh);
  chrome.tabs.onActivated.addListener(refresh);
  chrome.tabs.onUpdated.addListener((_, change, tab) => {
    if (tab.active && (change.url || change.status)) refresh();
  });
  const complete = panel.querySelector<HTMLButtonElement>("#ai-complete")!;
  const preview = panel.querySelector<HTMLButtonElement>("#ai-preview")!;
  const send = panel.querySelector<HTMLButtonElement>("#ai-send")!;
  const cancel = panel.querySelector<HTMLButtonElement>("#ai-cancel")!;
  const status = panel.querySelector("p")!;
  status.tabIndex = -1;
  const body = panel.querySelector("pre")!;
  let port: chrome.runtime.Port | undefined;
  let session: Session | undefined;
  let timer: number;
  let opener = preview;
  function reset(message = "", text = "") {
    clearTimeout(timer);
    session?.destroy();
    session = undefined;
    const stale = port;
    port = undefined;
    stale?.disconnect();
    complete.disabled = preview.disabled = false;
    send.hidden = cancel.hidden = true;
    body.textContent = text;
    status.textContent = message;
    if (message) status.scrollIntoView({ block: "nearest" });
  }
  function focusOpener() {
    if (opener.isConnected && !opener.disabled) opener.focus({ preventScroll: true });
    else status.focus({ preventScroll: true });
  }
  function focusRecovered() {
    if (document.activeElement === document.body) focusOpener();
  }
  function finish(message = "", text = "") {
    reset(message, text);
    focusRecovered();
  }
  cancel.onclick = () => {
    reset();
    focusOpener();
  };
  preview.onclick = () => start(false);
  complete.onclick = () => start(true);
  function start(completion: boolean) {
    opener = completion ? complete : preview;
    reset(t("models.popup.checking"));
    complete.disabled = preview.disabled = true;
    cancel.hidden = false;
    const channel = port = chrome.runtime.connect({ name: "models" });
    function failed() {
      if (port === channel) finish(t("models.popup.error"));
    }
    timer = window.setTimeout(failed, 60000);
    channel.onDisconnect.addListener(failed);
    channel.onMessage.addListener(async msg => {
      if (channel !== port) return;
      if (msg.reason) return finish(t("inline." + msg.reason));
      if (msg.limit) {
        const reasons: Record<string, string> = {
          minute: t("models.limit.minute"), daily: t("models.limit.daily"),
          budget: t("models.limit.budget"), unknown: t("models.limit.unknown")
        };
        return finish(reasons[msg.limit]);
      }
      if (msg.error) return failed();
      if (msg.delivered) {
        reset();
        return window.close();
      }
      if (typeof msg.result === "string") return finish(msg.result ? t("models.response") : t("models.response.empty"), msg.result);
      if (msg.prompt) {
        try {
          const result = await session!.prompt(msg.prompt);
          if (port !== channel) return;
          if (completion) channel.postMessage({ action: "result", result });
          else finish(t("models.response.chrome"), result);
        } catch { failed(); }
        return;
      }
      body.textContent = msg.text;
      status.textContent = msg.masked
        ? t("models.preview.masked", { host: msg.host, target: msg.target, model: msg.model })
        : t("models.preview", { host: msg.host, target: msg.target, model: msg.model });
      if (msg.preparing) {
        status.textContent += " " + t("models.preparing");
        return;
      }
      if (msg.builtin) {
        const api = (globalThis as { LanguageModel?: LanguageModel }).LanguageModel;
        const languages = [{ type: "text", languages: [msg.model] }];
        const options = { expectedInputs: languages, expectedOutputs: languages };
        try {
          if (!api || await api.availability(options) !== "available") {
            if (channel === port) finish(t("models.chrome.unavailable"));
            return;
          }
          if (port !== channel) return;
          const created = await api.create(options);
          if (port !== channel) return created.destroy();
          session = created;
        } catch { return failed(); }
      }
      send.hidden = false;
      send.scrollIntoView({ block: "nearest" });
      send.focus({ preventScroll: true });
    });
    channel.postMessage({ action: "preview", completion });
  };
  send.onclick = () => {
    send.hidden = true;
    status.textContent = t("models.sending");
    port?.postMessage({ action: "send" });
  };
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes.vaultRoot) { reset(); refresh(); }
  });
}
