import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const rows = [
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
  "йцукенгшщзхъ",
  "фывапролджэ",
  "ячсмитьбю",
];
const swap = (w, i) => w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
const twice = (w) => swap(swap(w, 1), w.length - 3);
function neighbor(w) {
  const row = rows.find((r) => r.includes(w[2]));
  return w.slice(0, 2) + (row[row.indexOf(w[2]) - 1] ?? row[1]) + w.slice(3);
}
const tune = [
  "computer",
  "программа",
  "arbeiten",
  "chanson",
  "ventana",
  "giornata",
];
const held = {
  en: ["keyboard", "cafe", "café", "Quvarin", "yeet"],
  ru: ["клавиатура", "елочка", "ёлочка", "Кварлун", "кринж"],
  de: ["schreiben", "schon", "schön", "Zunvani", "digga"],
  fr: ["bonjour", "ecole", "école", "Qorvane", "mdrr"],
  es: ["biblioteca", "manana", "mañana", "Qorvano", "holis"],
  it: ["telefono", "citta", "città", "Qorvani", "bohh"],
};
const root = process.argv[2] ?? "dist";
const file = (name) => resolve(root, name);
const { default: init, Lexicon } = await import(
  pathToFileURL(file("generated/umb_wasm.js"))
);
const wasm = readFileSync(file("generated/umb_wasm_bg.wasm"));
const start = performance.now();
const { memory } = await init({ module_or_path: wasm });
const lex = new Lexicon();
for (const lang of Object.keys(held)) {
  const read = (ext) => readFileSync(file(lang + "." + ext), "utf8");
  lex.add(read("aff"), read("dic"));
}
lex.correct("hlelo");
const cold = performance.now() - start;
if (process.argv.includes("--probe")) {
  for (const w of tune) {
    for (const bad of [twice(w), swap(neighbor(w), w.length - 3)]) {
      const sets = [new Set(), new Set()];
      for (let i = 0; i < bad.length - 1; i++) {
        const s = swap(bad, i);
        for (let j = i + 2; j < s.length - 1; j++) sets[0].add(swap(s, j));
        for (let j = 0; j < s.length; j++) {
          const r = rows.find((r) => r.includes(s[j]));
          for (const d of [-1, 1]) {
            const c = r?.[r.indexOf(s[j]) + d];
            if (c) sets[1].add(s.slice(0, j) + c + s.slice(j + 1));
          }
        }
      }
      console.log(
        bad,
        lex.correct(bad),
        ...sets.map((set) => [...set].filter((x) => lex.known(x))),
      );
    }
  }
  process.exit();
}
const { manualOnly, rank } = await import(pathToFileURL(file("dictionary.js")));
// Columns: double swap, swap + neighbor, neighbor, repeat, swap, omission,
// accent, fictional name, slang, correct. + hit, - miss, ! wrong auto, ? wrong manual.
const baseline = {
  en: "--++++-+!+",
  ru: "--++++-+++",
  de: "--++++-+!+",
  fr: "--++++!+++",
  es: "--++++-+++",
  it: "--++++!+++",
};
const times = [];
for (const [lang, [w, plain, accent, name, slang]] of Object.entries(held)) {
  const inputs = [
    twice(w),
    swap(neighbor(w), w.length - 3),
    neighbor(w),
    w.slice(0, 2) + w.slice(1),
    swap(w, 1),
    w.slice(0, 2) + w.slice(3),
    plain,
    name,
    slang,
    w,
  ];
  const result = [];
  for (const [i, input] of inputs.entries()) {
    assert(!input.includes("undefined"));
    const expected = i < 6 ? w : i === 6 ? accent : undefined;
    for (let n = 0; n < 6; n++) {
      const t = performance.now();
      const primary = rank ? undefined : lex.correct(input);
      const choice = rank?.(lex, input);
      const top = rank
        ? choice?.replacement
        : (primary ?? lex.suggest?.(input));
      const auto = rank
        ? choice && !choice.manual
        : primary && !manualOnly?.(input, primary);
      if (rank && i === 6) {
        assert.equal(lex.accent(input), accent);
        assert(!auto);
      }
      if (n) times.push(performance.now() - t);
      else result.push(top === expected ? "+" : !top ? "-" : auto ? "!" : "?");
    }
  }
  console.log(lang, result.join(""));
  if (!manualOnly && !rank) {
    assert.equal(result.join(""), baseline[lang]);
    continue;
  }
  assert.equal(typeof lex.suggest, "function");
  const prior = [...baseline[lang]];
  const hits = (values) => values.slice(0, 7).filter((v) => v === "+").length;
  assert(hits(result) > hits(prior), lang);
  assert(
    prior.every((v, i) => v !== "+" || result[i] === "+"),
    lang,
  );
  assert(!result.includes("!"), lang);
  assert(
    result.filter((v) => v === "?").length <=
      prior.filter((v) => v === "!").length,
    lang,
  );
  assert.equal(result.slice(0, 6).join(""), "++++++");
}
const bytes = readdirSync(root, { recursive: true }).reduce((n, f) => {
  const stat = statSync(file(f));
  return n + (stat.isFile() ? stat.size : 0);
}, 0);
const p95 = times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1];
console.log({ cold, p95, linear: memory.buffer.byteLength, bytes });
assert(memory.buffer.byteLength <= 96 * 1024 ** 2);
// Explicit P20.3 contextual reranking budget (29 December 2026): previous working-tree
// dist 9,985,489 + packaged context table 1,891,123 + rerank.NOTICE.txt 2,018
// + measured WASM/JS growth 153,319 = 12,031,949, plus 100 KiB review headroom.
const contextBudget = 9985489 + 1891123 + 2018 + 153319 + 100 * 1024;
assert(bytes <= contextBudget);
lex.free();
