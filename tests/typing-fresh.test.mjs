import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateFresh } from "./typing-fresh.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const languages = ["en", "ru", "de", "fr", "es", "it"];
const fixtureDir = resolve(root, "tests/fixtures/typing-fresh");
const baseDir = resolve(root, "tests/fixtures/typing");
const allowedKeys = new Set(["lang", "split", "input", "gold", "accept", "class", "source"]);
const allowedSources = new Set([
  "enwiki-1199637275", "toefl-spell-252ee893", "eswiki-159102205",
  "dewiki-271038106", "frwiki-229968367", "frwiki-236141030",
  "frwiki-241384421", "itwiki-151062571", "merlin-text-v1.2",
  "ruwiki-156483331", "ai-forever-3395aa54/RUSpellRU/train",
  "ai-forever-3395aa54/RUSpellRU/test",
  "ai-forever-3395aa54/GitHubTypoCorpusRu/test",
]);
const classes = ["typo", "accent", "real_word", "ambiguous"];
const frozen = {
  en: { rows: 80, tune: 40, heldout: 40, bytes: 9361, sha: "8157b6088751c6ee3b192bae6d7a289c1a961c6c6c98b308c76656f4c2191fa3" },
  ru: { rows: 80, tune: 40, heldout: 40, bytes: 11985, sha: "fbe3a313521246a89784824eeea05aec24efe92d21e00bd56feac31309135bd4" },
  de: { rows: 80, tune: 40, heldout: 40, bytes: 9395, sha: "f5fdbf8d9ce61f3d5a35b6570959c7fc047e1d705ba12e625be72cefa1ef124e" },
  fr: { rows: 49, tune: 9, heldout: 40, bytes: 5457, sha: "72e2705b3e5a1a38fd4f3f210af959d6f6bd988a45a6720cb7fb8ef3660adb7e" },
  es: { rows: 80, tune: 40, heldout: 40, bytes: 8969, sha: "e147024ad2380245eb22bb6d19ddf25a7e6cf5eee86b21ec83e69123bd1e2dc3" },
  it: { rows: 80, tune: 40, heldout: 40, bytes: 9054, sha: "3b1c3a9aa3565cd71cf0670bf57e54e9bbcfbacff585e8b0103285e52a956cd2" },
};

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
function readRows(dir, lang) {
  const bytes = readFileSync(resolve(dir, `${lang}.jsonl`));
  assert.notEqual(bytes[0], 0xef, `${lang} has no BOM`);
  assert.equal(bytes.at(-1), 0x0a, `${lang} ends with newline`);
  return bytes.toString("utf8").split("\n").filter(Boolean).map((line, index) => {
    assert.doesNotMatch(line, /\r/, `${lang}:${index + 1} uses LF only`);
    return JSON.parse(line);
  });
}
function freshKey(lang, input) {
  return sha256(`umb-p20-fresh-v1\t${lang}\t${input}`);
}

