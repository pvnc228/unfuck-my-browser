import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, classes, splits, loadFixtures } from "./typing-corpus.mjs";
import {
  contextFixtureDirectory,
  contextHint,
  contextSelectionKey,
  contextTokens,
  loadRealContextFixtures,
  realSentenceAllowed,
  selectRealContext,
} from "./typing-context-real.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureDir = contextFixtureDirectory();
const snapshot = {"en":{"rows":117,"bytes":33153,"sha":"ac68184fc77427cd36805f6f6f89b90ea4dfa9671560c1606fe15d21b0528e50","by_split":{"tune":57,"heldout":56,"control":4},"classes":{"real_word":4,"typo":109,"control":3,"ambiguous":1},"licenses":{"CC-BY-2.0-FR":111,"CC0-1.0":6},"cc0_ids":6,"by_ids":111,"hinted":65},"ru":{"rows":108,"bytes":35135,"sha":"1d5d522d4817857a0e7b2222b669e8cdd1312f170e6f9704c9a1b7dc8fa76359","by_split":{"tune":50,"heldout":50,"control":8},"classes":{"typo":81,"accent":5,"real_word":14,"control":5,"slang_tech":1,"ambiguous":2},"licenses":{"CC-BY-2.0-FR":102,"CC0-1.0":6},"cc0_ids":6,"by_ids":102,"hinted":52},"de":{"rows":82,"bytes":23717,"sha":"0f143713bad8235ca4f8b8db880f406c852995b95846b35b2ad6575fa4cdebac","by_split":{"tune":36,"heldout":41,"control":5},"classes":{"typo":76,"real_word":1,"control":4,"ambiguous":1},"licenses":{"CC-BY-2.0-FR":82},"cc0_ids":0,"by_ids":82,"hinted":40},"fr":{"rows":70,"bytes":19734,"sha":"f31882608ef977063f89dc1967ec3240c9fc5e80358d14b30b7f6459444b6e71","by_split":{"tune":34,"heldout":31,"control":5},"classes":{"typo":49,"real_word":6,"accent":10,"control":4,"ambiguous":1},"licenses":{"CC-BY-2.0-FR":64,"CC0-1.0":6},"cc0_ids":6,"by_ids":63,"hinted":41},"es":{"rows":113,"bytes":31775,"sha":"769b4ecc1df703c3855b2073ee42e6c4d08eb0920155c11023a1f981afd39aa7","by_split":{"tune":54,"heldout":55,"control":4},"classes":{"typo":38,"accent":68,"real_word":3,"control":4},"licenses":{"CC-BY-2.0-FR":113},"cc0_ids":0,"by_ids":109,"hinted":55},"it":{"rows":115,"bytes":32318,"sha":"29c4421cc5f36d7a44c22f588dc40b1b67af48630ea85216835eafd4009ff3c5","by_split":{"tune":55,"heldout":56,"control":4},"classes":{"real_word":47,"typo":48,"ambiguous":6,"accent":10,"control":4},"licenses":{"CC-BY-2.0-FR":115},"cc0_ids":0,"by_ids":113,"hinted":61}};
const allowedSources = new Set([
  "enwiki-1199637275", "toefl-spell-252ee893", "eswiki-159102205",
  "dewiki-271038106", "frwiki-229968367", "frwiki-236141030",
  "frwiki-241384421", "itwiki-151062571", "merlin-text-v1.2",
  "ruwiki-156483331", "ai-forever-3395aa54/RUSpellRU/train",
  "ai-forever-3395aa54/RUSpellRU/test",
  "ai-forever-3395aa54/GitHubTypoCorpusRu/test",
  "authored-fictional-p20.1",
]);

function readRows(path) {
  const bytes = readFileSync(path);
  assert.notEqual(bytes[0], 0xef, "no BOM");
  assert.equal(bytes.at(-1), 0x0a, "ends with newline");
  const lines = bytes.toString("utf8").split("\n").filter(Boolean);
  for (const line of lines) assert.doesNotMatch(line, /\r/, "LF only");
  return lines.map(line => JSON.parse(line));
}

function parseAttribution(text) {
  const ccBy = new Map();
  const cc0 = new Map();
  let section = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## Tatoeba sentences under CC BY")) section = ccBy;
    else if (line.startsWith("## Tatoeba sentences under CC0")) section = cc0;
    else if (line.startsWith("|") && section && !line.startsWith("| Language")
      && !line.startsWith("|---")) {
      const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
      if (section === ccBy) {
        assert.equal(cells.length, 3, line);
        const username = cells[2].replaceAll("\\|", "|");
        assert.ok(username && !/[\r\n\t]/.test(username), "public username");
        const key = `${cells[0]}:${cells[1]}`;
        assert.ok(!ccBy.has(key), `duplicate CC-BY attribution ${key}`);
        ccBy.set(key, username);
      } else {
        assert.equal(cells.length, 2, line);
        const key = `${cells[0]}:${cells[1]}`;
        assert.ok(!cc0.has(key), `duplicate CC0 record ${key}`);
        cc0.set(key, true);
      }
    }
  }
  return { ccBy, cc0 };
}

