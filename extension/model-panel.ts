import { endpoint } from "./providers.js";
import type { Config } from "./models.js";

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
  let previous: Config;
  function show() {
    const local = ["llama", "ollama"].includes(kind.value);
    base.parentElement!.hidden = !(local || kind.value === "openai");
    key.parentElement!.hidden = local || kind.value === "builtin";
    model.placeholder = kind.value === "builtin" ? "en, ru, de, fr, it, es" : "ID модели";
    base.placeholder = local ? "http://127.0.0.1:11434" : "https://api.openai.com/v1";
  }
  kind.onchange = () => {
    key.value = "";
    model.value = kind.value === "builtin" ? "en" : "";
    base.value = ({ ollama: "http://127.0.0.1:11434", llama: "http://127.0.0.1:8080",
      openai: "https://api.openai.com/v1" } as Record<string, string>)[kind.value] ?? "";
    show();
  };
  function failed() {
    status.textContent = "Проверьте адрес, доступ к сайту API, ключ, модель и список сайтов.";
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
        status.textContent = "Сохранено.";
        request({ action: "get" });
        return;
      }
      previous = msg.config;
      for (const name of ["mode", "kind", "model", "base", "sites"] as const) control(name).value = previous[name];
      control("trigger").value = previous.trigger ?? "manual";
      control("context").value = previous.context ?? "draft";
      control("rules").value = previous.rules ?? "";
      control("domains").value = previous.domains ?? "";
      key.placeholder = msg.hasKey ? "Сохранён · пустое поле оставит прежний ключ для того же API" : "";
      control("forget").checked = false;
      show();
      button.disabled = false;
    });
    port.postMessage(message);
  }
  button.onclick = async () => {
    status.textContent = "";
    if (mode.value === "deny" && !confirm("Разрешить запросы на всех сайтах, кроме перечисленных?")) return;
    const config = { kind: kind.value, mode: mode.value, model: model.value.trim(), key: key.value.trim(),
      trigger: control("trigger").value, context: control("context").value,
      rules: control("rules").value, domains: control("domains").value,
      sites: sites.value, base: base.value.trim() };
    button.disabled = true;
    try {
      if (config.mode !== "off" && config.kind !== "builtin") {
        const url = endpoint(config);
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
  const complete = panel.querySelector<HTMLButtonElement>("#ai-complete")!;
  const preview = panel.querySelector<HTMLButtonElement>("#ai-preview")!;
  const send = panel.querySelector<HTMLButtonElement>("#ai-send")!;
  const cancel = panel.querySelector<HTMLButtonElement>("#ai-cancel")!;
  const status = panel.querySelector("p")!;
  const body = panel.querySelector("pre")!;
  let port: chrome.runtime.Port | undefined;
  let session: Session | undefined;
  let timer: number;
  function reset(message = "", text = "") {
    clearTimeout(timer);
    session?.destroy();
    session = undefined;
    port?.disconnect();
    port = undefined;
    complete.disabled = preview.disabled = false;
    send.hidden = cancel.hidden = true;
    body.textContent = text;
    status.textContent = message;
  }
  cancel.onclick = () => reset();
  preview.onclick = () => start(false);
  complete.onclick = () => start(true);
  function start(completion: boolean) {
    reset("Проверяем доступ…");
    complete.disabled = preview.disabled = true;
    cancel.hidden = false;
    const channel = port = chrome.runtime.connect({ name: "models" });
    function failed() {
      if (port === channel) reset("Запрос недоступен. Проверьте режим, сайт, поле, модель и доступ к API.");
    }
    timer = window.setTimeout(failed, 60000);
    channel.onDisconnect.addListener(failed);
    channel.onMessage.addListener(async msg => {
      if (channel !== port) return;
      if (msg.error) return failed();
      if (msg.delivered) {
        reset();
        return window.close();
      }
      if (typeof msg.result === "string") return reset(msg.result ? "Ответ модели" : "Пустой ответ модели", msg.result);
      if (msg.prompt) {
        try {
          const result = await session!.prompt(msg.prompt);
          if (port !== channel) return;
          if (completion) channel.postMessage({ action: "result", result });
          else reset("Ответ Chrome", result);
        } catch { failed(); }
        return;
      }
      body.textContent = msg.text;
      status.textContent = msg.host + " → " + msg.target + " · " + msg.model +
        (msg.masked ? " · Возможный секрет скрыт до конца раздела." : "") + " Проверьте текст перед отправкой.";
      if (msg.preparing) {
        status.textContent += " Подготавливаем модель Chrome…";
        return;
      }
      if (msg.builtin) {
        const api = (globalThis as { LanguageModel?: LanguageModel }).LanguageModel;
        const languages = [{ type: "text", languages: [msg.model] }];
        const options = { expectedInputs: languages, expectedOutputs: languages };
        try {
          if (!api || await api.availability(options) !== "available") {
            if (channel === port) reset("Встроенная модель Chrome недоступна для этого языка или устройства.");
            return;
          }
          if (port !== channel) return;
          const created = await api.create(options);
          if (port !== channel) return created.destroy();
          session = created;
        } catch { return failed(); }
      }
      send.hidden = false;
    });
    channel.postMessage({ action: "preview", completion });
  };
  send.onclick = () => {
    send.hidden = true;
    status.textContent = "Ожидаем ответ…";
    port?.postMessage({ action: "send" });
  };
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes.vaultRoot) reset();
  });
}
