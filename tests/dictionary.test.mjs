import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import init, { Lexicon } from "../dist/generated/umb_wasm.js";
import { manage, observe, validateDictionary } from "../dist/dictionary.js";

await init({ module_or_path: readFileSync("dist/generated/umb_wasm_bg.wasm") });

test("six languages: equal frequency, different intent, manual and automatic decisions", () => {
  const lex = new Lexicon();
  for (const lang of ["en", "ru", "de", "es", "it", "fr"]) {
    const read = ext => readFileSync("dist/" + lang + "." + ext, "utf8");
    lex.add(read("aff"), read("dic"));
  }
  for (const [name, typo, target] of [
    ["borwser", "brwoser", "browser"], ["мшаина", "маишна", "машина"],
    ["Shcule", "Scuhle", "Schule"], ["aimgo", "amiog", "amigo"],
    ["garzie", "grzaie", "grazie"], ["miason", "masion", "maison"]
  ]) {
    // Treat one spelling as an intentional fictional alias and the other as an error.
    for (const mode of ["off", "confirm", "auto"]) {
      const data = { mode, entries: [] };
      const correct = word => observe(data, word, false) === "skip" ? undefined : lex.correct(word);
      for (let i = 0; i < 10; i++) {
        assert.equal(correct(name), target);
        assert.equal(correct(typo), target);
        if (i >= 8) observe(data, name, true);
      }
      assert.equal(correct(name), mode === "auto" ? undefined : target);
      assert.equal(correct(typo), target);
      if (mode === "off") assert.deepEqual(data.entries, []);
      else assert.equal(data.entries[1].score, 0.4);
      manage(data, { op: "add", word: name });
      assert.equal(correct(name), undefined);
      manage(data, { op: "remove", word: name });
      assert.equal(correct(name), target);
    }
  }
  lex.free();
});

test("reject malformed entries, cap pending observations and never evict exceptions", async () => {
  const data = { mode: "auto", entries: [] };
  for (const word of ["a", "foo bar", "foo1", "heлlo", "ALLCAPS", "a".repeat(33)]) {
    assert.throws(() => manage(data, { op: "add", word }));
    assert.equal(observe(data, word, false), undefined);
  }
  const word = i => "alias" + String.fromCharCode(97 + Math.floor(i / 26), 97 + i % 26);
  manage(data, { op: "add", word: word(0) });
  for (let i = 1; i <= 512; i++) observe(data, word(i), false);
  assert.equal(data.entries.length, 512);
  assert.equal(data.entries[0].word, word(0));
  assert.equal(data.entries[1].word, word(2));
  for (const e of data.entries) manage(data, { op: "add", word: e.word });
  assert.equal(observe(data, "example", false), undefined);
  assert.throws(() => manage(data, { op: "add", word: "example" }));
  await validateDictionary(data);
  data.entries[0].score = 1.1;
  await assert.rejects(validateDictionary(data));
});
