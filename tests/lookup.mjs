import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const [base, current = "dist"] = process.argv.slice(2);
assert(base, "Pass the unpacked baseline build directory");
const words = ["hlelo", "helo", "helllo", "првиет", "Fensetr", "bnojour", "maañna", "ciaao"];
const expected = ["hello", "hello", "hello", "привет", "Fenster", "bonjour", "mañana", "ciao"];
const builds = [];
for (const path of [base, current]) {
  const file = name => resolve(path, name);
  const { default: init, Lexicon } = await import(pathToFileURL(file("generated/umb_wasm.js")));
  await init({ module_or_path: readFileSync(file("generated/umb_wasm_bg.wasm")) });
  const lex = new Lexicon();
  for (const lang of ["en", "ru", "de", "fr", "es", "it"]) {
    const read = ext => readFileSync(file(lang + "." + ext), "utf8");
    lex.add(read("aff"), read("dic"));
  }
  assert.deepEqual(words.map(word => lex.correct(word)), expected);
  builds.push({ lex, path, times: [] });
}

// Compare all single adjacent swaps and repeated-letter edits of the fixtures.
const variants = new Set();
for (const word of new Set(expected)) {
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const doubled = [...chars];
    doubled.splice(i, 0, chars[i]);
    variants.add(doubled.join(""));
    if (i + 1 === chars.length) continue;
    const swapped = [...chars];
    [swapped[i], swapped[i + 1]] = [chars[i + 1], chars[i]];
    variants.add(swapped.join(""));
    if (chars[i] === chars[i + 1]) variants.add(word.slice(0, i) + word.slice(i + 1));
  }
}
for (const word of variants) assert.equal(builds[0].lex.correct(word), builds[1].lex.correct(word), word);
console.log("Matching synthetic edits", variants.size);

for (let run = 0; run < 12; run++) {
  for (const { lex, times } of builds) {
    const start = performance.now();
    for (let i = 0; i < 100; i++) {
      for (const word of words) lex.correct(word);
    }
    if (run >= 2) times.push(+(performance.now() - start).toFixed(2));
  }
  builds.reverse();
}
for (const { lex, path, times } of builds) {
  lex.free();
  const sorted = times.toSorted((a, b) => a - b);
  console.log(JSON.stringify({ path, batch: words.length * 100, times, median_ms: (sorted[4] + sorted[5]) / 2 }));
}
