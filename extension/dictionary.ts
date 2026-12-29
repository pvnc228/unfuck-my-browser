import init, { type Lexicon, type Reranker, confidence, eligible_word, promote } from "./generated/umb_wasm.js";

export function rank(lex: Lexicon, word: string) {
  if (lex.known(word)) return;
  const primary = lex.correct(word);
  // Preserve short repairs such as helo → hello over unrelated accented forms.
  const accent = !primary || word.length > 4 ? lex.accent(word) : undefined;
  if (accent) return { replacement: accent, manual: true };
  if (primary) {
    // Primary results are limited to layout, swaps, repeats or one letter.
    const layout = /^\p{Script=Cyrillic}/u.test(word) !== /^\p{Script=Cyrillic}/u.test(primary);
    const swap = word.length === primary.length && [...word].sort().join("") === [...primary].sort().join("");
    const repeat = word.length !== primary.length &&
      word.replace(/(.)\1+/gu, "$1") === primary.replace(/(.)\1+/gu, "$1");
    if (layout || swap || repeat) {
      const conflict = !layout && lex.competing(word, primary);
      return { replacement: primary, manual: conflict || (repeat && word.length < 7) };
    }
  }
  const common = lex.common(word);
  if (common && common !== primary) return { replacement: common, manual: true };
  if (primary) return { replacement: primary, manual: lex.unique_root(word) !== primary };
  return { replacement: lex.suggest(word), manual: true };
}

export function candidates(lex: Lexicon, word: string, baselineTop?: string) {
  if (typeof word !== "string" || (baselineTop !== undefined && typeof baselineTop !== "string")) return [];
  const input = word.trim();
  if (!input) return [];
  const values = lex.candidates(input, (baselineTop ?? "").trim());
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))].slice(0, 5);
}

export function orderedCandidates(reranker: Reranker | null | undefined, word: string, prev: string, options: string[]) {
  if (!reranker || options.length < 2 || typeof word !== "string" || typeof prev !== "string") return options;
  try {
    const next = reranker.rerank(word, prev, options);
    if (!Array.isArray(next) || next.length !== options.length) return options;
    const expected = [...options].sort();
    const actual = [...next].sort();
    if (expected.some((value, index) => value !== actual[index])) return options;
    return next;
  } catch {
    return options;
  }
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
