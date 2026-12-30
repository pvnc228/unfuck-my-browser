import { discardSnapshot, inspectSnapshot, type IdleSnapshot } from "./tabs.js";

function actionOf(message: unknown): "inspect" | "discard" | null {
  if (!message || typeof message !== "object" || Array.isArray(message)) return null;
  const keys = Object.keys(message);
  if (keys.length !== 1 || keys[0] !== "action") return null;
  const action = (message as { action?: unknown }).action;
  return action === "inspect" || action === "discard" ? action : null;
}

export function startRecommendations(canDiscard = async () => true) {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "recommendations") return;
    const sender = port.sender;
    const popupUrl = chrome.runtime.getURL("popup.html");
    const popupOrigin = popupUrl.slice(0, popupUrl.lastIndexOf("/"));
    // Chrome 159 action-popup senders expose only id, url and origin. Any tab,
    // frame or document sender (including popup.html opened as a tab) is rejected.
    // Chrome does not expose an action popup's window to MessageSender, so incognito
    // popups are rejected by popup.html checking chrome.extension.inIncognitoContext and
    // chrome.windows.getCurrent().
    if (sender?.id !== chrome.runtime.id || sender.url !== popupUrl ||
        sender.origin !== popupOrigin || sender.tab !== undefined ||
        sender.frameId !== undefined || sender.documentId !== undefined) {
      port.disconnect();
      return;
    }
    let snapshot: IdleSnapshot | undefined;
    let queue = Promise.resolve();
    function reply(value: unknown) {
      try { port.postMessage(value); } catch { /* Popup closed. */ }
    }
    port.onMessage.addListener((message: unknown) => {
      const action = actionOf(message);
      if (!action) {
        reply({ error: true });
        return;
      }
      queue = queue.then(async () => {
        try {
          if (action === "inspect") {
            const result = await inspectSnapshot(canDiscard);
            snapshot = result.snapshot;
            reply(result.state);
          } else {
            if (!snapshot) {
              reply({ error: true });
              return;
            }
            const result = await discardSnapshot(canDiscard, snapshot);
            snapshot = result.snapshot;
            reply(result.state);
          }
        } catch {
          reply({ error: true });
        }
      });
    });
  });
}
