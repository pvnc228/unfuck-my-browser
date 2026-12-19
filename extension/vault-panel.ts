import { modelSettings } from "./model-panel.js";
import type { Command, Dictionary } from "./dictionary.js";
import { encode, random } from "./crypto.js";
import { sessionPanel } from "./session-panel.js";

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

export function vaultPanel(popup: boolean) {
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
  panel.append(heading, notice, controls, models, words, sessions);
  document.querySelector("main")!.append(panel);
  let generation = 0;
  function failed() {
    notice.textContent = "Не удалось выполнить операцию. Проверьте пароль, ключ, файл или установку UMB Native.";
  }

  async function render() {
    const version = ++generation;
    controls.replaceChildren();
    sessions.replaceChildren();
    words.replaceChildren();
    models.replaceChildren();
    notice.textContent = "";
    const state = await request({ action: "status" });
    const { captureFailed } = await chrome.storage.session.get("captureFailed");
    if (version !== generation) return;
    if (captureFailed) notice.textContent = "Последний снимок не сохранён.";
    const none = state.mode === "none";
    const windows = state.mode === "windows";
    heading.textContent = "Хранилище · " + (none ? "не настроено" : state.unlocked ? "открыто" : "закрыто");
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
          const result = await request(message);
          if (result.file) {
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([result.file], { type: "application/octet-stream" }));
            link.download = "umb-backup.umb";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
          }
          if (version === generation) await render();
        } catch { if (!notice.textContent) failed(); }
        finally { b.disabled = false; }
      };
    }
    if (state.unlocked) button("lock", "Заблокировать");
    if (popup) {
      if (!state.unlocked) hint("Откройте настройки для доступа к сеансам.");
      return;
    }
    if (none) {
      hint("После настройки сохраняются адреса HTTP(S), включая запросы и фрагменты. Пять последних снимков и один защищённый. Приватные окна пропускаются.");
      const mode = document.createElement("select");
      mode.id = "vault-mode";
      mode.setAttribute("aria-label", "Способ защиты");
      mode.add(new Option("Мастер-пароль", "password"));
      mode.add(new Option("Windows · нужен UMB Native", "windows"));
      controls.append(mode);
      const password = field("password", "Мастер-пароль · от 12 символов");
      mode.onchange = () => { password.disabled = mode.value === "windows"; };
      const recovery = encode(random());
      hint("Сохраните ключ восстановления отдельно. Он понадобится при потере пароля или доступа к Windows.");
      const code = document.createElement("strong");
      code.id = "vault-key";
      code.textContent = recovery;
      controls.append(code);
      const saved = field("saved", "Ключ сохранён", "checkbox");
      async function credentials() {
        if (!saved.checked) {
          notice.textContent = "Сначала сохраните ключ восстановления и отметьте это.";
          throw Error("Key not confirmed");
        }
        if (mode.value === "windows" &&
          !await chrome.permissions.request({ permissions: ["nativeMessaging"] })) throw Error("Permission denied");
        return { mode: mode.value, password: password.value, recovery };
      }
      button("setup", "Включить сохранение", credentials);
      hint("Или восстановите копию с выбранным выше способом защиты.");
      const file = field("file", "Копия .umb", "file");
      const backup = field("backup", "Пароль копии");
      button("import", "Восстановить копию", async () => {
        const selected = file.files?.[0];
        if (!selected || selected.size > 32000000) throw Error("Invalid file");
        return { ...await credentials(), file: await selected.text(), backup: backup.value };
      });
    } else if (!state.unlocked) {
      hint("Личный словарь закрыт. Обучение приостановлено.");
      hint("Запись зашифрованных снимков продолжается. Автовыгрузка приостановлена.");
      const password = field("password", windows ? "Новый мастер-пароль для восстановления" :
        "Мастер-пароль или новый при восстановлении");
      button("unlock", windows ? "Открыть через Windows" : "Разблокировать", async () => {
        if (windows && !await chrome.permissions.request({ permissions: ["nativeMessaging"] })) {
          throw Error("Permission denied");
        }
        return { password: password.value };
      });
      const recovery = field("recovery", "Ключ восстановления");
      button("recover", "Установить новый мастер-пароль", () =>
        ({ recovery: recovery.value.trim(), password: password.value }));
    } else {
      hint("Блокировка при выходе из Chrome и блокировке компьютера. " +
        (windows ? "Windows автоматически откроет хранилище при следующем запуске." : ""));
      const idle = field("seconds", "Простой в секундах · 0 выключает, минимум 15", "number");
      idle.value = String(state.idle);
      button("idle", "Сохранить таймер", () => ({ idle: idle.valueAsNumber }));
      const backup = field("backup", "Отдельный пароль копии · от 12 символов");
      hint("В копию входят сеансы и личный словарь, включая кандидатов и режим обучения.");
      button("export", "Скачать зашифрованную копию", () => ({ backup: backup.value }));
      models.append(document.querySelector<HTMLTemplateElement>("#model-settings")!.content.cloneNode(true));
      modelSettings(models);
      sessionPanel(sessions);
      void dictionaryPanel(words, () => version === generation);
    }
  }
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes.vaultRoot) void render().catch(failed);
    if (changes.captureFailed?.newValue) notice.textContent = "Последний снимок не сохранён.";
  });
  void render().catch(failed);
}

async function dictionaryPanel(panel: HTMLElement, current: () => boolean) {
  const title = document.createElement("h2");
  title.textContent = "Личный словарь";
  const hint = document.createElement("p");
  hint.textContent = "Обучение сохраняет неизвестные слова из обычных полей на всех сайтах в зашифрованном хранилище. В авторежиме слово добавится после двух отмен замены. Исключения действуют и при выключенном обучении.";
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
      mode.add(new Option("Выключено", "off"));
      mode.add(new Option("С подтверждением", "confirm"));
      mode.add(new Option("Автоматически", "auto"));
      mode.dataset.saved = mode.value = data.mode;
      mode.onchange = () => void run({ op: "mode", learning: mode.value as Dictionary["mode"] });
      label.append("Обучение ", mode);
      const word = document.createElement("input");
      word.id = "new-word";
      word.autocomplete = "off";
      word.spellcheck = false;
      word.setAttribute("aria-label", "Новое исключение");
      word.placeholder = "4–32 буквы, с учётом регистра";
      const entries = document.createElement("ul");
      for (const e of data.entries.slice().reverse()) {
        const row = document.createElement("li");
        row.append(e.word + (e.accepted ? " · исключение" : " · кандидат") +
          " · вводов " + e.seen + " · отмен " + e.reversals + " · оценка " + e.score.toFixed(1));
        if (!e.accepted) row.append(button("Подтвердить", () => ({ op: "add", word: e.word })));
        row.append(button("Удалить", () => ({ op: "remove", word: e.word })));
        entries.append(row);
      }
      controls.replaceChildren(label, word, button("Добавить", () => ({ op: "add", word: word.value.trim() })),
        button("Обновить", () => ({ op: "list" })), entries);
      if (data.entries.length === 512) status.textContent = "Достигнут лимит. Новые слова вытесняют старых кандидатов.";
    } catch {
      const mode = controls.querySelector("select");
      if (mode) mode.value = mode.dataset.saved ?? "off";
      status.textContent = "Не удалось обновить словарь. Проверьте доступ, лимит и слово (4–32 буквы одного алфавита, заглавная только первая).";
    } finally {
      controls.inert = false;
      busy = false;
    }
  }
  await run({ op: "list" });
}
