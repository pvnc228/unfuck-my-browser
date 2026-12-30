const format = "umb.site-rules";
export const maxPackBytes = 16384;
export const maxDomainsLength = 8192;

export type PackRule = { host: string; instruction: string; line: string };
export type Pack = { name?: string; description?: string; rules: PackRule[] };
export type MergedRule = PackRule & { present: boolean };
export type ReplacedPreset = { host: string; lines: string[] };
export type MergeResult = { domains: string; rules: MergedRule[]; replaced: ReplacedPreset[] };
export type PackFailure = "rules" | "limit" | "duplicate" | "size";

export class PackError extends Error {
  constructor(readonly reason: PackFailure) { super(reason); }
}

const hostCharacters = /^[\p{L}\p{M}\p{N}.-]+$/u;
const canonicalHost = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

export function normalizeHost(host: string) {
  if (!hostCharacters.test(host)) throw Error();
  const url = new URL("https://" + host);
  if (!canonicalHost.test(url.hostname)) throw Error();
  return url.hostname;
}

export function parseDomainLines(text: string) {
  return text.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const match = /^(\S+)\s+(.+)$/.exec(line.trim());
    if (!match) throw Error();
    return normalizeHost(match[1]) + " " + match[2];
  });
}

const lineBreak = /[\r\n\u2028\u2029]/u;

function metadata(value: unknown, max: number) {
  if (typeof value !== "string" || !value.isWellFormed() || lineBreak.test(value)) throw Error();
  const text = value.trim();
  if (!text || text.length > max) throw Error();
  return text;
}

function packRule(hostValue: unknown, instructionValue: unknown): PackRule {
  if (typeof hostValue !== "string" || typeof instructionValue !== "string" ||
      !hostValue.isWellFormed() || !instructionValue.isWellFormed() ||
      lineBreak.test(hostValue) || lineBreak.test(instructionValue)) throw Error();
  const host = hostValue.trim();
  const instruction = instructionValue.trim();
  if (!host || !instruction || /\s/.test(host)) throw Error();
  const normalized = normalizeHost(host);
  return { host: normalized, instruction, line: normalized + " " + instruction };
}

function plain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePack(input: string): Pack {
  if (typeof input !== "string" || new TextEncoder().encode(input).length > maxPackBytes) throw Error();
  let data: unknown;
  try { data = JSON.parse(input); } catch { throw Error(); }
  const keys = ["format", "version", "name", "description", "rules"];
  if (!plain(data) || !Object.keys(data).every(key => keys.includes(key)) ||
      data.format !== format || data.version !== 1 || !Array.isArray(data.rules) || !data.rules.length) throw Error();
  const pack: Pack = { rules: [] };
  if (Object.hasOwn(data, "name")) pack.name = metadata(data.name, 64);
  if (Object.hasOwn(data, "description")) pack.description = metadata(data.description, 280);
  const seen = new Set<string>();
  for (const item of data.rules) {
    if (!plain(item) || Object.keys(item).length !== 2 ||
        !Object.hasOwn(item, "host") || !Object.hasOwn(item, "instruction")) throw Error();
    const rule = packRule(item.host, item.instruction);
    if (seen.has(rule.line)) throw Error();
    seen.add(rule.line);
    pack.rules.push(rule);
  }
  return pack;
}

export function mergePack(pack: Pack, domainsText: string, presetsText: string,
                          disablePresets: boolean): MergeResult {
  let existing: string[];
  try { existing = parseDomainLines(domainsText); }
  catch { throw new PackError("rules"); }
  const lines = [...existing];
  const present = new Set(existing);
  const hosts = new Set(existing.map(line => line.slice(0, line.indexOf(" "))));
  const rules: MergedRule[] = [];
  const replaced: ReplacedPreset[] = [];
  for (const rule of pack.rules) {
    const already = present.has(rule.line);
    rules.push({ ...rule, present: already });
    if (already) continue;
    lines.push(rule.line);
    present.add(rule.line);
    if (hosts.has(rule.host)) continue;
    hosts.add(rule.host);
    if (disablePresets) continue;
    const presets = presetsText.split("\n").filter(line => line.startsWith(rule.host + " "));
    if (presets.length) replaced.push({ host: rule.host, lines: presets });
  }
  const domains = lines.join("\n");
  if (domains.length > maxDomainsLength) throw new PackError("limit");
  return { domains, rules, replaced };
}

export function exportPack(domainsText: string) {
  const lines = parseDomainLines(domainsText);
  if (!lines.length) throw Error();
  const seen = new Set<string>();
  const rules = lines.map(line => {
    const index = line.indexOf(" ");
    const rule = packRule(line.slice(0, index), line.slice(index + 1));
    if (seen.has(rule.line)) throw new PackError("duplicate");
    seen.add(rule.line);
    return { host: rule.host, instruction: rule.instruction };
  });
  const text = JSON.stringify({ format, version: 1, rules }, null, 2);
  if (new TextEncoder().encode(text).length > maxPackBytes) throw new PackError("size");
  return text;
}
