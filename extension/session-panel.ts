import { formatDate, t } from "./messages.js";

export function sessionPanel(container: HTMLElement) {
  const panel = document.createElement("section");
  container.append(panel);
  const title = document.createElement("h2");
  title.textContent = t("sessions.title");
  const status = document.createElement("p");
  status.role = "status";
  const select = document.createElement("select");
  select.setAttribute("aria-label", t("sessions.select"));
  const list = document.createElement("ol");
  function button(label: string, action: string) {
    const element = document.createElement("button");
    element.textContent = label;
    element.id = "session-" + action;
    element.onclick = () => send(action);
    return element;
  }
  const refresh = button(t("sessions.refresh"), "preview");
  const open = button(t("sessions.open"), "open");
  const finish = button(t("sessions.finish"), "finish");
  panel.append(title, select, refresh, list, status, open, finish);
  let token: string | undefined;
  select.onchange = () => send("preview");
  function send(action: string) {
    open.disabled = finish.disabled = refresh.disabled = select.disabled = true;
    const port = chrome.runtime.connect({ name: "sessions" });
    port.onDisconnect.addListener(() => {
      refresh.disabled = false;
      status.textContent = t("sessions.disconnect");
    });
    port.onMessage.addListener(result => {
      port.disconnect();
      refresh.disabled = select.disabled = false;
      if (result.error) {
        status.textContent = t("sessions.error");
        return;
      }
      if (result.done) return send("preview");
      select.replaceChildren();
      list.replaceChildren();
      for (const snapshot of result.choices) {
        const label = formatDate(new Date(snapshot.time)) + " · " + snapshot.windows.length +
          (result.target === snapshot.id ? t("sessions.target") : "");
        select.add(new Option(label, snapshot.id));
      }
      if (!result.selected) {
        status.textContent = t("sessions.none");
        return;
      }
      select.value = result.selected.id;
      token = result.token;
      for (const [i, window] of result.selected.windows.entries()) {
        const item = document.createElement("li");
        const state = ["sessions.state.open", "sessions.state.missing", "sessions.state.review"][result.states[i]]
          ?? "sessions.state.review";
        item.textContent = t(state) + " · " + window.replaceAll("\n", " → ");
        list.append(item);
      }
      const locked = result.target && result.target !== select.value;
      finish.disabled = locked || !result.target;
      finish.textContent = result.pending !== undefined ? t("sessions.finishChecked") : t("sessions.finish");
      open.disabled = locked || result.next < 0 || result.pending !== undefined;
      status.textContent = locked ? t("sessions.locked") :
        result.pending !== undefined ? t("sessions.pending") : t("sessions.wait");
    });
    port.postMessage({ action, id: select.value, token });
  }
  send("preview");
}
