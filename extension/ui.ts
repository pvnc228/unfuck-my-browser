import { check } from "./client.js";

const run = document.querySelector<HTMLButtonElement>("#run")!;
const status = document.querySelector("output")!;
const sample = document.querySelector("code")!.textContent!;
run.onclick = async () => {
  if (run.getAttribute("aria-disabled") === "true") return;
  run.setAttribute("aria-disabled", "true");
  status.dataset.state = "pending";
  status.textContent = "Проверяем ядро…";
  try {
    const result = await check(sample);
    status.dataset.state = "ok";
    status.textContent = "Ядро работает. Символов в строке: " + result;
  } catch {
    status.dataset.state = "error";
    status.textContent = "Ядро не ответило. Повторите проверку или перезагрузите расширение.";
  } finally {
    run.removeAttribute("aria-disabled");
  }
};

const options = document.querySelector<HTMLButtonElement>("#options");
if (options) options.onclick = () => chrome.runtime.openOptionsPage();
