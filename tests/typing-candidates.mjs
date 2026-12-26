import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { languages, splits, loadFixtures } from "./typing-corpus.mjs";

// P20.3 offline pre-check: candidate-list recall on frozen P20.1 fixtures.
// Deterministic, offline, read-only; no product, storage, permission or data change.
export const ALPHABETS = Object.freeze({
  latin: "abcdefghijklmnopqrstuvwxyzàáâäçèéêëìíîïñòóôöùúûüßœ",
  cyrillic: "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
});

export function osa(a, b) {
  const rows = [...a], cols = [...b];
  let prev2 = new Array(cols.length + 1).fill(0);
  let prev = Array.from({ length: cols.length + 1 }, (_, j) => j);
  for (let i = 1; i <= rows.length; i++) {
    const cur = new Array(cols.length + 1);
    cur[0] = i;
    for (let j = 1; j <= cols.length; j++) {
      const c = rows[i - 1] === cols[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (i > 1 && j > 1 && rows[i - 1] === cols[j - 2] && rows[i - 2] === cols[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[cols.length];
}

function edits1(word, alphabet) {
  const out = new Set();
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    out.add(chars.slice(0, i).join("") + chars.slice(i + 1).join(""));
    for (const c of alphabet) {
      if (c !== chars[i]) out.add(chars.slice(0, i).join("") + c + chars.slice(i + 1).join(""));
    }
    if (i + 1 < chars.length && chars[i] !== chars[i + 1]) {
      const swapped = [...chars];
      [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
      out.add(swapped.join(""));
    }
    for (const c of alphabet) out.add(chars.slice(0, i).join("") + c + chars.slice(i).join(""));
  }
  for (const c of alphabet) out.add(word + c);
  return out;
}

export function commonWords() {
  const text = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "..", "crates/umb-core/common.txt"), "utf8");
  return text.split("\n").slice(8).filter(Boolean);
}

export function createEngine(root, words = commonWords()) {
  let merged, rank;
  const commonSet = new Set(words);
  async function init() {
    const base = resolve(root);
    const mod = await import(pathToFileURL(resolve(base, "generated/umb_wasm.js")));
    await mod.default({ module_or_path: readFileSync(resolve(base, "generated/umb_wasm_bg.wasm")) });
    const { Lexicon } = mod;
    const read = (lang, ext) => readFileSync(resolve(base, `${lang}.${ext}`), "utf8");
    merged = new Lexicon();
    for (const lang of languages) merged.add(read(lang, "aff"), read(lang, "dic"));
    rank = (await import(pathToFileURL(resolve(base, "dictionary.js")))).rank;
  }
  // Candidate pool: only the merged enabled lexicon and already-packaged common shortlist.
  function candidatesFor(input) {
    const lower = input.toLowerCase();
    const found = new Set();
    const add = (word, source) => {
      if (typeof word !== "string" || word === input) return;
      if (!/^\p{L}{4,32}$/u.test(word) || !merged.known(word)) return;
      found.add(word);
    };
    add(merged.correct(input), "correct");
    add(merged.accent(input), "accent");
    add(merged.common(input), "common");
    add(merged.suggest(input), "suggest");
    add(merged.unique_root(input), "unique_root");
    const alphabet = /^[а-яё]/i.test(input) ? ALPHABETS.cyrillic : ALPHABETS.latin;
    for (const word of edits1(lower, alphabet)) {
      add(word, "edit1");
      if (input[0] !== lower[0]) add(word[0].toUpperCase() + word.slice(1), "edit1_cap");
    }
    for (const word of words) {
      if (Math.abs(word.length - lower.length) <= 2 && osa(lower, word) <= 2) add(word, "common2");
    }
    return found;
  }
  function orderedCandidates(input, found) {
    const lower = input.toLowerCase();
    return [...found].map(word => ({ word, distance: osa(lower, word.toLowerCase()) }))
      .sort((a, b) =>
        a.distance - b.distance ||
        Number(commonSet.has(b.word.toLowerCase())) - Number(commonSet.has(a.word.toLowerCase())) ||
        (a.word < b.word ? -1 : a.word > b.word ? 1 : 0))
      .map(entry => entry.word);
  }
  function evaluate(fixtures) {
    const result = { languages: {} };
    const rowResult = (row) => {
      const targets = row.gold !== undefined ? [row.gold] : row.accept;
      const knownInput = merged.known(row.input);
      const base = knownInput ? undefined : rank(merged, row.input);
      const baseTop = base?.replacement ?? null;
      const baseKind = baseTop === null ? "abstain" :
        targets.includes(baseTop) ? (row.gold !== undefined ? "exact" : "accepted") :
          base.manual ? "wrong_manual" : "wrong_auto";
      const found = knownInput ? new Set() : candidatesFor(row.input);
      const pure = orderedCandidates(row.input, found);
      const hybrid = baseTop === null ? [...pure] : [baseTop, ...pure.filter(word => word !== baseTop)];
      const index = list => list.findIndex(word => targets.includes(word));
      const pureIndex = index(pure);
      const hybridIndex = index(hybrid);
      const inPool = targets.some(word => found.has(word));
      return {
        knownInput, baseKind, baseTop, found, pure, hybrid, targets, pureIndex, hybridIndex, inPool,
        pureHit: pureIndex >= 0 && pureIndex < 3,
        hybridHit: hybridIndex >= 0 && hybridIndex < 3,
      };
    };
    for (const lang of languages) {
      const rows = fixtures[lang];
      const stats = {};
      for (const split of [...splits, "all"]) {
        stats[split] = {
          rows: 0, known_input: 0, n: 0, exact: 0, accepted: 0, abstain: 0, wrong_manual: 0, wrong_auto: 0,
          in_pool: 0, pure_at_1: 0, pure_at_3: 0, pure_at_5: 0,
          hybrid_at_1: 0, hybrid_at_3: 0, hybrid_at_5: 0,
          recovered_wrong_manual: 0, recovered_wrong_auto: 0, recovered_abstain: 0,
          pool_size_sum: 0, pool_size_max: 0,
        };
      }
      for (const row of rows) {
        const outcome = rowResult(row);
        for (const split of row.split === "control" ? ["control", "all"] : [row.split, "all"]) {
          const s = stats[split];
          s.rows++;
          if (outcome.knownInput) { s.known_input++; continue; }
          if (row.split === "control") continue;
          s.n++;
          s[outcome.baseKind]++;
          if (outcome.inPool) s.in_pool++;
          const p = outcome.pureIndex;
          if (p === 0) s.pure_at_1++;
          if (p >= 0 && p < 3) s.pure_at_3++;
          if (p >= 0 && p < 5) s.pure_at_5++;
          const h = outcome.hybridIndex;
          if (h === 0) s.hybrid_at_1++;
          if (h >= 0 && h < 3) s.hybrid_at_3++;
          if (h >= 0 && h < 5) s.hybrid_at_5++;
          if (h >= 0 && h < 3) {
            if (outcome.baseKind === "wrong_manual") s.recovered_wrong_manual++;
            else if (outcome.baseKind === "wrong_auto") s.recovered_wrong_auto++;
            else if (outcome.baseKind === "abstain") s.recovered_abstain++;
          }
          s.pool_size_sum += outcome.found.size;
          s.pool_size_max = Math.max(s.pool_size_max, outcome.found.size);
        }
      }
      // Control-row guard reporting: opt-in list is only shown on request; no automatic replacement.
      const control = {
        rows: rows.filter(row => row.split === "control").length,
        known_input: 0, pool_nonempty: 0, baseline_top: 0, list_nonempty: 0, pool_size_sum: 0,
      };
      for (const row of rows.filter(row => row.split === "control")) {
        const outcome = rowResult(row);
        if (outcome.knownInput) { control.known_input++; continue; }
        if (outcome.found.size) control.pool_nonempty++;
        if (outcome.baseTop !== null) control.baseline_top++;
        if (outcome.hybrid.length) control.list_nonempty++;
        control.pool_size_sum += outcome.found.size;
      }
      stats.control = control;
      result.languages[lang] = { stats };
    }
    return result;
  }
  return {
    async ready() { await init(); return this; },
    evaluate,
    free() { merged?.free(); },
  };
}

const fields = [
  "rows", "known_input", "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "in_pool", "pure_at_1", "pure_at_3", "pure_at_5",
  "hybrid_at_1", "hybrid_at_3", "hybrid_at_5",
  "recovered_wrong_manual", "recovered_wrong_auto", "recovered_abstain",
  "pool_size_sum", "pool_size_max",
];

export function summary(result) {
  const out = {};
  for (const lang of languages) {
    out[lang] = {};
    for (const split of [...splits, "all"]) {
      out[lang][split] = Object.fromEntries(fields.map(key => [key, result.languages[lang].stats[split][key]]));
    }
    const c = result.languages[lang].stats.control;
    out[lang].control = ["rows", "known_input", "pool_nonempty", "baseline_top", "list_nonempty", "pool_size_sum"]
      .map(key => c[key]);
    // Keep the split objects before the control array for readable, deterministic snapshots.
    const { control, ...rest } = out[lang];
    out[lang] = { ...rest, control };
  }
  return out;
}

export function formatText(result) {
  const lines = [];
  lines.push("P20.3 offline candidate-list recall (frozen P20.1 fixtures; merged lexicon only; no product change)");
  lines.push("List order: edit distance (OSA), then existing common shortlist membership, then code point. Hybrid list: baseline top first, then the ordered alternatives.");
  for (const lang of languages) {
    const s = result.languages[lang].stats;
    lines.push("");
    lines.push(`=== ${lang} ===`);
    for (const split of ["tune", "heldout", "all"]) {
      const x = s[split];
      lines.push(`${split}: ` + fields.map(key => `${key}=${x[key]}`).join(" "));
    }
    lines.push("control: " + JSON.stringify(s.control));
  }
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const rootArg = args.find(arg => !arg.startsWith("--")) ?? "dist";
  const engine = await createEngine(resolve(rootArg)).ready();
  try {
    const result = engine.evaluate(loadFixtures());
    if (json) process.stdout.write(JSON.stringify(summary(result), null, 2) + "\n");
    else console.log(formatText(result));
  } finally {
    engine.free();
  }
}

if (process.argv[1] &&
    resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  await main();
}
