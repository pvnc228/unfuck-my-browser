import { encode, random } from "./crypto.js";
import { sessionPanel } from "./session-panel.js";

type Result = { error?: boolean; file?: string; mode: string; unlocked: boolean; idle: number };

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
  panel.append(heading, notice, controls, sessions);
  document.querySelector("main")!.append(panel);
  let generation = 0;
  function failed() {
    notice.textContent = "Не удалось выполнить операцию. Проверьте пароль, ключ, файл или установку UMB Native.";
  }

  async function render() {
    const version = ++generation;
    controls.replaceChildren();
    sessions.replaceChildren();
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
      button("export", "Скачать зашифрованную копию", () => ({ backup: backup.value }));
      sessionPanel(sessions);
    }
  }
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes.vaultRoot) void render().catch(failed);
    if (changes.captureFailed?.newValue) notice.textContent = "Последний снимок не сохранён.";
  });
  void render().catch(failed);
}
