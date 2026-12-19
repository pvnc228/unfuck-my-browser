export const defaults = { automatic: true, warnings: true, seconds: 1800 };

export async function settings() {
  const values = await chrome.storage.local.get(defaults);
  if (typeof values.automatic !== "boolean" || typeof values.warnings !== "boolean" ||
      typeof values.seconds !== "number" || !Number.isInteger(values.seconds) || values.seconds < 1 || values.seconds > 0xffffffff) {
    throw new Error("Invalid settings");
  }
  return values as typeof defaults;
}

export function address(tab: chrome.tabs.Tab) {
  return !tab.incognito && !tab.pendingUrl && /^https?:/.test(tab.url ?? "") ? tab.url! : "";
}

export function keys(tab: chrome.tabs.Tab) {
  return ["tab:" + tab.id, "host:" + new URL(address(tab)).hostname];
}