test("real context fixtures: schema, filters, provenance, attribution and frozen snapshot", () => {
  const files = readdirSync(fixtureDir).sort();
  assert.deepEqual(files, ["ATTRIBUTION.md", "NOTICE.md", "PROVENANCE.md",
    ...languages.map(lang => `${lang}.jsonl`).sort()].sort());
  const fixtures = loadRealContextFixtures();
  const base = loadFixtures();
  const provenance = readFileSync(resolve(fixtureDir, "PROVENANCE.md"), "utf8");
  const notice = readFileSync(resolve(fixtureDir, "NOTICE.md"), "utf8");
  const attributionText = readFileSync(resolve(fixtureDir, "ATTRIBUTION.md"), "utf8");
  const attribution = parseAttribution(attributionText);
  const usedCcBy = new Map();
  const usedCc0 = new Map();
  let jsonlBytes = 0;
  let docBytes = 0;
  for (const lang of languages) {
    const path = resolve(fixtureDir, `${lang}.jsonl`);
    const bytes = readFileSync(path);
    jsonlBytes += bytes.length;
    const digest = createHash("sha256").update(bytes).digest("hex");
    assert.equal(bytes.length, snapshot[lang].bytes, `${lang} bytes`);
    assert.equal(digest, snapshot[lang].sha, `${lang} digest`);
    assert.ok(provenance.includes(snapshot[lang].sha), `${lang} digest in provenance`);
    assert.ok(provenance.includes(`\`${lang}.jsonl\``));
    const rows = fixtures[lang];
    assert.equal(rows.length, snapshot[lang].rows, `${lang} rows`);
    assert.ok(rows.length >= 40, `${lang} coverage minimum`);
    assert.ok(rows.filter(row => row.split === "heldout").length >= 20, `${lang} heldout minimum`);
    const bySplit = Object.fromEntries(splits.map(split =>
      [split, rows.filter(row => row.split === split).length]));
    const byClass = Object.fromEntries(classes.map(cls =>
      [cls, rows.filter(row => row.class === cls).length]).filter(([, count]) => count));
    const licenses = {};
    let hinted = 0;
    const langCcBy = new Set();
    const langCc0 = new Set();
    for (const row of rows) {
      assert.deepEqual(Object.keys(row).sort(), ["lang", "split", "input", "class", "source", "context",
        "context_source", ...(row.gold !== undefined ? ["gold"] : ["accept"])].sort());
      assert.equal(row.lang, lang);
      assert(splits.includes(row.split));
      assert(classes.includes(row.class));
      assert.ok(row.input && typeof row.input === "string");
      const targets = row.gold !== undefined ? [row.gold] : row.accept;
      assert.ok(targets.length > 0);
      assert.match(row.input, /^\p{L}{2,32}$/u);
      for (const target of targets) assert.match(target, /^\p{L}{2,32}$/u);
      if (row.gold === undefined) {
        assert.deepEqual(row.accept, [...row.accept].sort());
        assert.equal(row.class, "ambiguous");
      }
      const sourceParts = row.source.split("+");
      assert.deepEqual(sourceParts, [...new Set(sourceParts)].sort());
      for (const part of sourceParts) assert(allowedSources.has(part));
      assert.deepEqual(Object.keys(row.context).sort(),
        ["before", ...(row.context.lang !== undefined ? ["lang"] : [])].sort());
      assert.ok(Array.isArray(row.context.before));
      assert.ok(row.context.before.length >= 2 && row.context.before.length <= 5, row.input);
      for (const word of row.context.before) {
        assert.match(word, /^\p{L}+$/u);
        assert.equal(word, word.toLowerCase());
        assert.equal(word, word.normalize("NFC"));
      }
      assert.doesNotMatch(JSON.stringify(row.context.before), /[\d@]|https?:|www\./i);
      const wantedHint = contextHint(lang, row.input);
      assert.equal(row.context.lang !== undefined, wantedHint, `${lang}:${row.input} hint hash`);
      if (wantedHint) {
        assert.equal(row.context.lang, lang);
        hinted++;
      }
      assert.deepEqual(Object.keys(row.context_source).sort(),
        ["dataset", "license", "origin", "sentence_id"]);
      assert.equal(row.context_source.origin, "real");
      assert.equal(row.context_source.dataset, "tatoeba-20261226");
      assert.ok(Number.isInteger(row.context_source.sentence_id) && row.context_source.sentence_id > 0);
      assert.ok(["CC0-1.0", "CC-BY-2.0-FR"].includes(row.context_source.license));
      licenses[row.context_source.license] = (licenses[row.context_source.license] ?? 0) + 1;
      const key = `${lang}:${row.context_source.sentence_id}`;
      if (row.context_source.license === "CC-BY-2.0-FR") {
        assert.ok(attribution.ccBy.has(key), `${key} CC-BY attribution`);
        assert.ok(!attribution.cc0.has(key), `${key} not CC0`);
        usedCcBy.set(key, true);
        langCcBy.add(key);
      } else {
        assert.ok(attribution.cc0.has(key), `${key} CC0 record`);
        assert.ok(!attribution.ccBy.has(key), `${key} not CC-BY`);
        usedCc0.set(key, true);
        langCc0.add(key);
      }
    }
    assert.deepEqual(bySplit, snapshot[lang].by_split, `${lang} split snapshot`);
    assert.deepEqual(byClass, snapshot[lang].classes, `${lang} class snapshot`);
    assert.deepEqual(licenses, snapshot[lang].licenses, `${lang} license snapshot`);
    assert.equal(hinted, snapshot[lang].hinted, `${lang} hint count`);
    // Row identity/order/labels match a subsequence of P20.1 rows.
    const baseRows = base[lang];
    const baseInputs = baseRows.map(row => row.input);
    let cursor = -1;
    for (const row of rows) {
      const index = baseInputs.indexOf(row.input, cursor + 1);
      assert.ok(index > cursor, `${lang}:${row.input} P20.1 order`);
      cursor = index;
      const original = baseRows[index];
      assert.equal(row.split, original.split);
      assert.equal(row.class, original.class);
      assert.equal(row.source, original.source);
      assert.deepEqual(row.gold, original.gold);
      assert.deepEqual(row.accept, original.accept);
    }
    assert.equal(langCcBy.size, snapshot[lang].by_ids, `${lang} unique CC-BY IDs`);
    assert.equal(langCc0.size, snapshot[lang].cc0_ids, `${lang} CC0 IDs`);
    assert.equal(bySplit.tune + bySplit.heldout + bySplit.control, rows.length);
  }
  assert.equal(jsonlBytes, 175832);
  for (const name of ["PROVENANCE.md", "NOTICE.md", "ATTRIBUTION.md"]) {
    docBytes += statSync(resolve(fixtureDir, name)).size;
  }
  assert.ok(jsonlBytes + docBytes <= 384 * 1024, `fixture/docs budget ${jsonlBytes + docBytes}`);
  assert.equal(attribution.ccBy.size, 580);
  assert.equal(attribution.cc0.size, 18);
  assert.deepEqual(new Set(attribution.ccBy.keys()), new Set(usedCcBy.keys()));
  assert.deepEqual(new Set(attribution.cc0.keys()), new Set(usedCc0.keys()));
  const frozenDocs = {
    "PROVENANCE.md": [8669, "ad27d91cafac63e52ba574d50cad2a939e063198260f77d98966b11ddc7a3d6b"],
    "NOTICE.md": [9575, "5752bc459a5ac5721ff042b5be882a43c0093dbe9a97a49415e6e30087ee4d61"],
    "ATTRIBUTION.md": [18165, "b900282db7afd50118ddb9c5e8bf6113a1d02ec28217d90022b595fc8ddda1df"],
  };
  for (const [name, [size, digest]] of Object.entries(frozenDocs)) {
    const bytes = readFileSync(resolve(fixtureDir, name));
    assert.equal(bytes.length, size, `${name} bytes`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, `${name} digest`);
  }
  for (const row of attributionText.split("\n")) assert.doesNotMatch(row, /\d{4}-\d{2}-\d{2}/);
  assert.match(provenance, /umb-p20-real-context-v1/);
  assert.match(provenance, /umb-p20-real-hint-v1/);
  assert.match(provenance, /2026-12-26T06:36:55Z/);
  assert.match(provenance, /CC-BY-2\.0-FR/);
  assert.match(provenance, /CC0-1\.0/);
  assert.match(provenance, /3–30 tokens/);
  assert.match(provenance, /160 UTF-16/);
  assert.match(provenance, /≥40 real-context rows/);
  assert.match(provenance, /≥20 held-out rows/);
  assert.match(provenance, /excluded|Excluded/);
  for (const hash of ["5f86db739866d0b2950a3fe91bf8d1070843f5c1f9eaf8378eeb84c8877782f4",
    "cfdecc586e863919f49cbcb641e7a34a8b7943fe5403767130be37a58464deca",
    "57e5e7353e4844aaf79472662fa58ac6854fa14a1d7d9f274ae54b7ecb4f5d1b",
    "7888d4195085d25702cd2a0124e614a25ea5d6f33d449fa28b3c765f27dc4fb3",
    "00d60002d7885a77d2d1ff042c8188384e7e6d7b65b80c07e62e917de0804fbf",
    "b0f34e2f181924a7003825336be236ecfb0607f6420f23860c1b02318c21606d",
    "5f618742ccf2485934b2f56573d6b4f61bc7a6ccc6e87e0c12ddb6a47f554cfa",
    "4ad09c5a2e111966483264a45a9f674bb04a652e887a5fc2c1dfe03ce2f22f56",
    "df8c16713e5715a0e1343bc1195004463e7facee08863d3cd709cbf123a74587",
    "6a186386a4c6c2356a57a27946a60ea659c99758ceb52debeb84991ce0672659",
    "e8cecab4e084fa4d9843f66c1dab90c5747057e0bc63a758c406235297b636c7",
    "3c73ed486b6a8b97044ea80063365612596e6e5ea1f143362ccb0725a84eb366"]) {
    assert.ok(provenance.includes(hash), `source hash ${hash}`);
  }
  assert.match(notice, /Tatoeba/);
  assert.match(notice, /licenses\/by\/2\.0\/fr/);
  assert.match(notice, /publicdomain\/zero\/1\.0/);
  assert.match(notice, /CC BY 2\.0 FR/);
  assert.match(attributionText, /licenses\/by\/2\.0\/fr/);
  assert.match(attributionText, /publicdomain\/zero\/1\.0/);
  assert.match(attributionText, /full sentence/i);
  const rootNotice = readFileSync(resolve(root, "NOTICE.txt"), "utf8");
  assert.equal(createHash("sha256").update(rootNotice).digest("hex"),
    "174ea615cec2e8d6738ebe86abd8ff3124f70a43bc1e3ac4d561c9b9834f77a7");
  const release = readFileSync(resolve(root, "scripts/release.py"), "utf8");
  assert.match(release, /"tests\/fixtures\/typing-context-real\/\*"/);
  const attributes = readFileSync(resolve(root, ".gitattributes"), "utf8");
  assert.match(attributes, /^tests\/fixtures\/typing-context-real\/\* text eol=lf$/m);
});

