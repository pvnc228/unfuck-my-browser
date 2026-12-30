import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, classes, loadFixtures } from "./typing-corpus.mjs";
import {
  DEFAULT_CONFIG,
  TEMPLATES,
  contextFixtureDirectory,
  createEngine,
  deriveContext,
  loadContextFixtures,
} from "./typing-context.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const contextDir = contextFixtureDirectory();
const p20Dir = resolve(root, "tests/fixtures/typing");
const statKeys = [
  "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "other_manual", "other_auto", "interruptions", "auto_on_controls",
  "explicit_accent_reachable",
];
const snapshot = {"baseline":{"en":{"overall":[130,63,0,42,23,2,0,0,1,0,1],"tune":[60,28,0,20,12,0,0,0,0,0,0],"heldout":[60,35,0,13,10,2,0,0,0,0,0],"control":[10,0,0,9,1,0,0,0,1,0,1]},"ru":{"overall":[131,34,0,87,8,2,0,0,0,0,7],"tune":[60,18,0,39,2,1,0,0,0,0,6],"heldout":[60,16,0,37,6,1,0,0,0,0,0],"control":[11,0,0,11,0,0,0,0,0,0,1]},"de":{"overall":[130,38,0,67,23,2,0,0,1,0,2],"tune":[60,17,0,28,13,2,0,0,0,0,0],"heldout":[60,21,0,30,9,0,0,0,0,0,1],"control":[10,0,0,9,1,0,0,0,1,0,1]},"fr":{"overall":[130,38,1,55,33,3,0,0,0,0,7],"tune":[60,15,0,31,13,1,0,0,0,0,2],"heldout":[60,23,0,15,20,2,0,0,0,0,4],"control":[10,0,1,9,0,0,0,0,0,0,1]},"es":{"overall":[130,60,0,55,15,0,0,0,0,0,60],"tune":[60,33,0,17,10,0,0,0,0,0,32],"heldout":[60,27,0,28,5,0,0,0,0,0,27],"control":[10,0,0,10,0,0,0,0,0,0,1]},"it":{"overall":[130,19,1,91,17,1,1,0,0,0,5],"tune":[60,10,0,41,8,0,1,0,0,0,4],"heldout":[60,9,0,41,9,1,0,0,0,0,0],"control":[10,0,1,9,0,0,0,0,0,0,1]}},"dominant":{"en":{"overall":[130,70,0,34,24,2,0,0,1,0,1],"tune":[60,32,0,16,12,0,0,0,0,0,0],"heldout":[60,38,0,9,11,2,0,0,0,0,0],"control":[10,0,0,9,1,0,0,0,1,0,1]},"ru":{"overall":[131,34,0,87,8,2,0,0,0,0,7],"tune":[60,18,0,39,2,1,0,0,0,0,6],"heldout":[60,16,0,37,6,1,0,0,0,0,0],"control":[11,0,0,11,0,0,0,0,0,0,1]},"de":{"overall":[130,39,0,67,23,1,0,0,1,0,2],"tune":[60,18,0,28,13,1,0,0,0,0,0],"heldout":[60,21,0,30,9,0,0,0,0,0,1],"control":[10,0,0,9,1,0,0,0,1,0,1]},"fr":{"overall":[130,41,1,52,34,2,0,0,0,0,7],"tune":[60,16,0,29,14,1,0,0,0,0,2],"heldout":[60,25,0,14,20,1,0,0,0,0,4],"control":[10,0,1,9,0,0,0,0,0,0,1]},"es":{"overall":[130,65,0,51,14,0,0,0,1,0,60],"tune":[60,35,0,16,9,0,0,0,0,0,32],"heldout":[60,30,0,26,4,0,0,0,0,0,27],"control":[10,0,0,9,1,0,0,0,1,0,1]},"it":{"overall":[130,22,1,89,16,1,1,0,0,0,5],"tune":[60,13,0,39,7,0,1,0,0,0,4],"heldout":[60,9,0,41,9,1,0,0,0,0,0],"control":[10,0,1,9,0,0,0,0,0,0,1]}},"fill":{"en":{"overall":[130,68,0,34,26,2,0,0,1,0,1],"tune":[60,30,0,16,14,0,0,0,0,0,0],"heldout":[60,38,0,9,11,2,0,0,0,0,0],"control":[10,0,0,9,1,0,0,0,1,0,1]},"ru":{"overall":[131,34,0,87,8,2,0,0,0,0,7],"tune":[60,18,0,39,2,1,0,0,0,0,6],"heldout":[60,16,0,37,6,1,0,0,0,0,0],"control":[11,0,0,11,0,0,0,0,0,0,1]},"de":{"overall":[130,38,0,67,23,2,0,0,1,0,2],"tune":[60,17,0,28,13,2,0,0,0,0,0],"heldout":[60,21,0,30,9,0,0,0,0,0,1],"control":[10,0,0,9,1,0,0,0,1,0,1]},"fr":{"overall":[130,40,1,52,34,3,0,0,0,0,7],"tune":[60,16,0,29,14,1,0,0,0,0,2],"heldout":[60,24,0,14,20,2,0,0,0,0,4],"control":[10,0,1,9,0,0,0,0,0,0,1]},"es":{"overall":[130,63,0,51,16,0,0,0,1,0,60],"tune":[60,34,0,16,10,0,0,0,0,0,32],"heldout":[60,29,0,26,5,0,0,0,0,0,27],"control":[10,0,0,9,1,0,0,0,1,0,1]},"it":{"overall":[130,20,1,89,18,1,1,0,0,0,5],"tune":[60,11,0,39,9,0,1,0,0,0,4],"heldout":[60,9,0,41,9,1,0,0,0,0,0],"control":[10,0,1,9,0,0,0,0,0,0,1]}},"comparison":{"dominant":{"en":{"changed":17,"dominant":120,"gained":5,"lost":2,"wrong_new":3,"heldout_base_correct":35,"heldout_variant_correct":38,"heldout_base_wrong":12,"heldout_variant_wrong":13,"heldout_base_wrong_auto":2,"heldout_variant_wrong_auto":2,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"ru":{"changed":0,"dominant":102,"gained":0,"lost":0,"wrong_new":0,"heldout_base_correct":16,"heldout_variant_correct":16,"heldout_base_wrong":7,"heldout_variant_wrong":7,"heldout_base_wrong_auto":1,"heldout_variant_wrong_auto":1,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0},"de":{"changed":2,"dominant":121,"gained":0,"lost":0,"wrong_new":0,"heldout_base_correct":21,"heldout_variant_correct":21,"heldout_base_wrong":9,"heldout_variant_wrong":9,"heldout_base_wrong_auto":0,"heldout_variant_wrong_auto":0,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"fr":{"changed":10,"dominant":111,"gained":2,"lost":0,"wrong_new":0,"heldout_base_correct":23,"heldout_variant_correct":25,"heldout_base_wrong":22,"heldout_variant_wrong":21,"heldout_base_wrong_auto":2,"heldout_variant_wrong_auto":1,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0},"es":{"changed":11,"dominant":95,"gained":4,"lost":1,"wrong_new":1,"heldout_base_correct":27,"heldout_variant_correct":30,"heldout_base_wrong":5,"heldout_variant_wrong":4,"heldout_base_wrong_auto":0,"heldout_variant_wrong_auto":0,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"it":{"changed":7,"dominant":65,"gained":1,"lost":1,"wrong_new":1,"heldout_base_correct":9,"heldout_variant_correct":9,"heldout_base_wrong":10,"heldout_variant_wrong":10,"heldout_base_wrong_auto":1,"heldout_variant_wrong_auto":1,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0}},"fill":{"en":{"changed":8,"dominant":120,"gained":3,"lost":0,"wrong_new":1,"heldout_base_correct":35,"heldout_variant_correct":38,"heldout_base_wrong":12,"heldout_variant_wrong":13,"heldout_base_wrong_auto":2,"heldout_variant_wrong_auto":2,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"ru":{"changed":0,"dominant":102,"gained":0,"lost":0,"wrong_new":0,"heldout_base_correct":16,"heldout_variant_correct":16,"heldout_base_wrong":7,"heldout_variant_wrong":7,"heldout_base_wrong_auto":1,"heldout_variant_wrong_auto":1,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0},"de":{"changed":0,"dominant":121,"gained":0,"lost":0,"wrong_new":0,"heldout_base_correct":21,"heldout_variant_correct":21,"heldout_base_wrong":9,"heldout_variant_wrong":9,"heldout_base_wrong_auto":0,"heldout_variant_wrong_auto":0,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"fr":{"changed":3,"dominant":111,"gained":1,"lost":0,"wrong_new":0,"heldout_base_correct":23,"heldout_variant_correct":24,"heldout_base_wrong":22,"heldout_variant_wrong":22,"heldout_base_wrong_auto":2,"heldout_variant_wrong_auto":2,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0},"es":{"changed":4,"dominant":95,"gained":2,"lost":0,"wrong_new":0,"heldout_base_correct":27,"heldout_variant_correct":29,"heldout_base_wrong":5,"heldout_variant_wrong":5,"heldout_base_wrong_auto":0,"heldout_variant_wrong_auto":0,"danger_wrong_auto":0,"control_wrong":1,"control_interruptions":1},"it":{"changed":2,"dominant":65,"gained":0,"lost":0,"wrong_new":0,"heldout_base_correct":9,"heldout_variant_correct":9,"heldout_base_wrong":10,"heldout_variant_wrong":10,"heldout_base_wrong_auto":1,"heldout_variant_wrong_auto":1,"danger_wrong_auto":0,"control_wrong":0,"control_interruptions":0}}},"gates":{"dominant":{"net_heldout_gain":8,"non_negative_languages":6,"zero_danger_wrong_auto":true,"zero_lost_heldout":false,"no_wrong_increase":false,"no_wrong_auto_increase":true,"passes":false},"fill":{"net_heldout_gain":6,"non_negative_languages":6,"zero_danger_wrong_auto":true,"zero_lost_heldout":true,"no_wrong_increase":false,"no_wrong_auto_increase":true,"passes":false}}};
const allowedSources = new Set([
  "enwiki-1199637275", "toefl-spell-252ee893", "eswiki-159102205",
  "dewiki-271038106", "frwiki-229968367", "frwiki-236141030",
  "frwiki-241384421", "itwiki-151062571", "merlin-text-v1.2",
  "ruwiki-156483331", "ai-forever-3395aa54/RUSpellRU/train",
  "ai-forever-3395aa54/RUSpellRU/test",
  "ai-forever-3395aa54/GitHubTypoCorpusRu/test",
  "authored-fictional-p20.1",
]);

function pick(stats) {
  return statKeys.map(key => stats[key]);
}

function compact(evaluation) {
  const out = { comparison: evaluation.comparison, gates: evaluation.gates };
  for (const variant of ["baseline", "dominant", "fill"]) {
    out[variant] = {};
    for (const lang of languages) {
      const metrics = evaluation.variants[variant].languages[lang].metrics;
      out[variant][lang] = {
        overall: pick(metrics.overall),
        tune: pick(metrics.by_split.tune),
        heldout: pick(metrics.by_split.heldout),
        control: pick(metrics.by_split.control),
      };
    }
  }
  return out;
}

test("context fixtures: deterministic derivation, provenance, notices and bounds", () => {
  const files = readdirSync(contextDir).filter(name => name.endsWith(".jsonl")).sort();
  assert.deepEqual(files, languages.map(lang => `${lang}.jsonl`).sort());
  const sources = loadFixtures(p20Dir);
  const fixtures = loadContextFixtures();
  let totalBytes = 0;
  for (const lang of languages) {
    const path = resolve(contextDir, `${lang}.jsonl`);
    const bytes = readFileSync(path);
    totalBytes += statSync(path).size;
    assert.notEqual(bytes[0], 0xef, `${lang} has no BOM`);
    assert.equal(bytes.at(-1), 0x0a, `${lang} ends with newline`);
    const lines = bytes.toString("utf8").split("\n").filter(Boolean);
    assert.equal(lines.length, fixtures[lang].length);
    assert.deepEqual(fixtures[lang].map(row => ({
      lang: row.lang, split: row.split, input: row.input, gold: row.gold,
      accept: row.accept, class: row.class,
    })), sources[lang].map(row => ({
      lang: row.lang, split: row.split, input: row.input, gold: row.gold,
      accept: row.accept, class: row.class,
    })), `${lang} P20.1 pairs, splits and classes preserved`);
    for (const [index, line] of lines.entries()) {
      assert.doesNotMatch(line, /\r/, `${lang}:${index + 1} LF only`);
      const row = fixtures[lang][index];
      assert.deepEqual(Object.keys(row).sort(), ["base_source", "class", "context", "input", "lang", "split", "source",
        ...(row.gold !== undefined ? ["gold"] : ["accept"])].sort());
      assert.equal(row.source, "authored-fictional-p20.2-context");
      assert.equal(row.base_source, sources[lang][index].source);
      for (const part of row.base_source.split("+")) assert(allowedSources.has(part), row.base_source);
      assert(classes.includes(row.class));
      assert.deepEqual(row.context, deriveContext(lang, row.input), `${lang}:${row.input} context derivation`);
      const contextKeys = Object.keys(row.context).sort();
      assert(contextKeys.join(",") === "before" || contextKeys.join(",") === "before,lang");
      assert(row.context.before.length >= 3);
      assert(row.context.before.every(word => typeof word === "string" && /^\p{L}{1,32}$/u.test(word)));
      if (row.context.lang !== undefined) assert(languages.includes(row.context.lang));
      assert.doesNotMatch(JSON.stringify(row.context), /[\d@]|https?:|www\./i);
      assert.doesNotMatch(row.input, /[\d@]/);
    }
    for (const word of TEMPLATES[lang]) assert.match(word, /^\p{L}{1,32}$/u);
  }
  assert(totalBytes <= 250 * 1024, `context fixture bytes ${totalBytes}`);

  const provenance = readFileSync(resolve(contextDir, "PROVENANCE.md"), "utf8");
  const notice = readFileSync(resolve(contextDir, "NOTICE.md"), "utf8");
  for (const lang of languages) {
    const digest = createHash("sha256").update(readFileSync(resolve(contextDir, `${lang}.jsonl`))).digest("hex");
    assert(provenance.includes(digest), `${lang} context fixture digest in provenance`);
    assert(provenance.includes(`\`${lang}.jsonl\``));
  }
  assert.match(provenance, /umb-p20-context-v1/);
  assert.match(provenance, /no product behavior/i);
  for (const pattern of [
    /CC BY-SA 4\.0/, /https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\//,
    /Wikipedia:Copyrights/, /TOEFL-Spell/, /merlin-text-v1\.2\.zip/,
    /https:\/\/opensource\.org\/license\/mit/, /Permission is hereby granted, free of charge/,
    /THE SOFTWARE IS PROVIDED "AS IS"/, /Notice for context-wrapped typing fixtures/,
    /tests\/fixtures\/typing-context\//,
  ]) assert.match(notice, pattern);
  const release = readFileSync(resolve(root, "scripts/release.py"), "utf8");
  assert.match(release, /"tests\/fixtures\/typing-context\/\*"/);
  const attributes = readFileSync(resolve(root, ".gitattributes"), "utf8");
  assert.match(attributes, /^tests\/fixtures\/typing-context\/\* text eol=lf$/m);
});

test("context experiment: deterministic frozen snapshot and gate outcomes", async () => {
  const engine = await createEngine(resolve(root, "dist"));
  try {
    const fixtures = loadContextFixtures();
    const first = engine.evaluate(fixtures, DEFAULT_CONFIG);
    const second = engine.evaluate(fixtures, DEFAULT_CONFIG);
    const stable = compact(first);
    assert.deepEqual(compact(second), stable, "two runs match without timing");
    assert.deepEqual(stable, snapshot, "frozen P20.2 offline experiment snapshot");
    for (const name of ["dominant", "fill"]) {
      assert.equal(first.gates[name].passes, false, `${name} must not pass product gates`);
    }
    assert.equal(first.gates.dominant.zero_danger_wrong_auto, true);
    assert.equal(first.gates.fill.zero_danger_wrong_auto, true);
    for (const variant of ["baseline", "dominant", "fill"]) {
      for (const lang of languages) {
        const control = first.variants[variant].languages[lang].metrics.by_split.control;
        assert.equal(control.wrong_auto, 0, `${variant} ${lang} automatic control errors`);
        assert.equal(control.other_auto, 0, `${variant} ${lang} automatic ambiguous errors`);
      }
    }
    const basenames = first.variants.baseline.languages;
    assert.equal(basenames.en.metrics.overall.exact, 63);
    assert.equal(basenames.es.metrics.overall.exact, 60);
    assert.equal(basenames.it.metrics.overall.accepted, 1);
    assert.equal(basenames.ru.metrics.overall.n, 131);
  } finally {
    engine.free();
  }
});
