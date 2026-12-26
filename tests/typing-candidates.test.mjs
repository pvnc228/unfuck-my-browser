import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { languages, loadFixtures } from "./typing-corpus.mjs";
import { createEngine, formatText, osa, summary } from "./typing-candidates.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frozen = {"en":{"tune":{"rows":60,"known_input":2,"n":58,"exact":28,"accepted":0,"abstain":18,"wrong_manual":12,"wrong_auto":0,"in_pool":50,"pure_at_1":33,"pure_at_3":43,"pure_at_5":46,"hybrid_at_1":30,"hybrid_at_3":43,"hybrid_at_5":46,"recovered_wrong_manual":6,"recovered_wrong_auto":0,"recovered_abstain":9,"pool_size_sum":214,"pool_size_max":29},"heldout":{"rows":60,"known_input":2,"n":58,"exact":35,"accepted":0,"abstain":11,"wrong_manual":10,"wrong_auto":2,"in_pool":50,"pure_at_1":37,"pure_at_3":45,"pure_at_5":49,"hybrid_at_1":36,"hybrid_at_3":45,"hybrid_at_5":49,"recovered_wrong_manual":7,"recovered_wrong_auto":1,"recovered_abstain":2,"pool_size_sum":158,"pool_size_max":15},"all":{"rows":130,"known_input":10,"n":116,"exact":63,"accepted":0,"abstain":29,"wrong_manual":22,"wrong_auto":2,"in_pool":100,"pure_at_1":70,"pure_at_3":88,"pure_at_5":95,"hybrid_at_1":66,"hybrid_at_3":88,"hybrid_at_5":95,"recovered_wrong_manual":13,"recovered_wrong_auto":1,"recovered_abstain":11,"pool_size_sum":372,"pool_size_max":29},"control":[10,6,2,1,2,8]},"ru":{"tune":{"rows":60,"known_input":8,"n":52,"exact":18,"accepted":0,"abstain":31,"wrong_manual":2,"wrong_auto":1,"in_pool":49,"pure_at_1":38,"pure_at_3":43,"pure_at_5":46,"hybrid_at_1":36,"hybrid_at_3":43,"hybrid_at_5":46,"recovered_wrong_manual":2,"recovered_wrong_auto":0,"recovered_abstain":23,"pool_size_sum":179,"pool_size_max":18},"heldout":{"rows":60,"known_input":14,"n":46,"exact":16,"accepted":0,"abstain":23,"wrong_manual":6,"wrong_auto":1,"in_pool":39,"pure_at_1":22,"pure_at_3":30,"pure_at_5":37,"hybrid_at_1":22,"hybrid_at_3":30,"hybrid_at_5":35,"recovered_wrong_manual":3,"recovered_wrong_auto":1,"recovered_abstain":10,"pool_size_sum":173,"pool_size_max":19},"all":{"rows":131,"known_input":29,"n":98,"exact":34,"accepted":0,"abstain":54,"wrong_manual":8,"wrong_auto":2,"in_pool":88,"pure_at_1":60,"pure_at_3":73,"pure_at_5":83,"hybrid_at_1":58,"hybrid_at_3":73,"hybrid_at_5":81,"recovered_wrong_manual":5,"recovered_wrong_auto":1,"recovered_abstain":33,"pool_size_sum":352,"pool_size_max":19},"control":[11,7,2,0,2,6]},"de":{"tune":{"rows":60,"known_input":2,"n":58,"exact":17,"accepted":0,"abstain":26,"wrong_manual":13,"wrong_auto":2,"in_pool":26,"pure_at_1":22,"pure_at_3":26,"pure_at_5":26,"hybrid_at_1":19,"hybrid_at_3":25,"hybrid_at_5":26,"recovered_wrong_manual":4,"recovered_wrong_auto":0,"recovered_abstain":4,"pool_size_sum":80,"pool_size_max":11},"heldout":{"rows":60,"known_input":1,"n":59,"exact":21,"accepted":0,"abstain":29,"wrong_manual":9,"wrong_auto":0,"in_pool":29,"pure_at_1":26,"pure_at_3":28,"pure_at_5":29,"hybrid_at_1":24,"hybrid_at_3":26,"hybrid_at_5":29,"recovered_wrong_manual":2,"recovered_wrong_auto":0,"recovered_abstain":3,"pool_size_sum":81,"pool_size_max":10},"all":{"rows":130,"known_input":9,"n":117,"exact":38,"accepted":0,"abstain":55,"wrong_manual":22,"wrong_auto":2,"in_pool":55,"pure_at_1":48,"pure_at_3":54,"pure_at_5":55,"hybrid_at_1":43,"hybrid_at_3":51,"hybrid_at_5":55,"recovered_wrong_manual":6,"recovered_wrong_auto":0,"recovered_abstain":7,"pool_size_sum":161,"pool_size_max":11},"control":[10,6,2,1,2,7]},"fr":{"tune":{"rows":60,"known_input":10,"n":50,"exact":15,"accepted":0,"abstain":21,"wrong_manual":13,"wrong_auto":1,"in_pool":30,"pure_at_1":16,"pure_at_3":25,"pure_at_5":28,"hybrid_at_1":22,"hybrid_at_3":25,"hybrid_at_5":28,"recovered_wrong_manual":2,"recovered_wrong_auto":0,"recovered_abstain":8,"pool_size_sum":210,"pool_size_max":18},"heldout":{"rows":60,"known_input":4,"n":56,"exact":23,"accepted":0,"abstain":11,"wrong_manual":20,"wrong_auto":2,"in_pool":30,"pure_at_1":16,"pure_at_3":27,"pure_at_5":27,"hybrid_at_1":23,"hybrid_at_3":29,"hybrid_at_5":30,"recovered_wrong_manual":3,"recovered_wrong_auto":1,"recovered_abstain":2,"pool_size_sum":176,"pool_size_max":19},"all":{"rows":130,"known_input":19,"n":106,"exact":38,"accepted":0,"abstain":32,"wrong_manual":33,"wrong_auto":3,"in_pool":60,"pure_at_1":32,"pure_at_3":52,"pure_at_5":55,"hybrid_at_1":45,"hybrid_at_3":54,"hybrid_at_5":58,"recovered_wrong_manual":5,"recovered_wrong_auto":1,"recovered_abstain":10,"pool_size_sum":386,"pool_size_max":19},"control":[10,5,2,1,2,12]},"es":{"tune":{"rows":60,"known_input":13,"n":47,"exact":33,"accepted":0,"abstain":4,"wrong_manual":10,"wrong_auto":0,"in_pool":40,"pure_at_1":24,"pure_at_3":31,"pure_at_5":34,"hybrid_at_1":34,"hybrid_at_3":39,"hybrid_at_5":40,"recovered_wrong_manual":4,"recovered_wrong_auto":0,"recovered_abstain":2,"pool_size_sum":183,"pool_size_max":16},"heldout":{"rows":60,"known_input":16,"n":44,"exact":27,"accepted":0,"abstain":12,"wrong_manual":5,"wrong_auto":0,"in_pool":38,"pure_at_1":21,"pure_at_3":28,"pure_at_5":31,"hybrid_at_1":32,"hybrid_at_3":36,"hybrid_at_5":38,"recovered_wrong_manual":1,"recovered_wrong_auto":0,"recovered_abstain":8,"pool_size_sum":215,"pool_size_max":32},"all":{"rows":130,"known_input":35,"n":91,"exact":60,"accepted":0,"abstain":16,"wrong_manual":15,"wrong_auto":0,"in_pool":78,"pure_at_1":45,"pure_at_3":59,"pure_at_5":65,"hybrid_at_1":66,"hybrid_at_3":75,"hybrid_at_5":78,"recovered_wrong_manual":5,"recovered_wrong_auto":0,"recovered_abstain":10,"pool_size_sum":398,"pool_size_max":32},"control":[10,6,3,0,3,15]},"it":{"tune":{"rows":60,"known_input":30,"n":30,"exact":10,"accepted":0,"abstain":11,"wrong_manual":9,"wrong_auto":0,"in_pool":22,"pure_at_1":10,"pure_at_3":16,"pure_at_5":17,"hybrid_at_1":14,"hybrid_at_3":16,"hybrid_at_5":18,"recovered_wrong_manual":1,"recovered_wrong_auto":0,"recovered_abstain":5,"pool_size_sum":165,"pool_size_max":25},"heldout":{"rows":60,"known_input":30,"n":30,"exact":9,"accepted":0,"abstain":11,"wrong_manual":9,"wrong_auto":1,"in_pool":21,"pure_at_1":13,"pure_at_3":17,"pure_at_5":18,"hybrid_at_1":12,"hybrid_at_3":17,"hybrid_at_5":18,"recovered_wrong_manual":2,"recovered_wrong_auto":0,"recovered_abstain":6,"pool_size_sum":153,"pool_size_max":15},"all":{"rows":130,"known_input":65,"n":60,"exact":19,"accepted":0,"abstain":22,"wrong_manual":18,"wrong_auto":1,"in_pool":43,"pure_at_1":23,"pure_at_3":33,"pure_at_5":35,"hybrid_at_1":26,"hybrid_at_3":33,"hybrid_at_5":36,"recovered_wrong_manual":3,"recovered_wrong_auto":0,"recovered_abstain":11,"pool_size_sum":318,"pool_size_max":25},"control":[10,5,3,1,3,21]}};