test("real context helpers: deterministic filters, selection and synthetic rerun", () => {
  assert.equal(realSentenceAllowed("The quick brown fox jumps over the lazy dog", "en", { cc0: true }), true);
  assert.equal(realSentenceAllowed("The quick 2 fox jumps over the lazy dog", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("The Quick brown fox jumps over the lazy dog", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("Visit example.com now please", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("Write to user@example today please", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("The quick brown fox\tjumps", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("The quick brown fox\njumps", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("The quick <b>brown</b> fox jumps", "en", { cc0: true }), false);
  assert.equal(realSentenceAllowed("The quick brown fox jumps", "en", { cc0: false, author: "" }), false);
  assert.equal(realSentenceAllowed("The quick brown fox jumps", "en", { cc0: true, author: "" }), true);
  assert.equal(realSentenceAllowed("Der schnelle braune Fuchs springt", "de", {
    cc0: true, known: token => ["der", "schnelle", "braune", "fuchs", "springt"].includes(token),
  }), true);
  assert.equal(realSentenceAllowed("Der schnelle braune Fuchs springt", "de", {
    cc0: true, known: token => ["der", "schnelle", "braune", "fuchs"].includes(token),
  }), false);
  assert.equal(realSentenceAllowed("The quick brown fox", "en", { cc0: true }), true);
  const sentences = [
    { id: 20, text: "We saw a quiet garden before the target word today.", author: "a", cc0: false },
    { id: 10, text: "They read the old story target slowly.", author: "b", cc0: true },
    { id: 30, text: "Target is too early here and rejected.", author: "c", cc0: false },
  ];
  const first = selectRealContext("en", "helo", "target", sentences);
  const second = selectRealContext("en", "helo", "target", [...sentences].reverse());
  assert.deepEqual(first, second);
  assert.ok(first && first.before.length === 5 && first.before.every(word => word === word.toLowerCase()));
  assert.ok(first.key === contextSelectionKey("en", "helo", "target", first.id));
  assert.equal(first.id, [10, 20].sort((a, b) =>
    contextSelectionKey("en", "helo", "target", a).localeCompare(
      contextSelectionKey("en", "helo", "target", b)))[0]);
  assert.notEqual(contextSelectionKey("en", "helo", "target", 10),
    contextSelectionKey("en", "helo", "target", 20));
  const tokens = contextTokens("École déjà vu");
  assert.deepEqual(tokens, ["École", "déjà", "vu"]);
  assert.equal(contextTokens("E\u0301cole")[0], "École");
  const runner = readFileSync(resolve(root, "tests/typing-context-real.mjs"), "utf8");
  assert.doesNotMatch(runner, /https?:\/\//);
  assert.doesNotMatch(runner, /\bfetch\s*\(/);
  assert.doesNotMatch(runner, /node:child_process/);
});
