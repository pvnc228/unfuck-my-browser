import { defaults } from "./settings.js";
import { languages, dictionaries, dictionaryDefaults } from "./languages.js";

export const portable = { ...defaults, mode: "tab", language: "auto", dictionaries: dictionaryDefaults, candidates: false };
export type Preferences = typeof portable;
export type Field = keyof Preferences;
export const fields = Object.keys(portable) as Field[];
export const maxBytes = 4096;
const prefix = "umb.v1.";

function valid(key: Field, value: unknown) {
  switch (key) {
    case "automatic": case "warnings": return typeof value === "boolean";
    case "seconds": return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 0xffffffff;
    case "mode": return typeof value === "string" && ["off", "auto", "tab"].includes(value);
    case "language": return typeof value === "string" && (value === "auto" || languages.includes(value));
    case "dictionaries": return dictionaries(value).length > 0;
    case "candidates": return typeof value === "boolean";
  }
}

const legacyFields = fields.filter(key => key !== "candidates");

function validate(data: unknown): Preferences {
  if (!data || typeof data !== "object" || Object.keys(data).length !== fields.length ||
      !fields.every(k => Object.hasOwn(data, k) && valid(k, (data as Preferences)[k])))
    throw Error("Invalid preferences");
  return data as Preferences;
}

function legacy(data: unknown): Preferences {
  if (!data || typeof data !== "object" || Object.keys(data).length !== legacyFields.length ||
      !legacyFields.every(k => Object.hasOwn(data, k) && valid(k, (data as Preferences)[k])))
    throw Error("Invalid preferences");
  return { ...(data as Omit<Preferences, "candidates">), candidates: false };
}

export async function local() {
  return validate(await chrome.storage.local.get(portable));
}

export function encode(values: Preferences) {
  return JSON.stringify({ version: 2, settings: validate(values) }, null, 2);
}

export function decode(text: string) {
  if (new TextEncoder().encode(text).length > maxBytes) throw Error("Too large");
  const file = JSON.parse(text);
  if (!file || typeof file !== "object" || Array.isArray(file) || Object.keys(file).length !== 2)
    throw Error("Unsupported file");
  if (file.version === 2) return validate(file.settings);
  if (file.version === 1) return legacy(file.settings);
  throw Error("Unsupported file");
}

export async function synced(): Promise<Partial<Preferences>> {
  const data = await chrome.storage.sync.get(fields.map(k => prefix + k));
  const result = [];
  for (const key of fields) {
    if (!Object.hasOwn(data, prefix + key)) continue;
    const value = data[prefix + key];
    if (!valid(key, value)) throw Error("Invalid sync value");
    result.push([key, value]);
  }
  return Object.fromEntries(result);
}

const lock = "umb-preferences";

export function savePreferences(patch: Partial<Preferences>) {
  return navigator.locks.request(lock, () => chrome.storage.local.set(patch));
}

export async function apply(direction: "push" | "pull" | "file", selected: Field[],
                            here: Preferences, there: Partial<Preferences>) {
  return navigator.locks.request(lock, async () => {
    const current = await local();
    const remote = direction === "file" ? there : await synced();
    const entries = selected.map(k => {
      if (!fields.includes(k) || current[k] !== here[k] || remote[k] !== there[k])
        throw Error("Preview expired");
      const value = direction === "push" ? current[k] : remote[k];
      if (!valid(k, value)) throw Error("Invalid value");
      return [direction === "push" ? prefix + k : k, value];
    });
    const area = direction === "push" ? chrome.storage.sync : chrome.storage.local;
    await area.set(Object.fromEntries(entries));
  });
}