const fields = [
  "rows", "known_input", "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "in_pool", "pure_at_1", "pure_at_3", "pure_at_5",
  "hybrid_at_1", "hybrid_at_3", "hybrid_at_5",
  "recovered_wrong_manual", "recovered_wrong_auto", "recovered_abstain",
  "pool_size_sum", "pool_size_max",
];
const controlFields = ["rows", "known_input", "pool_nonempty", "baseline_top", "list_nonempty", "pool_size_sum"];

function total(snapshot, split, key) {
  return languages.reduce((sum, lang) => sum + snapshot[lang][split][key], 0);
}

function subset(fixtures, count) {
  return Object.fromEntries(languages.map(lang => [lang, fixtures[lang].slice(0, count)]));
}

test("candidate experiment: deterministic frozen recall snapshot and baseline invariants", async () => {
  assert.equal(osa("kitten", "sitting"), 3);
  assert.equal(osa("conserts", "concerts"), 1);
  assert.equal(osa("conserts", "consents"), 1);
  assert.equal(osa("потмоу", "потому"), 1);

  const engine = await createEngine(resolve(root, "dist")).ready();
  try {
    const fixtures = loadFixtures();
    const first = summary(engine.evaluate(fixtures));
    assert.deepEqual(first, frozen, "frozen candidate-list recall snapshot");
    for (const lang of languages) {
      for (const split of ["tune", "heldout", "all"]) {
        assert.deepEqual(Object.keys(frozen[lang][split]), fields);
      }
      assert.equal(frozen[lang].control.length, controlFields.length);
    }

    // Frozen baseline values (P20.1 word-alone rank top, rows with unknown input only).
    assert.equal(total(frozen, "heldout", "n"), 293);
    assert.equal(total(frozen, "heldout", "exact"), 131);
    assert.equal(total(frozen, "heldout", "in_pool"), 207);
    assert.equal(total(frozen, "heldout", "hybrid_at_3"), 183);
    assert.equal(total(frozen, "heldout", "hybrid_at_5"), 199);
    assert.equal(total(frozen, "heldout", "recovered_wrong_manual"), 18);
    assert.equal(total(frozen, "heldout", "recovered_wrong_auto"), 3);
    assert.equal(total(frozen, "heldout", "recovered_abstain"), 31);

    // Every language gains list hits at top-3 over baseline on held-out rows, without changing product behavior.
    for (const lang of languages) {
      const s = frozen[lang].heldout;
      assert.ok(s.hybrid_at_3 >= s.exact + s.accepted, `${lang} candidate list must not recover fewer rows than baseline`);
      assert.ok(s.hybrid_at_3 <= s.in_pool, `${lang} list hits cannot exceed candidate pool recall`);
      assert.ok(s.hybrid_at_5 >= s.hybrid_at_3);
    }
    assert.ok(total(frozen, "heldout", "hybrid_at_3") - total(frozen, "heldout", "exact") >= 50);

    // Controls only ever affect rows whose input is unknown; list is opt-in and never automatic.
    for (const lang of languages) {
      const [rows, known, nonempty, baselineTop, listNonempty, poolSizeSum] = frozen[lang].control;
      assert.equal(rows, fixtures[lang].filter(row => row.split === "control").length);
      assert.ok(known <= rows);
      assert.ok(poolSizeSum >= nonempty);
      assert.ok(listNonempty <= nonempty + baselineTop);
    }

    // Determinism on a small subset: two runs with the same engine return identical summaries.
    const small = subset(fixtures, 6);
    assert.deepEqual(summary(engine.evaluate(small)), summary(engine.evaluate(small)));

    const text = formatText(engine.evaluate(small));
    assert.match(text, /P20\.3 offline candidate-list recall/);
    assert.match(text, /hybrid_at_3=/);
  } finally {
    engine.free();
  }
});

