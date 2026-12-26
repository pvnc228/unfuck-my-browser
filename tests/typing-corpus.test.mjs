import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, splits, classes } from "./typing-corpus.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureDir = resolve(root, "tests/fixtures/typing");
const allowedKeys = new Set(["lang", "split", "input", "gold", "accept", "class", "context", "source"]);
const allowedSources = new Set([
  "enwiki-1199637275", "toefl-spell-252ee893", "eswiki-159102205",
  "dewiki-271038106", "frwiki-229968367", "frwiki-236141030",
  "frwiki-241384421", "itwiki-151062571", "merlin-text-v1.2",
  "ruwiki-156483331", "ai-forever-3395aa54/RUSpellRU/train",
  "ai-forever-3395aa54/RUSpellRU/test",
  "ai-forever-3395aa54/GitHubTypoCorpusRu/test",
  "authored-fictional-p20.1",
]);
const sourcePartition = {
  en: ["enwiki-1199637275", "toefl-spell-252ee893"],
  es: ["eswiki-159102205"],
  de: ["dewiki-271038106"],
  fr: ["frwiki-229968367", "frwiki-236141030", "frwiki-241384421"],
  it: ["merlin-text-v1.2", "itwiki-151062571"],
  ruTune: ["ai-forever-3395aa54/RUSpellRU/train", "ruwiki-156483331"],
  ruHeldout: ["ai-forever-3395aa54/GitHubTypoCorpusRu/test", "ai-forever-3395aa54/RUSpellRU/test"],
};
const expectedAuthored = {
  en: ["cafe", "café"],
  ru: ["все", "всё"],
  de: ["schon", "schön"],
  fr: ["ecole", "école"],
  es: ["manana", "mañana"],
  it: ["citta", "città"],
};
const statKeys = [
  "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "other_manual", "other_auto", "interruptions", "auto_on_controls",
  "explicit_accent_reachable",
];
const snapshot = {"en":{"splits":{"tune":60,"heldout":60,"control":10},"classes":{"typo":116,"real_word":4,"name":2,"slang_tech":2,"control":5,"ambiguous":1},"overall":[130,63,0,42,23,2,0,0,1,0,1],"by_class":{"typo":[116,63,0,29,22,2,0,0,0,0,0],"real_word":[4,0,0,4,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,1,1,0,0,0,1,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[1,0,0,1,0,0,0,0,0,0,1]},"by_split":{"tune":[60,28,0,20,12,0,0,0,0,0,0],"heldout":[60,35,0,13,10,2,0,0,0,0,0],"control":[10,0,0,9,1,0,0,0,1,0,1]}},"ru":{"splits":{"tune":60,"heldout":60,"control":11},"classes":{"typo":98,"accent":6,"real_word":16,"name":2,"slang_tech":2,"control":5,"ambiguous":2},"overall":[131,34,0,87,8,2,0,0,0,0,7],"by_class":{"typo":[98,34,0,54,8,2,0,0,0,0,0],"accent":[6,0,0,6,0,0,0,0,0,0,6],"real_word":[16,0,0,16,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,2,0,0,0,0,0,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[2,0,0,2,0,0,0,0,0,0,1]},"by_split":{"tune":[60,18,0,39,2,1,0,0,0,0,6],"heldout":[60,16,0,37,6,1,0,0,0,0,0],"control":[11,0,0,11,0,0,0,0,0,0,1]}},"de":{"splits":{"tune":60,"heldout":60,"control":10},"classes":{"typo":116,"accent":1,"real_word":3,"name":2,"slang_tech":2,"control":5,"ambiguous":1},"overall":[130,38,0,67,23,2,0,0,1,0,2],"by_class":{"typo":[116,37,0,55,22,2,0,0,0,0,0],"accent":[1,1,0,0,0,0,0,0,0,0,1],"real_word":[3,0,0,3,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,1,1,0,0,0,1,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[1,0,0,1,0,0,0,0,0,0,1]},"by_split":{"tune":[60,17,0,28,13,2,0,0,0,0,0],"heldout":[60,21,0,30,9,0,0,0,0,0,1],"control":[10,0,0,9,1,0,0,0,1,0,1]}},"fr":{"splits":{"tune":60,"heldout":60,"control":10},"classes":{"typo":97,"accent":12,"real_word":11,"name":2,"slang_tech":2,"control":5,"ambiguous":1},"overall":[130,38,1,55,33,3,0,0,0,0,7],"by_class":{"typo":[97,33,0,28,33,3,0,0,0,0,0],"accent":[12,5,0,7,0,0,0,0,0,0,6],"real_word":[11,0,0,11,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,2,0,0,0,0,0,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[1,0,1,0,0,0,0,0,0,0,1]},"by_split":{"tune":[60,15,0,31,13,1,0,0,0,0,2],"heldout":[60,23,0,15,20,2,0,0,0,0,4],"control":[10,0,1,9,0,0,0,0,0,0,1]}},"es":{"splits":{"tune":60,"heldout":60,"control":10},"classes":{"typo":42,"accent":74,"real_word":4,"name":2,"slang_tech":2,"control":5,"ambiguous":1},"overall":[130,60,0,55,15,0,0,0,0,0,60],"by_class":{"typo":[42,18,0,11,13,0,0,0,0,0,0],"accent":[74,42,0,30,2,0,0,0,0,0,59],"real_word":[4,0,0,4,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,2,0,0,0,0,0,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[1,0,0,1,0,0,0,0,0,0,1]},"by_split":{"tune":[60,33,0,17,10,0,0,0,0,0,32],"heldout":[60,27,0,28,5,0,0,0,0,0,27],"control":[10,0,0,10,0,0,0,0,0,0,1]}},"it":{"splits":{"tune":60,"heldout":60,"control":10},"classes":{"typo":49,"accent":10,"real_word":52,"name":2,"slang_tech":2,"control":5,"ambiguous":10},"overall":[130,19,1,91,17,1,1,0,0,0,5],"by_class":{"typo":[49,18,0,15,15,1,0,0,0,0,0],"accent":[10,1,0,7,2,0,0,0,0,0,2],"real_word":[52,0,0,52,0,0,0,0,0,0,0],"name":[2,0,0,2,0,0,0,0,0,0,0],"slang_tech":[2,0,0,2,0,0,0,0,0,0,0],"control":[5,0,0,5,0,0,0,0,0,0,0],"ambiguous":[10,0,1,8,0,0,1,0,0,0,3]},"by_split":{"tune":[60,10,0,41,8,0,1,0,0,0,4],"heldout":[60,9,0,41,9,1,0,0,0,0,0],"control":[10,0,1,9,0,0,0,0,0,0,1]}}};

function fixtureFiles() {
  return readdirSync(fixtureDir).filter(name => name.endsWith(".jsonl")).sort();
}

function loadFixtureRows() {
  const fixtures = {};
  for (const lang of languages) {
    const path = resolve(fixtureDir, `${lang}.jsonl`);
    const bytes = readFileSync(path);
    assert.notEqual(bytes[0], 0xef, `${lang} has no BOM`);
    assert.equal(bytes.at(-1), 0x0a, `${lang} ends with newline`);
    fixtures[lang] = bytes.toString("utf8").split("\n").filter(Boolean).map((line, index) => {
      assert.doesNotMatch(line, /\r/, `${lang}:${index + 1} uses LF only`);
      return JSON.parse(line);
    });
  }
  return fixtures;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function hashKey(lang, input) {
  return sha256(`umb-p20-v1\t${lang}\t${input}`);
}

function takeGroups(groups, cap) {
  const picked = [];
  let count = 0;
  let index = 0;
  while (index < groups.length && count + groups[index].length <= cap) {
    picked.push(...groups[index]);
    count += groups[index].length;
    index++;
  }
  return picked;
}

function orderGroups(lang, rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.input.toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => hashKey(lang, a).localeCompare(hashKey(lang, b)) || a.localeCompare(b))
    .map(([, rows]) => rows);
}

function stripTiming(value) {
  const copy = JSON.parse(JSON.stringify(value));
  delete copy.timing;
  for (const entry of Object.values(copy.languages)) delete entry.timing;
  return copy;
}

function compact(result) {
  const out = {};
  for (const lang of languages) {
    const entry = result.languages[lang];
    const stat = stats => statKeys.map(key => stats[key]);
    out[lang] = {
      splits: entry.counts.by_split,
      classes: Object.fromEntries(Object.entries(entry.counts.by_class).filter(([, value]) => value)),
      overall: stat(entry.metrics.overall),
      by_class: Object.fromEntries(Object.entries(entry.metrics.by_class).map(([key, value]) => [key, stat(value)])),
      by_split: Object.fromEntries(Object.entries(entry.metrics.by_split).map(([key, value]) => [key, stat(value)])),
    };
  }
  return out;
}

test("fixtures: schema, provenance labels, bounds and authored controls", () => {
  assert.deepEqual(fixtureFiles(), languages.map(lang => `${lang}.jsonl`).sort());
  const fixtures = loadFixtureRows();
  let totalBytes = 0;
  let totalRows = 0;
  for (const lang of languages) {
    const rows = fixtures[lang];
    totalBytes += statSync(resolve(fixtureDir, `${lang}.jsonl`)).size;
    totalRows += rows.length;
    const inputs = new Set();
    const tuneLower = new Set();
    const heldLower = new Set();
    let controls = 0;
    for (const row of rows) {
      for (const key of Object.keys(row)) assert(allowedKeys.has(key), `${lang} unknown key ${key}`);
      assert.equal(row.lang, lang);
      assert(splits.includes(row.split), "valid split");
      assert(classes.includes(row.class), "valid class");
      assert.equal(typeof row.source, "string");
      for (const part of row.source.split("+")) assert(allowedSources.has(part), `source ${part}`);
      const sourceParts = row.source.split("+");
      assert.deepEqual(sourceParts, [...new Set(sourceParts)].sort(), "source parts sorted unique");
      assert.equal(typeof row.input, "string");
      assert(!inputs.has(row.input), `duplicate input ${lang}:${row.input}`);
      inputs.add(row.input);
      assert.match(row.input, /^\p{L}{2,32}$/u, `${lang}:${row.input}`);
      assert(!(("gold" in row) && ("accept" in row)), "gold or accept, not both");
      assert(("gold" in row) || ("accept" in row), "gold or accept required");
      if ("gold" in row) {
        assert.equal(typeof row.gold, "string");
        assert.match(row.gold, /^\p{L}{2,32}$/u, `${lang} gold`);
      }
      if ("accept" in row) {
        assert(Array.isArray(row.accept) && row.accept.length > 0);
        assert.equal(new Set(row.accept).size, row.accept.length);
        assert.deepEqual(row.accept, [...row.accept].sort());
        for (const value of row.accept) assert.match(value, /^\p{L}{2,32}$/u);
      }
      if (row.split === "tune" || row.split === "heldout") {
        assert.match(row.input, /^\p{L}{4,32}$/u);
        assert.equal(row.context, undefined, "source rows have no fictional context");
        assert(!row.source.includes("authored"));
        if ("gold" in row) assert(row.gold.length >= 4);
        for (const value of row.accept ?? []) assert(value.length >= 4);
        if (row.split === "tune") tuneLower.add(row.input.toLowerCase());
        else heldLower.add(row.input.toLowerCase());
      } else {
        controls++;
        assert.equal(row.source, "authored-fictional-p20.1");
        assert.equal(row.class === "control" || row.class === "name" || row.class === "slang_tech" || row.class === "ambiguous", true);
        assert(row.context && Array.isArray(row.context.before) && row.context.before.length >= 2);
        assert(row.context.before.every(word => typeof word === "string" && /^\p{L}{1,32}$/u.test(word)));
        if (row.context.lang !== undefined) assert(languages.includes(row.context.lang));
        assert.doesNotMatch(JSON.stringify(row.context), /[\d@]|https?:|www\./i);
        if (row.class === "ambiguous") assert(Array.isArray(row.accept) && !("gold" in row));
        else assert.equal(row.gold, row.input);
      }
    }
    assert(rows.filter(row => row.split === "tune").length >= 40);
    assert(rows.filter(row => row.split === "tune").length <= 60);
    assert(rows.filter(row => row.split === "heldout").length >= 40);
    assert(rows.filter(row => row.split === "heldout").length <= 60);
    assert(controls >= 10, `${lang} controls ${controls}`);
    for (const lower of tuneLower) assert(!heldLower.has(lower));
    // Context is authored, fictional and contains no digits, URLs or emails.
    for (const row of rows) {
      if (row.context) assert.doesNotMatch(JSON.stringify(row.context), /[\d@]|https?:|www\./i);
      assert.doesNotMatch(row.input, /[\d@]/);
    }
    // Authored ambiguous accent pair and both hint/no-hint language-switch rows.
    const controlRows = rows.filter(row => row.split === "control");
    const [input, accepted] = expectedAuthored[lang];
    const ambiguous = controlRows.find(row => row.input === input && row.class === "ambiguous");
    assert(ambiguous && ambiguous.accept.includes(accepted), `${lang} ambiguous ${input}->${accepted}`);
    assert(controlRows.some(row => row.context.lang !== undefined), `${lang} with lang hint`);
    assert(controlRows.some(row => row.context.lang === undefined), `${lang} without lang hint`);
    assert(controlRows.some(row => row.class === "control"));
    assert(controlRows.some(row => row.class === "name"));
    assert(controlRows.some(row => row.class === "slang_tech"));
    for (const cls of ["control", "name", "slang_tech", "ambiguous"]) {
      assert(controlRows.some(row => row.class === cls), `${lang} control class ${cls}`);
    }
    for (const row of rows.filter(row => row.split !== "control")) {
      const parts = row.source.split("+");
      const allowed = lang === "ru"
        ? row.split === "tune" ? sourcePartition.ruTune : sourcePartition.ruHeldout
        : sourcePartition[lang];
      for (const part of parts) assert(allowed.includes(part), `${lang}:${row.source}`);
    }
  }
  assert(totalBytes <= 150 * 1024, `fixture bytes ${totalBytes}`);
  assert(totalRows > 0);
});

test("fixtures: committed-row hash ordering, dedupe and splits are uniform", () => {
  // These checks verify committed-row schema/dedupe, whole-group split integrity and
  // hash/source-partition behavior for all six languages. The full-pool first-60/next-60
  // selection relies on the pinned raw sources (not committed) and the documented
  // extraction rule in PROVENANCE.md; it cannot be re-derived from fixtures alone.
  const fixtures = loadFixtureRows();
  for (const lang of languages) {
    const rows = fixtures[lang];
    const sourceRows = rows.filter(row => row.split !== "control");
    assert.equal(new Set(rows.map(row => row.input)).size, rows.length, `${lang} exact input duplicates`);
    const byLower = new Map();
    for (const row of sourceRows) {
      const key = row.input.toLowerCase();
      if (!byLower.has(key)) byLower.set(key, []);
      byLower.get(key).push(row);
    }
    for (const [lower, group] of byLower) {
      assert.match(hashKey(lang, lower), /^[0-9a-f]{64}$/);
      assert.equal(new Set(group.map(row => row.split)).size, 1, `${lang}:${lower} lowercase group split across sides`);
    }
    const bySplit = split => sourceRows.filter(row => row.split === split);
    const tune = bySplit("tune");
    const heldout = bySplit("heldout");
    assert.equal(tune.length, 60, `${lang} tune count`);
    assert.equal(heldout.length, 60, `${lang} heldout count`);
    const tuneLower = new Set(tune.map(row => row.input.toLowerCase()));
    for (const row of heldout) assert(!tuneLower.has(row.input.toLowerCase()), `${lang} disjoint lowercase inputs`);
    if (lang === "ru") {
      // ru selects tune/heldout from separate source pools before the hash cap.
      const tuneSources = new Set(sourcePartition.ruTune);
      const heldSources = new Set(sourcePartition.ruHeldout);
      const inSources = (row, allowed) => row.source.split("+").every(part => allowed.has(part));
      for (const row of tune) assert(inSources(row, tuneSources), `${lang} tune source ${row.source}`);
      for (const row of heldout) assert(inSources(row, heldSources), `${lang} heldout source ${row.source}`);
      const tunePool = sourceRows.filter(row => inSources(row, tuneSources));
      const heldPool = sourceRows.filter(row => inSources(row, heldSources));
      assert.equal(tunePool.length + heldPool.length, sourceRows.length);
      const tuneGroups = orderGroups(lang, tunePool);
      const heldGroups = orderGroups(lang, heldPool);
      // Whole hash-ordered groups fill up to 60 from each source pool.
      for (const [pool, expected] of [[tuneGroups, tune], [heldGroups, heldout]]) {
        assert.equal(pool.reduce((n, group) => n + group.length, 0), expected.length);
        const picked = takeGroups(pool, 60);
        assert.deepEqual(picked.map(row => row.input).sort(), expected.map(row => row.input).sort());
        for (let i = 1; i < pool.length; i++) {
          const previous = hashKey(lang, pool[i - 1][0]);
          const current = hashKey(lang, pool[i][0]);
          assert(previous <= current, `${lang} hash order`);
        }
      }
      continue;
    }
    const expected = new Map();
    const ordered = orderGroups(lang, sourceRows);
    for (let i = 1; i < ordered.length; i++) {
      const previous = hashKey(lang, ordered[i - 1][0]);
      const current = hashKey(lang, ordered[i][0]);
      assert(previous <= current, `${lang} hash order`);
    }
    const pickedTune = takeGroups(ordered, 60);
    const used = new Set(pickedTune);
    const remaining = ordered.filter(group => !group.every(row => used.has(row)));
    const pickedHeldout = takeGroups(remaining, 60);
    for (const row of pickedTune) expected.set(row, "tune");
    for (const row of pickedHeldout) expected.set(row, "heldout");
    assert.equal(pickedTune.length + pickedHeldout.length, sourceRows.length, `${lang} all source rows reproduced`);
    for (const row of sourceRows) {
      assert.equal(expected.get(row), row.split, `${lang}:${row.input} ${row.split}`);
    }
  }
});

test("provenance: pinned hashes, licenses, fixture digests and separate notice are recorded", () => {
  const provenance = readFileSync(resolve(fixtureDir, "PROVENANCE.md"), "utf8");
  const notice = readFileSync(resolve(fixtureDir, "NOTICE.md"), "utf8");
  const rootNotice = readFileSync(resolve(root, "NOTICE.txt"), "utf8");
  assert.equal(sha256(Buffer.from(rootNotice, "utf8")), "83584d2022b85e3eab03353ab96f5544df573bf84c2a97f093b7576111854cd1");
  assert.doesNotMatch(rootNotice, /tests\/fixtures\/typing|Offline typing evaluation/);
  const sourceHashes = [
    "3b6a9290e5aaad968da7ec769a5174adb45247688ef7ae097fd2dd80237a3050",
    "56e0fd3ede9fbd3fd365253273ceb1fe18b0b174a4689d4bec3d35c4a68e76d8",
    "158e37a7ceafdd4095d9eba5a04e0227101a6c8cc06db0524253275f4f320ca1",
    "b26fbcffe6cf8bb988eb26e27be187a07df7c48fba0a61cef8f40416c7b04d23",
    "7f7a0ba09f2c5f08772e47eb0430740b259fbe655a79fd22e17084b7f6a00323",
    "78399528a48de73eece951f4019b0396db37d5400948d5869b326dda84ff05ce",
    "72eed3172a908b191b557f31107bb91a4c9c2fd4fccce446b06540009b61c542",
    "ae007422e699273dab202735ef659a0b485101b714ad23aae97ae953c1632ea5",
    "5c10e36886fdba25e4c78ace49c0ade6a97fe87ac1f1d9f7d50efac784eccb05",
    "fb0eee97d0a4c6fe5d807ffe3888554bc6e88396b2acec3272b11884dd57e90b",
    "e6435c9b0d0b78efea114856f9ba3ea7f89e3733d293e247edbb407b5f64d9c9",
    "d4164a611083ae915da2fe39b6e47cd6bff5bb3882a34518111fbce05147ac90",
    "949f1ef6c22e6602c28fc971115fa23c9a575a99c17adf8ca23630b928eb63eb",
  ];
  for (const hash of sourceHashes) assert(provenance.includes(hash), `source hash ${hash}`);
  assert.match(provenance, /CC BY-SA 4\.0/);
  assert.match(provenance, /MIT/);
  assert.match(provenance, /Excluded and deferred sources/);
  assert.match(provenance, /https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\//);
  assert.match(provenance, /Raw source archives, wiki pages, learner essays\/sentences/);
  assert.match(provenance, /NOTICE\.md/);
  assert.match(provenance, /no `LICENSE` file exists in the pinned/i);
  assert.match(provenance, /Reproducibility and measurement limitations/);
  assert.match(provenance, /five-process P14/);
  // Full attribution notices required for the fixture data.
  assert.match(notice, /CC BY-SA 4\.0/);
  assert.match(notice, /https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\//);
  assert.match(notice, /Wikipedia:Copyrights/);
  assert.match(notice, /LICENSE\.md/);
  assert.match(notice, /merlin-text-v1\.2\.zip/);
  assert.match(notice, /https:\/\/opensource\.org\/license\/mit/);
  assert.match(notice, /Copyright \(c\) ai-forever/);
  assert.match(notice, /Permission is hereby granted, free of charge/);
  assert.match(notice, /THE SOFTWARE IS PROVIDED "AS IS"/);
  assert.match(notice, /blob\/3395aa540689e4393c3e18d063e73a5b99d7f047\/README\.md/);
  for (const lang of languages) {
    const path = resolve(fixtureDir, `${lang}.jsonl`);
    const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
    assert(provenance.includes(digest), `${lang} fixture digest in provenance`);
    assert(provenance.includes(`\`${lang}.jsonl\``));
  }
});

test("baseline: deterministic frozen snapshot and no automatic edits on controls", () => {
  const run = () => JSON.parse(execFileSync(process.execPath, ["tests/typing-corpus.mjs", "dist", "--json"], {
    cwd: root, encoding: "utf8", maxBuffer: 4 * 1024 * 1024,
  }));
  const first = run();
  const second = run();
  const stable = stripTiming(first);
  assert.deepEqual(stripTiming(second), stable, "two runs match without timing");
  assert.deepEqual(compact(stable), snapshot, "frozen 0.13.0 baseline snapshot");
  const fixtures = loadFixtureRows();
  for (const lang of languages) {
    const expectedCounts = {};
    for (const cls of classes) {
      const count = fixtures[lang].filter(row => row.class === cls).length;
      if (count) expectedCounts[cls] = count;
    }
    assert.deepEqual(compact(stable)[lang].classes, expectedCounts);
    const control = stable.languages[lang].metrics.by_split.control;
    assert.equal(control.auto_on_controls, 0, `${lang} automatic control edits`);
    assert.equal(control.wrong_auto, 0, `${lang} wrong automatic control edits`);
    assert.equal(control.other_auto, 0, `${lang} ambiguous automatic edits`);
    assert(control.explicit_accent_reachable >= 1, `${lang} explicit accent reachable on authored control`);
  }
  const source = readFileSync(resolve(root, "tests/typing-corpus.mjs"), "utf8");
  assert.doesNotMatch(source, /https?:\/\//);
  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /node:child_process/);
  const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map(match => match[1]);
  for (const name of imports) assert(name.startsWith("node:"), `runner import ${name}`);
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), [
    "@types/chrome", "dictionary-de", "dictionary-en", "dictionary-es",
    "dictionary-fr", "dictionary-it", "dictionary-ru", "typescript",
  ]);
});
