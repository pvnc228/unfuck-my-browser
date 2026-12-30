import { modelSettings } from "./model-panel.js";
import type { Command, Dictionary } from "./dictionary.js";
import { encode, random } from "./crypto.js";
import { sessionPanel } from "./session-panel.js";
import { t } from "./messages.js";

type Result = { data?: Dictionary; error?: boolean; file?: string; mode: string; unlocked: boolean; idle: number };

function request(message: object) {
  return new Promise<Result>((resolve, reject) => {
    const port = chrome.runtime.connect({ name: "vault" });
    port.onDisconnect.addListener(() => reject(Error("Disconnected")));
    port.onMessage.addListener(result => {
      port.disconnect();
      if (result.error) reject(Error("Unavailable"));
      else resolve(result);
    });
    port.postMessage(message);
  });
}

export function vaultPanel(popup: boolean, ready: () => void) {
  const panel = document.createElement("section");
  panel.id = "vault";
  const heading = document.createElement("h2");
  const notice = document.createElement("p");
  notice.role = "status";
  const controls = document.createElement("div");
  const sessions = document.createElement("div");
  const words = document.createElement("section");
  words.id = "dictionary";
  const models = document.createElement("section");
  models.id = "models";
  sessions.id = "sessions";
  panel.append(heading, notice, controls, models, words, sessions);
  document.querySelector(popup ? "#model-popup" : "#diagnostics")!.before(panel);
  let generation = 0;
  let focusAfterAction = false;
  function failed() {
    notice.textContent = t("vault.error");
  }

  async function render() {
    const version = ++generation;
    controls.replaceChildren();
    sessions.replaceChildren();
    sessions.hidden = words.hidden = models.hidden = true;
    words.replaceChildren();
    models.replaceChildren();
    notice.textContent = "";
    const state = await request({ action: "status" });
    const { captureFailed } = await chrome.storage.session.get("captureFailed");
    if (version !== generation) return;
    if (captureFailed) notice.textContent = t("vault.captureFailed");
    const none = state.mode === "none";
    const windows = state.mode === "windows";
    heading.textContent = t("vault.title") + " · " +
      (none ? t("vault.none") : state.unlocked ? t("vault.open") : t("vault.closed"));
    function hint(text: string) {
      const p = document.createElement("p");
      p.textContent = text;
      controls.append(p);
    }
    function field(id: string, label: string, type = "password") {
      const line = document.createElement("label");
      const input = document.createElement("input");
      input.type = type;
      input.id = "vault-" + id;
      input.autocomplete = "off";
      line.append(label + " ", input);
      controls.append(line);
      return input;
    }
    function button(action: string, text: string, args: () => object | Promise<object> = () => ({})) {
      const b = document.createElement("button");
      b.textContent = text;
      b.id = "vault-" + action;
      controls.append(b);
      b.onclick = async () => {
        notice.textContent = "";
        b.disabled = true;
        try {
          const message = { action, ...await args() };
          if (version !== generation) return;
          focusAfterAction = true;
          const result = await request(message);
          if (result.file) {
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([result.file], { type: "application/octet-stream" }));
            link.download = "umb-backup.umb";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
          }
          if (version === generation) await render();
        } catch {
          focusAfterAction = false;
          if (!notice.textContent) failed();
          notice.scrollIntoView({ block: "nearest" });
        } finally {
          b.disabled = false;
          if (b.isConnected) b.focus({ preventScroll: true });
        }
      };
    }
    if (state.unlocked) button("lock", t("vault.lock"));
    if (popup) {
      if (!state.unlocked) {
        const open = document.createElement("button");
        open.id = "open-vault";
        open.textContent = t(none ? "vault.setup" : "vault.unlock");
        open.onclick = () => chrome.tabs.create({ url: "options.html#vault" });
        controls.append(open);
      }
      if (focusAfterAction) controls.querySelector("button")?.focus();
      focusAfterAction = false;
      return;
    }
    if (none) {
      hint(t("vault.setup.hint"));
      const mode = document.createElement("select");
      mode.id = "vault-mode";
      mode.setAttribute("aria-label", t("vault.mode.label"));
      mode.add(new Option(t("vault.mode.password"), "password"));
      mode.add(new Option(t("vault.mode.windows"), "windows"));
      controls.append(mode);
      const password = field("password", t("vault.password.label"));
      mode.onchange = () => { password.disabled = mode.value === "windows"; };
      const recovery = encode(random());
      hint(t("vault.recovery.hint"));
      const code = document.createElement("strong");
      code.id = "vault-key";
      code.textContent = recovery;
      controls.append(code);
      const saved = field("saved", t("vault.saved.label"), "checkbox");
      async function credentials() {
        if (!saved.checked) {
          notice.textContent = t("vault.recovery.confirm");
          throw Error("Key not confirmed");
        }
        if (mode.value === "windows" &&
          !await chrome.permissions.request({ permissions: ["nativeMessaging"] })) throw Error("Permission denied");
        return { mode: mode.value, password: password.value, recovery };
      }
      button("setup", t("vault.setup"), credentials);
      hint(t("vault.restore.hint"));
      const file = field("file", t("vault.file.label"), "file");
      const backup = field("backup", t("vault.backupPassword.label"));
      button("import", t("vault.import"), async () => {
        const selected = file.files?.[0];
        if (!selected || selected.size > 32000000) throw Error("Invalid file");
        return { ...await credentials(), file: await selected.text(), backup: backup.value };
      });
    } else if (!state.unlocked) {
      hint(t("vault.locked.dictionary"));
      hint(t("vault.locked.capture"));
      const password = field("password", windows ? t("vault.password.recover") : t("vault.password.unlockOrRecover"));
      button("unlock", windows ? t("vault.unlock.windows") : t("vault.unlock"), async () => {
        if (windows && !await chrome.permissions.request({ permissions: ["nativeMessaging"] })) {
          throw Error("Permission denied");
        }
        return { password: password.value };
      });
      const recovery = field("recovery", t("vault.recovery.label"));
      button("recover", t("vault.recover"), () =>
        ({ recovery: recovery.value.trim(), password: password.value }));
    } else {
      hint(t("vault.autoLock") + (windows ? " " + t("vault.windowsAuto") : ""));
      const idle = field("seconds", t("vault.idle.label"), "number");
      idle.value = String(state.idle);
      button("idle", t("vault.idle.save"), () => ({ idle: idle.valueAsNumber }));
      const backup = field("backup", t("vault.backup.separate"));
      hint(t("vault.backup.contents"));
      button("export", t("vault.export"), () => ({ backup: backup.value }));
      sessions.hidden = words.hidden = models.hidden = false;
      models.append(document.querySelector<HTMLTemplateElement>("#model-settings")!.content.cloneNode(true));
      modelSettings(models);
      sessionPanel(sessions);
      void dictionaryPanel(words, () => version === generation);
    }
    ready();
    if (focusAfterAction) {
      focusAfterAction = false;
      controls.querySelector<HTMLElement>("input, button, select")?.focus();
    }
  }
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes.vaultRoot) void render().catch(failed);
    const captureFailed = changes.captureFailed;
    if (!captureFailed) return;
    if (captureFailed.newValue) notice.textContent = t("vault.captureFailed");
    else if (notice.textContent === t("vault.captureFailed")) notice.textContent = "";
  });
  void render().catch(failed);
}