test("Rust/WASM candidates API matches the frozen P20.1 pre-check snapshot", async () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const mod = await import(pathToFileURL(resolve(root, "dist/generated/umb_wasm.js")));
  const { memory } = await mod.default({ module_or_path: readFileSync(resolve(root, "dist/generated/umb_wasm_bg.wasm")) });
  const lex = new mod.Lexicon();
  for (const lang of languages) {
    const read = ext => readFileSync(resolve(root, `dist/${lang}.${ext}`), "utf8");
    lex.add(read("aff"), read("dic"));
  }
  const { rank, candidates } = await import(pathToFileURL(resolve(root, "dist/dictionary.js")));
  const fixtures = loadFixtures();
  const keys = ["rows", "known_input", "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
    "hybrid_at_1", "hybrid_at_3", "hybrid_at_5"];
  try {
    for (const lang of languages) {
      for (const split of ["tune", "heldout", "all"]) {
        const stats = Object.fromEntries(keys.map(key => [key, 0]));
        for (const row of fixtures[lang]) {
          if (split !== "all" && row.split !== split) continue;
          stats.rows++;
          const known = lex.known(row.input);
          if (known) { stats.known_input++; continue; }
          if (row.split === "control") continue;
          stats.n++;
          const targets = row.gold !== undefined ? [row.gold] : row.accept;
          const ranked = rank(lex, row.input);
          const top = ranked?.replacement ?? null;
          if (top === null) stats.abstain++;
          else if (targets.includes(top)) stats[row.gold !== undefined ? "exact" : "accepted"]++;
          else if (ranked.manual) stats.wrong_manual++;
          else stats.wrong_auto++;
          const list = candidates(lex, row.input, top ?? "");
          assert.ok(list.length <= 5);
          if (targets.includes(list[0])) stats.hybrid_at_1++;
          if (targets.some(target => list.slice(0, 3).includes(target))) stats.hybrid_at_3++;
          if (targets.some(target => list.slice(0, 5).includes(target))) stats.hybrid_at_5++;
        }
        assert.deepEqual(stats, Object.fromEntries(keys.map(key => [key, frozen[lang][split][key]])),
          `${lang}/${split} frozen parity`);
      }
    }
    const baseline = rank(lex, "hlelo").replacement;
    const list = candidates(lex, "hlelo", baseline);
    assert.equal(list[0], baseline);
    assert.deepEqual(candidates(lex, "hlelo"), candidates(lex, " hlelo "));
    assert.deepEqual(candidates(lex, "hello"), []);
    assert.deepEqual(candidates(lex, ""), []);
    assert.deepEqual(candidates(lex, 123), []);
    assert.deepEqual(candidates(lex, "hlelo", 5), []);
    assert.ok(memory.buffer.byteLength <= 96 * 1024 ** 2, "linear memory budget");
    const before = memory.buffer.byteLength;
    for (let i = 0; i < 120; i++) {
      const lang = languages[i % languages.length];
      const row = fixtures[lang][i % fixtures[lang].length];
      const base = rank(lex, row.input)?.replacement ?? "";
      assert.ok(candidates(lex, row.input, base).length <= 5);
    }
    assert.equal(memory.buffer.byteLength, before, "repeated calls do not grow persistent memory");
  } finally {
    lex.free();
  }
});
