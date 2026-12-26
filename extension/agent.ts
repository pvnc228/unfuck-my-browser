import { agent_action, agent_query, agent_url } from "./generated/umb_wasm.js";

export const MAX_REQUEST = 1024;
export const MAX_REPLY = 512;
export const MAX_URL = 2048;
export const MAX_QUERY = 128;
export const MAX_CLOSE_TABS = 5;

export type Proposal =
  | { action: "open_tab"; url: string }
  | { action: "close_active_tab" }
  | { action: "close_tabs"; query: string }
  | { action: "switch_tab"; query: string }
  | { action: "none" };

export type TabLike = {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
  active?: boolean;
  pinned?: boolean;
  incognito?: boolean;
  pendingUrl?: string;
};

export type TabTarget = {
  id: number;
  url: string;
  title: string;
  host: string;
  active: boolean;
  pinned: boolean;
};

export type Plan =
  | { action: "open_tab"; url: string; host: string; windowId: number }
  | { action: "close_active_tab"; target: TabTarget; windowId: number }
  | { action: "close_tabs"; query: string; targets: TabTarget[]; windowId: number }
  | { action: "switch_tab"; query: string; target: TabTarget; noop: boolean; windowId: number }
  | { action: "none" };

export type ResolveFailure = "invalid" | "noMatch" | "ambiguous" | "tooMany" | "pinned" | "unsupported";
export type ResolveResult = { plan: Plan } | { reason: ResolveFailure };

function parseString(text: string, start: number): { value: string; end: number } | undefined {
  if (text[start] !== "\"") return undefined;
  let i = start + 1;
  while (i < text.length) {
    const code = text.charCodeAt(i);
    if (code === 0x22) {
      const raw = text.slice(start, i + 1);
      let value: unknown;
      try { value = JSON.parse(raw); } catch { return undefined; }
      if (typeof value !== "string" || !value.isWellFormed()) return undefined;
      return { value, end: i + 1 };
    }
    if (code === 0x5c) {
      i += 2;
      continue;
    }
    if (code < 0x20) return undefined;
    i++;
  }
  return undefined;
}

function skipWhitespace(text: string, start: number) {
  let i = start;
  while (i < text.length && " \t\n\r".includes(text[i])) i++;
  return i;
}

function parseFlatObject(text: string): Map<string, string> | undefined {
  let i = skipWhitespace(text, 0);
  if (text[i] !== "{") return undefined;
  i = skipWhitespace(text, i + 1);
  const fields = new Map<string, string>();
  if (text[i] === "}") {
    i = skipWhitespace(text, i + 1);
    return i === text.length ? fields : undefined;
  }
  while (true) {
    const key = parseString(text, i);
    if (!key || fields.has(key.value)) return undefined;
    i = skipWhitespace(text, key.end);
    if (text[i] !== ":") return undefined;
    i = skipWhitespace(text, i + 1);
    const value = parseString(text, i);
    if (!value) return undefined;
    fields.set(key.value, value.value);
    i = skipWhitespace(text, value.end);
    if (text[i] === ",") {
      i = skipWhitespace(text, i + 1);
      continue;
    }
    if (text[i] === "}") {
      i = skipWhitespace(text, i + 1);
      return i === text.length ? fields : undefined;
    }
    return undefined;
  }
}

export function canonicalUrl(text: unknown): string | undefined {
  if (typeof text !== "string" || text.length === 0 || text.length > MAX_URL || !text.isWellFormed()) {
    return undefined;
  }
  if (text.trim() !== text || /\s/.test(text) || /[\u0000-\u001f\u007f-\u009f]/.test(text) ||
      text.includes("\\")) {
    return undefined;
  }
  const lower = text.toLowerCase();
  if (!lower.startsWith("http:") && !lower.startsWith("https:")) return undefined;
  const colon = text.indexOf(":");
  if (text.slice(colon + 1, colon + 3) !== "//") return undefined;
  const authorityStart = colon + 3;
  const end = text.slice(authorityStart).search(/[/?#]/);
  const authority = text.slice(authorityStart, end < 0 ? undefined : authorityStart + end);
  if (!authority || authority.includes("@")) return undefined;
  let parsed: URL;
  try { parsed = new URL(text); } catch { return undefined; }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username !== "" || parsed.password !== "" ||
      !parsed.hostname || parsed.hostname.endsWith(".") || parsed.href.length > MAX_URL) {
    return undefined;
  }
  return agent_url(parsed.href) ? parsed.href : undefined;
}

export function parseProposal(text: unknown): Proposal | undefined {
  if (typeof text !== "string" || text.length > MAX_REPLY || !text.isWellFormed()) return undefined;
  const fields = parseFlatObject(text);
  if (!fields) return undefined;
  const action = fields.get("action");
  if (typeof action !== "string" || !agent_action(action)) return undefined;
  const keys = [...fields.keys()].sort();
  const exact = (...expected: string[]) =>
    keys.length === expected.length && expected.sort().every((key, index) => keys[index] === key);
  if (action === "open_tab") {
    if (!exact("action", "url")) return undefined;
    const url = canonicalUrl(fields.get("url"));
    return url === undefined ? undefined : { action, url };
  }
  if (action === "close_active_tab" || action === "none") {
    return exact("action") ? { action } : undefined;
  }
  if (!exact("action", "query")) return undefined;
  const query = fields.get("query");
  if (typeof query !== "string" || !agent_query(query)) return undefined;
  return { action: action as "close_tabs" | "switch_tab", query };
}

export function tabTarget(tab: TabLike | undefined): TabTarget | undefined {
  if (!tab || tab.incognito === true || tab.pendingUrl ||
      typeof tab.id !== "number" || !Number.isInteger(tab.id) || tab.id < 0 ||
      typeof tab.url !== "string") return undefined;
  let parsed: URL;
  try { parsed = new URL(tab.url); } catch { return undefined; }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) return undefined;
  return {
    id: tab.id,
    url: tab.url,
    title: typeof tab.title === "string" ? tab.title : "",
    host: parsed.hostname,
    active: tab.active === true,
    pinned: tab.pinned === true
  };
}

