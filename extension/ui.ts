import { savePreferences } from "./portability.js";
import { modelPopup } from "./model-panel.js";
import { vaultPanel } from "./vault-panel.js";
import { address, keys, settings } from "./settings.js";
import { check } from "./client.js";
import { t } from "./messages.js";
import { boot } from "./welcome.js";

await boot();

const run = document.querySelector<HTMLButtonElement>("#run")!;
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

const options = document.querySelector<HTMLButtonElement>("#options");
if (options) options.onclick = () => chrome.runtime.openOptionsPage();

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
  const duration = input("duration");
  const unit = document.querySelector<HTMLSelectElement>("#unit")!;
  unit.value = seconds % 60 ? "1" : "60";
  duration.value = String(seconds / Number(unit.value));
  const limit = () => { duration.max = String(Math.floor(0xffffffff / Number(unit.value))); };
  limit();
  unit.onchange = limit;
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

vaultPanel(!!options);

if (options) modelPopup(input("model-popup"));
