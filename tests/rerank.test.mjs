import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import init, { Reranker } from "../dist/generated/umb_wasm.js";
import { orderedCandidates } from "../dist/dictionary.js";

const bytes = readFileSync("dist/rerank.bin");
assert.equal(bytes.length, 1891123);
assert.equal(createHash("sha256").update(bytes).digest("hex"), "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39");
await init({ module_or_path: readFileSync("dist/generated/umb_wasm_bg.wasm") });
const table = new Reranker(new Uint8Array(bytes));

test("compiled context table ranks equal-distance gains, vetoes farther winners and keeps order without evidence", () => {
  const opts = values => values.slice();
  assert.deepEqual(
    table.rerank("kanns", "du", opts(["banns", "kanas", "kanes", "kann", "kannst"])),
    ["kannst", "banns", "kanas", "kanes", "kann"],
  );
  assert.deepEqual(
    table.rerank("видете", "вы", opts(["ведете", "видаете", "видеть", "видите", "идете"])),
    ["видите", "ведете", "видаете", "видеть", "идете"],
  );
  assert.deepEqual(
    table.rerank("perecchie", "visto", opts(["parecchie", "petecchie", "orecchie", "parecchio"])),
    ["parecchie", "petecchie", "orecchie", "parecchio"],
  );
  assert.deepEqual(table.rerank("kanns", "", opts(["banns", "kanas", "kanes", "kann", "kannst"])), ["banns", "kanas", "kanes", "kann", "kannst"]);
  assert.deepEqual(table.rerank("kanns", "du", opts(["banns"])), ["banns"]);
  assert.deepEqual(table.rerank("KANNS", "DU", opts(["banns", "kannst"])), ["kannst", "banns"]);
  assert.deepEqual(orderedCandidates(table, "kanns", "du", ["banns", "kanas", "kanes", "kann", "kannst"]), ["kannst", "banns", "kanas", "kanes", "kann"]);
  assert.deepEqual(orderedCandidates(null, "kanns", "du", ["banns", "kannst"]), ["banns", "kannst"]);
  assert.deepEqual(orderedCandidates({ rerank: () => ["only"] }, "kanns", "du", ["banns", "kannst"]), ["banns", "kannst"]);
  table.free();
});

test("packaged table, notices, attribution index and build/release bindings", async () => {
  const digest = "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39";
  const source = readFileSync("extension/rerank.bin");
  assert.equal(source.length, 1891123);
  assert.equal(createHash("sha256").update(source).digest("hex"), digest);
  assert.equal(readFileSync("dist/rerank.bin").length, 1891123);
  assert.equal(createHash("sha256").update(readFileSync("dist/rerank.bin")).digest("hex"), digest);
  const notice = readFileSync("extension/rerank.NOTICE.txt", "utf8");
  assert.equal(createHash("sha256").update(notice).digest("hex"), "77c863ac380c7dec11d9dce4d331a009861205932b4551388eec41a20efa5af8");
  assert.match(notice, new RegExp(digest));
  assert.match(notice, /Tatoeba/);
  assert.match(notice, /CC BY 2\.0 FR/);
  assert.match(notice, /CC0/);
  assert.match(notice, /4437976 rows: 4355173 credited CC-BY rows, 50354 verified CC0 rows, 32449 missing-author rows/);
  assert.match(notice, /Credited public Tatoeba usernames: 9836\./);
  assert.equal(readFileSync("extension/rerank.NOTICE.txt", "utf8"), readFileSync("dist/rerank.NOTICE.txt", "utf8"));
  const attribution = readFileSync("ATTRIBUTION.md", "utf8");
  assert.equal(createHash("sha256").update(attribution).digest("hex"), "14c5a103e01b5c533d1646261d9840a64e7967421e0b30d1b9ed23ae1efe824d");
  assert.match(attribution, /Total credited public usernames: 9836\./);
  assert.match(attribution, /Creative Commons Attribution 2\.0 France/);
  assert.match(attribution, /CC0/);
  assert.doesNotMatch(attribution, /<script/i);
  const tableLines = attribution.split("\n").filter(line => line.startsWith("|"));
  assert.equal(tableLines.length, 9838);
  assert.equal(tableLines[0], "| Contributor (public Tatoeba username) | Role for this table |");
  assert.equal(tableLines[1], "|---|---|");
  const rows = tableLines.slice(2).map(line => /^\| `([^`]+)` \| (Direct pair|Denominator|Conservative pool) \|$/.exec(line));
  assert.ok(rows.every(Boolean));
  assert.equal(rows.length, 9836);
  assert.equal(new Set(rows.map(row => row[1])).size, 9836);
  assert.equal(rows.filter(row => row[2] === "Direct pair").length, 9715);
  assert.equal(rows.filter(row => row[2] === "Denominator").length, 109);
  assert.equal(rows.filter(row => row[2] === "Conservative pool").length, 12);
  const rootNotice = readFileSync("NOTICE.txt", "utf8");
  assert.match(rootNotice, /Tatoeba/);
  assert.match(rootNotice, /ATTRIBUTION\.md/);
  assert.match(rootNotice, /9,836/);
  const build = readFileSync("scripts/build.mjs", "utf8");
  assert.match(build, /rerank\.bin/);
  assert.match(build, /rerank\.NOTICE\.txt/);
  assert.match(build, new RegExp(digest));
  const release = readFileSync("scripts/release.py", "utf8");
  for (const name of ["rerank.bin", "rerank.NOTICE.txt", "ATTRIBUTION.md", "context_table.py", "context-table.md"]) {
    assert.match(release, new RegExp(name.replace(".", "\\.")));
  }
  assert.match(release, new RegExp(digest));
  assert.match(readFileSync("scripts/context_table.py", "utf8"), /EXPECTED_TABLE/);
  assert.match(readFileSync("docs/context-table.md", "utf8"), new RegExp(digest));
});