function matches(target: TabTarget, needle: string) {
  return target.title.toLowerCase().includes(needle) || target.host.toLowerCase().includes(needle);
}

export function resolvePlan(proposal: Proposal, tabs: TabLike[], windowId: number): ResolveResult {
  if (!proposal || typeof proposal !== "object") return { reason: "invalid" };
  const targets: TabTarget[] = [];
  for (const tab of tabs) {
    if (tab.windowId !== windowId) continue;
    const target = tabTarget(tab);
    if (target) targets.push(target);
  }
  if (proposal.action === "none") return { plan: { action: "none" } };
  if (proposal.action === "open_tab") {
    const url = canonicalUrl(proposal.url);
    if (!url) return { reason: "invalid" };
    return { plan: { action: "open_tab", url, host: new URL(url).hostname, windowId } };
  }
  if (proposal.action === "close_active_tab") {
    const tab = tabs.find(item => item.windowId === windowId && item.active === true);
    if (!tab) return { reason: "unsupported" };
    const target = tabTarget(tab);
    if (!target) return { reason: "unsupported" };
    if (target.pinned) return { reason: "pinned" };
    return { plan: { action: "close_active_tab", target, windowId } };
  }
  if (proposal.action === "close_tabs") {
    if (typeof proposal.query !== "string" || !agent_query(proposal.query)) return { reason: "invalid" };
    const needle = proposal.query.toLowerCase();
    const all = targets.filter(target => matches(target, needle));
    const eligible = all.filter(target => !target.pinned).sort((a, b) => a.id - b.id);
    if (eligible.length === 0) return { reason: all.length ? "pinned" : "noMatch" };
    if (eligible.length > MAX_CLOSE_TABS) return { reason: "tooMany" };
    return { plan: { action: "close_tabs", query: proposal.query, targets: eligible, windowId } };
  }
  if (proposal.action === "switch_tab") {
    if (typeof proposal.query !== "string" || !agent_query(proposal.query)) return { reason: "invalid" };
    const needle = proposal.query.toLowerCase();
    const matchesForQuery = targets.filter(target => matches(target, needle));
    if (matchesForQuery.length === 0) return { reason: "noMatch" };
    if (matchesForQuery.length > 1) return { reason: "ambiguous" };
    const target = matchesForQuery[0];
    return { plan: { action: "switch_tab", query: proposal.query, target, noop: target.active, windowId } };
  }
  return { reason: "invalid" };
}

function sameTarget(a: TabTarget, b: TabTarget) {
  return a.id === b.id && a.url === b.url && a.title === b.title;
}

export function permissionRemovalMatches(origin: string, removed: string[] | undefined): boolean {
  if (!removed?.length) return false;
  const scheme = origin.slice(0, origin.indexOf("://") + 3);
  const broad = [scheme + "*/*", "*://*/*", "<all_urls>"];
  return removed.some(pattern => pattern === origin || broad.includes(pattern));
}

export function samePlan(a: Plan, b: Plan): boolean {
  if (a.action !== b.action || a.action === "none" || b.action === "none") return a.action === b.action;
  if (a.action === "open_tab" && b.action === "open_tab") return a.windowId === b.windowId && a.url === b.url && a.host === b.host;
  if (a.action === "close_active_tab" && b.action === "close_active_tab") {
    return a.windowId === b.windowId && sameTarget(a.target, b.target);
  }
  if (a.action === "close_tabs" && b.action === "close_tabs") {
    return a.windowId === b.windowId && a.query === b.query && a.targets.length === b.targets.length &&
      a.targets.every((target, index) => sameTarget(target, b.targets[index]));
  }
  if (a.action === "switch_tab" && b.action === "switch_tab") {
    return a.windowId === b.windowId && sameTarget(a.target, b.target);
  }
  return false;
}