test("fresh fixtures: files, digests, schema, non-overlap and frozen split", () => {
  assert.deepEqual(readdirSync(fixtureDir).filter(name => name.endsWith(".jsonl")).sort(),
    languages.map(lang => `${lang}.jsonl`).sort());
  const provenance = readFileSync(resolve(fixtureDir, "PROVENANCE.md"), "utf8");
  const notice = readFileSync(resolve(fixtureDir, "NOTICE.md"), "utf8");
  const rootNotice = readFileSync(resolve(root, "NOTICE.txt"), "utf8");
  assert.equal(sha256(Buffer.from(rootNotice, "utf8")), "83584d2022b85e3eab03353ab96f5544df573bf84c2a97f093b7576111854cd1");
  assert.match(notice, /CC BY-SA 4\.0/);
  assert.match(notice, /Permission is hereby granted, free of charge/);
  assert.match(provenance, /umb-p20-fresh-v1/);
  assert.match(provenance, /held-out/);
  let total = 0;
  for (const lang of languages) {
    const path = resolve(fixtureDir, `${lang}.jsonl`);
    const bytes = readFileSync(path);
    const expected = frozen[lang];
    assert.equal(bytes.length, expected.bytes, `${lang} bytes`);
    assert.equal(sha256(bytes), expected.sha, `${lang} sha`);
    assert.ok(provenance.includes(expected.sha), `${lang} sha in provenance`);
    total += bytes.length;
    const rows = readRows(fixtureDir, lang);
    assert.equal(rows.length, expected.rows, `${lang} rows`);
    const committed = new Set(readRows(baseDir, lang).map(row => row.input.toLowerCase()));
    const seen = new Set();
    const lower = new Map();
    for (const row of rows) {
      for (const key of Object.keys(row)) assert(allowedKeys.has(key), `${lang} unknown key ${key}`);
      assert.equal(row.lang, lang);
      assert(["tune", "heldout"].includes(row.split));
      assert(classes.includes(row.class));
      assert.match(row.input, /^\p{L}{4,32}$/u);
      assert(!seen.has(row.input), `${lang} duplicate ${row.input}`);
      seen.add(row.input);
      assert(!committed.has(row.input.toLowerCase()), `${lang} overlaps P20.1 ${row.input}`);
      const key = row.input.toLowerCase();
      if (!lower.has(key)) lower.set(key, []);
      lower.get(key).push(row);
      assert(!(("gold" in row) && ("accept" in row)));
      assert(("gold" in row) || ("accept" in row));
      const targets = "gold" in row ? [row.gold] : row.accept;
      assert.equal(new Set(targets).size, targets.length);
      if ("accept" in row) {
        assert.deepEqual(row.accept, [...row.accept].sort());
        assert.equal(row.class, "ambiguous");
      } else {
        assert.notEqual(row.class, "ambiguous");
        assert.match(row.gold, /^\p{L}{4,32}$/u);
      }
      for (const value of targets) assert.match(value, /^\p{L}{4,32}$/u);
      assert.equal(typeof row.source, "string");
      const parts = row.source.split("+");
      assert.deepEqual(parts, [...new Set(parts)].sort());
      for (const part of parts) assert(allowedSources.has(part), `${lang} source ${part}`);
      assert.doesNotMatch(row.input, /[\d@]/);
      for (const value of targets) assert.doesNotMatch(value, /[\d@]/);
      assert.doesNotMatch(JSON.stringify(row), /https?:|www\./i);
    }
    const held = rows.filter(row => row.split === "heldout");
    const tune = rows.filter(row => row.split === "tune");
    assert.equal(held.length, expected.heldout, `${lang} heldout count`);
    assert.equal(tune.length, expected.tune, `${lang} tune count`);
    for (const [key, group] of lower) {
      assert.equal(new Set(group.map(row => row.split)).size, 1, `${lang} ${key} crosses split`);
    }
    assert.equal(held.length, 40, `${lang} heldout fills to 40 unless pool smaller`);
    const groupsFor = rows => {
      const groups = new Map();
      for (const row of rows) {
        const key = row.input.toLowerCase();
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return groups;
    };
    const orderGroups = groups => [...groups.keys()].sort((a, b) =>
      freshKey(lang, a).localeCompare(freshKey(lang, b)) || a.localeCompare(b));
    const heldGroups = groupsFor(held);
    const tuneGroups = groupsFor(tune);
    const heldOrder = orderGroups(heldGroups);
    const tuneOrder = orderGroups(tuneGroups);
    let heldCount = 0;
    for (const key of heldOrder) heldCount += heldGroups.get(key).length;
    assert.equal(heldCount, held.length);
    assert.ok(heldCount <= 40);
    let tuneCount = 0;
    for (const key of tuneOrder) tuneCount += tuneGroups.get(key).length;
    assert.equal(tuneCount, tune.length);
    assert.ok(tuneCount <= 40);
    // With heldout filled first from hash-ordered groups, every tuned group must
    // follow every heldout group. Omitted remaining pool groups are not committed,
    // so the exact prefix boundary can only be reproduced with the pinned raw pool
    // as documented in PROVENANCE.md.
    if (heldOrder.length && tuneOrder.length) {
      const lastHeld = heldOrder.at(-1);
      const firstTune = tuneOrder[0];
      const heldKey = [freshKey(lang, lastHeld), lastHeld];
      const tuneKey = [freshKey(lang, firstTune), firstTune];
      assert.ok(heldKey[0] < tuneKey[0] || (heldKey[0] === tuneKey[0] && heldKey[1] < tuneKey[1]),
        `${lang} tune groups follow heldout hash order`);
    }
    for (const row of tune) {
      assert.ok(!heldGroups.has(row.input.toLowerCase()));
    }
  }
  assert.equal(total, 54221);
  assert.ok(total <= 384 * 1024);
});

test("fresh heldout runner excludes known inputs from scored rows", async () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const result = await evaluateFresh(resolve(root, "dist"), "heldout");
  const expectedKnown = { en: 1, ru: 7, de: 2, fr: 3, es: 10, it: 22 };
  for (const lang of languages) {
    const stats = result.languages[lang];
    assert.equal(stats.rows, 40);
    assert.equal(stats.known_input, expectedKnown[lang], `${lang} known inputs`);
    assert.equal(stats.n, 40 - expectedKnown[lang], `${lang} scored rows`);
    assert.equal(stats.baseline_exact + stats.baseline_accepted + stats.baseline_abstain +
      stats.baseline_wrong_manual + stats.baseline_wrong_auto, stats.n, `${lang} buckets`);
    assert.ok(stats.hybrid_hits <= stats.n);
    assert.ok(stats.list_size_sum <= stats.n * 5);
  }
});

test("fresh fixtures: extraction artifacts stay local and offline", () => {
  const runner = readFileSync(resolve(root, "tests/typing-fresh.mjs"), "utf8");
  assert.doesNotMatch(runner, /https?:\/\//);
  assert.doesNotMatch(runner, /\bfetch\s*\(/);
  assert.doesNotMatch(runner, /node:child_process/);
});
