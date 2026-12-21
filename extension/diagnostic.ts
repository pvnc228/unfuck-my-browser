import init, { count } from "./generated/umb_wasm.js";

const pages = ["popup.html", "options.html"].map(path => chrome.runtime.getURL(path));

function valid(value: unknown): value is { type: "count"; id: string; text: string } {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return Object.keys(message).length === 3 && message.type === "count" &&
    typeof message.id === "string" &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(message.id) &&
    typeof message.text === "string" && message.text.length <= 128 && message.text.isWellFormed();
}

chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
  const type = (message as { type?: unknown } | null)?.type;
  if (type === "correct" || type === "unsupportedField") return false;
  if (sender.id !== chrome.runtime.id || !pages.includes(sender.url ?? "") || !valid(message)) {
    reply({ error: "invalid" });
    return false;
  }
  const { id, text } = message;
  // wasm-bindgen shares initialization and clears the promise on failure.
  init().then(() => count(text)).then(
    result => reply({ id, count: result }),
    () => reply({ id, error: "core" })
  );
  return true;
});
