export function sessionPanel() {
  const panel = document.createElement("section");
  document.querySelector("main")!.append(panel);
  const title = document.createElement("h2");
  title.textContent = "Сеансы · тестовые вкладки";
  const status = document.createElement("p");
  status.role = "status";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Снимок");
  const list = document.createElement("ol");
  function button(label: string, action: string) {
    const element = document.createElement("button");
    element.textContent = label;
    element.id = "session-" + action;
    element.onclick = () => send(action);
    return element;
  }
  const refresh = button("Сверить", "preview");
  const open = button("Открыть следующее окно", "open");
  const finish = button("Снять защиту снимка", "finish");
  panel.append(title, select, refresh, list, status, open, finish);
  let token: string | undefined;
  select.onchange = () => send("preview");
  function send(action: string) {
    open.disabled = finish.disabled = refresh.disabled = select.disabled = true;
    const port = chrome.runtime.connect({ name: "sessions" });
    port.onDisconnect.addListener(() => {
      refresh.disabled = false;
      status.textContent = "Связь прервана. Сверьте окна заново.";
    });
    port.onMessage.addListener(result => {
      port.disconnect();
      refresh.disabled = select.disabled = false;
      if (result.error) {
        status.textContent = "Проверьте окна Chrome и повторите сверку.";
        return;
      }
      if (result.done) return send("preview");
      select.replaceChildren();
      list.replaceChildren();
      for (const snapshot of result.choices) {
        const label = new Date(snapshot.time).toLocaleString() + " · " + snapshot.windows.length +
          (result.target === snapshot.id ? " · защищён" : "");
        select.add(new Option(label, snapshot.id));
      }
      if (!result.selected) {
        status.textContent = "Снимков пока нет. Нажмите «Сверить» после открытия вкладок.";
        return;
      }
      select.value = result.selected.id;
      token = result.token;
      for (const [i, window] of result.selected.windows.entries()) {
        const item = document.createElement("li");
        item.textContent = ["Открыто", "Отсутствует", "Проверьте вручную"][result.states[i]] +
          " · " + window.replaceAll("\n", " → ");
        list.append(item);
      }
      const locked = result.target && result.target !== select.value;
      finish.disabled = locked || !result.target;
      finish.textContent = result.pending !== undefined ? "Я проверил окна" : "Снять защиту снимка";
      open.disabled = locked || result.next < 0 || result.pending !== undefined;
      status.textContent = locked ? "Сначала завершите восстановление защищённого снимка." :
        result.pending !== undefined ? "Операция прервана. Проверьте открытые окна перед продолжением." :
        "Дождитесь восстановления Chrome. Знак + означает закрепление.";
    });
    port.postMessage({ action, id: select.value, token });
  }
  send("preview");
}
