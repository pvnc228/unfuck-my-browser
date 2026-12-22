import init, { confidence, eligible_word, promote } from "./generated/umb_wasm.js";

// Short length changes can turn slang or an unaccented word into a different word.
export function manualOnly(word: string, primary?: string) {
  return !primary || (word.length < 6 && primary.length !== word.length);
}

type Entry = {
  word: string; seen: number; reversals: number; score: number; accepted: boolean;
};
export type Dictionary = { mode: "off" | "confirm" | "auto"; entries: Entry[] };
export type Command = { op: "mode" | "remove" | "add" | "list"; word?: string; learning?: Dictionary["mode"] };

const limit = 512;
function validWord(word: unknown): word is string {
  return typeof word === "string" && /^\p{L}{4,32}$/u.test(word) && eligible_word(word);
}

export async function validateDictionary(data: Dictionary) {
  await init();
  if (!["off", "confirm", "auto"].includes(data.mode) || !Array.isArray(data.entries) ||
      data.entries.length > limit || new Set(data.entries.map(e => e.word)).size !== data.entries.length ||
      !data.entries.every(e => validWord(e.word) && typeof e.accepted === "boolean" &&
        Number.isInteger(e.seen) && e.seen >= 0 && e.seen <= 0xffffffff &&
        Number.isInteger(e.reversals) && e.reversals >= 0 && e.reversals <= e.seen &&
        (e.score === confidence(e.seen, e.reversals) || (e.accepted && e.score === 1)))) {
    throw Error("Invalid dictionary");
  }
  return data;
}

function insert(data: Dictionary, word: string) {
  if (data.entries.length >= limit) {
    const index = data.entries.findIndex(e => !e.accepted);
    if (index < 0) return;
    data.entries.splice(index, 1);
  }
  const entry = { word, seen: 0, reversals: 0, score: 0, accepted: false };
  data.entries.push(entry);
  return entry;
}

export function manage(data: Dictionary, command: Command) {
  const { op, word, learning } = command;
  if (op === "mode" && learning && ["off", "confirm", "auto"].includes(learning)) {
    data.mode = learning;
  } else if (op === "remove" && validWord(word)) {
    data.entries = data.entries.filter(e => e.word !== word);
  } else if (op === "add" && validWord(word)) {
    const entry = data.entries.find(e => e.word === word) ?? insert(data, word);
    if (!entry) throw Error("Full");
    entry.accepted = true;
    entry.score = 1;
  } else throw Error("Invalid action");
}

export function observe(data: Dictionary, word: string, undo: boolean) {
  let entry = data.entries.find(e => e.word === word);
  if (entry?.accepted) return "skip";
  if (data.mode === "off" || !validWord(word)) return;
  if (undo) {
    if (!entry || entry.reversals >= entry.seen) return;
    entry.reversals++;
    entry.accepted = data.mode === "auto" && promote(entry.seen, entry.reversals);
  } else {
    entry ??= insert(data, word);
    if (!entry || entry.seen === 0xffffffff) return;
    entry.seen++;
  }
  entry.score = confidence(entry.seen, entry.reversals);
  return "save";
}