async function dictionaryPanel(panel: HTMLElement, current: () => boolean) {
  const title = document.createElement("h2");
  title.textContent = t("dictionary.title");
  const hint = document.createElement("p");
  hint.textContent = t("dictionary.hint");
  const status = document.createElement("p");
  status.role = "status";
  const controls = document.createElement("div");
  panel.append(title, hint, status, controls);
  let busy = false;
  function button(label: string, command: () => Command) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => void run(command());
    return b;
  }
  async function run(command: Command) {
    if (busy || !current()) return;
    busy = true;
    controls.inert = true;
    status.textContent = "";
    try {
      const { data } = await request({ action: "dictionary", ...command });
      if (!current() || !data) return;
      const label = document.createElement("label");
      const mode = document.createElement("select");
      mode.id = "learning";
      mode.add(new Option(t("dictionary.mode.off"), "off"));
      mode.add(new Option(t("dictionary.mode.confirm"), "confirm"));
      mode.add(new Option(t("dictionary.mode.auto"), "auto"));
      mode.dataset.saved = mode.value = data.mode;
      mode.onchange = () => void run({ op: "mode", learning: mode.value as Dictionary["mode"] });
      label.append(t("dictionary.learning") + " ", mode);
      const word = document.createElement("input");
      word.id = "new-word";
      word.autocomplete = "off";
      word.spellcheck = false;
      word.setAttribute("aria-label", t("dictionary.newException"));
      word.placeholder = t("dictionary.word.placeholder");
      const entries = document.createElement("ul");
      for (const e of data.entries.slice().reverse()) {
        const row = document.createElement("li");
        row.append(e.word + " · " + t(e.accepted ? "dictionary.accepted" : "dictionary.candidate") +
          " · " + t("dictionary.seen") + " " + e.seen + " · " + t("dictionary.reversals") + " " +
          e.reversals + " · " + t("dictionary.score") + " " + e.score.toFixed(1));
        if (!e.accepted) row.append(button(t("dictionary.confirm"), () => ({ op: "add", word: e.word })));
        row.append(button(t("dictionary.remove"), () => ({ op: "remove", word: e.word })));
        entries.append(row);
      }
      controls.replaceChildren(label, word, button(t("dictionary.add"), () => ({ op: "add", word: word.value.trim() })),
        button(t("dictionary.refresh"), () => ({ op: "list" })), entries);
      if (data.entries.length === 512) status.textContent = t("dictionary.limit");
    } catch {
      const mode = controls.querySelector("select");
      if (mode) mode.value = mode.dataset.saved ?? "off";
      status.textContent = t("dictionary.error");
    } finally {
      controls.inert = false;
      busy = false;
    }
  }
  await run({ op: "list" });
}
