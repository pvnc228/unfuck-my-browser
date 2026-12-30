import test from "node:test";
import assert from "node:assert/strict";
import { exportPack, maxPackBytes, mergePack, normalizeHost, PackError, parseDomainLines, parsePack } from "../dist/packs.js";
import { presets } from "../dist/presets.js";
import { setLanguage, t } from "../dist/messages.js";

const valid = {
  format: "umb.site-rules",
  version: 1,
  rules: [{ host: "example.org", instruction: "Use a concise tone." }]
};

function rejects(value, message) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  assert.throws(() => parsePack(text), Error, message);
}

test("valid packs, optional metadata and UTF-8 size bounds", () => {
  const parsed = parsePack(JSON.stringify({
    ...valid, name: "  Work wording  ", description: " Optional short note "
  }));
  assert.deepEqual(parsed, {
    name: "Work wording",
    description: "Optional short note",
    rules: [{ host: "example.org", instruction: "Use a concise tone.", line: "example.org Use a concise tone." }]
  });
  for (const key of ["name", "description"]) {
    const plain = parsePack(JSON.stringify(valid));
    assert.equal(Object.hasOwn(plain, key), false);
  }
  const full = parsePack(JSON.stringify({
    ...valid, name: "a".repeat(64), description: "b".repeat(280)
  }));
  assert.equal(full.name.length, 64);
  assert.equal(full.description.length, 280);

  const base = JSON.stringify(valid);
  const exact = base + " ".repeat(maxPackBytes - Buffer.byteLength(base));
  assert.equal(Buffer.byteLength(exact), 16384);
  assert.equal(parsePack(exact).rules[0].line, "example.org Use a concise tone.");
  rejects(exact + " ", "16,385 bytes");

  const wide = JSON.stringify({
    ...valid, rules: [{ host: "example.org", instruction: "ж".repeat(9000) }]
  });
  assert.ok(wide.length < maxPackBytes && Buffer.byteLength(wide) > maxPackBytes);
  rejects(wide, "UTF-8 byte length");
});

test("host and line grammar matches existing domains normalization", () => {
  assert.equal(normalizeHost("Example.COM"), "example.com");
  assert.equal(normalizeHost("Bücher.example"), "xn--bcher-kva.example");
  for (const [host, normalized] of [
    ["Example.COM", "example.com"],
    ["Bücher.example", "xn--bcher-kva.example"],
    ["  example.org  ", "example.org"]
  ]) {
    const canonical = parseDomainLines(`${host}  Use   it`)[0];
    const packed = parsePack(JSON.stringify({
      ...valid, rules: [{ host, instruction: "  Use   it  " }]
    })).rules[0].line;
    assert.equal(packed, canonical);
    assert.equal(packed, `${normalized} Use   it`);
  }
});

test("host normalization rejects wildcard, invalid characters and browser-encoded hosts", () => {
  const invalid = [
    "*.example.org", "example.*", "exa*mple.org", "%2A.example.org",
    'b"d.example.org', "b'd.example.org", "b`d.example.org",
    "x<y.example.org", "x>y.example.org",
    "example.org/path", "example.org\\x", "user@example.org", "example.org?x",
    "example.org#x", "example.org:8080", "exa%6Dple.org", "exa%2Ample.org",
    "example.org;x", "example.org,x", "example.org|evil", "example.org^x",
    "example.org[1]", "example.org{1}", "example.org(1)", "example.org=1",
    "example.org&x", "example.org$x", "example.org!x", "example.org+x", "example.org~x",
    "example.org_extra", "exa mple.org", "exa\tmple.org", "exa\nmple.org",
    "exa\rmple.org", "exa\u0000mple.org", "exa\u001fmple.org", "exa\u007fmple.org",
    "exa\u0085mple.org", "exa\u00a0mple.org",
    "example.org.", ".example.org", "example..org", "-example.org", "example-.org",
    "example.-org", "", "   "
  ];
  for (const host of invalid) {
    assert.throws(() => normalizeHost(host), Error, `normalizeHost ${JSON.stringify(host)}`);
    rejects({ ...valid, rules: [{ host, instruction: "Use" }] }, `parsePack ${JSON.stringify(host)}`);
    if (!/\s/.test(host)) {
      assert.throws(() => parseDomainLines(`${host} Use`), Error, `parseDomainLines ${JSON.stringify(host)}`);
      assert.throws(() => exportPack(`${host} Use`), Error, `exportPack ${JSON.stringify(host)}`);
    }
  }
  for (const [host, normalized] of [
    ["Example.COM", "example.com"],
    ["Bücher.example", "xn--bcher-kva.example"],
    ["xn--bcher-kva.example", "xn--bcher-kva.example"],
    ["sub.example.org", "sub.example.org"],
    ["localhost", "localhost"],
    ["127.0.0.1", "127.0.0.1"]
  ]) {
    assert.equal(normalizeHost(host), normalized);
    assert.equal(parseDomainLines(`${host} Use`)[0], `${normalized} Use`);
  }
});

test("parsePack rejects invalid envelopes, metadata, strings, hosts and duplicates", () => {
  for (const text of ["", "{", "null", "[]", '"text"', "1", "true", "{]"]) {
    assert.throws(() => parsePack(text), Error, text);
  }
  for (const patch of [
    { format: "umb.site-rules " }, { format: 1 }, { version: 2 }, { version: "1" },
    { version: true }, { rules: [] }, { rules: {} }, { rules: null },
    { rules: [null] }, { rules: ["example.org Use"] }, { rules: [[]] },
    { rules: [{ host: "example.org" }] }, { rules: [{ instruction: "Use" }] },
    { rules: [{ host: "example.org", instruction: "Use", extra: 1 }] },
    { rules: [{ host: 1, instruction: "Use" }] }, { rules: [{ host: "example.org", instruction: null }] },
    { name: 1 }, { name: null }, { name: "" }, { name: "   " }, { name: "a".repeat(65) },
    { description: 1 }, { description: null }, { description: [] }, { description: "" },
    { description: "   " }, { description: "a".repeat(281) }
  ]) {
    rejects({ ...valid, ...patch }, JSON.stringify(patch));
  }
  const { format, ...noFormat } = valid;
  rejects(noFormat, "missing format");
  const { rules, ...noRules } = valid;
  rejects({ format, version: 1, ...noRules }, "missing rules");
  for (const key of ["mode", "trigger", "apiAuto", "sites", "context", "presets", "provider", "budget", "extra"]) {
    rejects({ ...valid, [key]: key }, `unknown envelope key ${key}`);
  }
  for (const key of ["mode", "trigger", "apiAuto", "sites", "context", "extra"]) {
    rejects({ ...valid, rules: [{ ...valid.rules[0], [key]: 1 }] }, `unknown rule key ${key}`);
  }
  for (const host of [
    "", "   ", "*.example.org", "example.*", "example.org/path", "example.org:8080",
    "user@example.org", "example.org.", "exa%6Dple.org", "example.org?x", "example.org#x",
    "example.org\\x", "exa mple.org", "exa\tmple.org"
  ]) {
    rejects({ ...valid, rules: [{ host, instruction: "Use" }] }, `host ${JSON.stringify(host)}`);
  }
  for (const instruction of ["", "   ", "\t"]) {
    rejects({ ...valid, rules: [{ host: "example.org", instruction }] }, "empty instruction");
  }
  for (const bad of ["\r", "\n", "\u2028", "\u2029"]) {
    rejects({ ...valid, name: "Name" + bad + "x" }, `name ${JSON.stringify(bad)}`);
    rejects({ ...valid, description: "Desc" + bad }, `description ${JSON.stringify(bad)}`);
    rejects({ ...valid, rules: [{ host: "example.org", instruction: "Use" + bad + "it" }] },
      `instruction ${JSON.stringify(bad)}`);
    rejects({ ...valid, rules: [{ host: "exa" + bad + "mple.org", instruction: "Use" }] },
      `host ${JSON.stringify(bad)}`);
  }
  for (const bad of ["\uD800", "\uDC00"]) {
    rejects({ ...valid, name: "A" + bad }, "name lone surrogate");
    rejects({ ...valid, description: "A" + bad }, "description lone surrogate");
    rejects({ ...valid, rules: [{ host: "example.org", instruction: "A" + bad }] },
      "instruction lone surrogate");
    rejects({ ...valid, rules: [{ host: "a" + bad + ".org", instruction: "A" }] },
      "host lone surrogate");
  }
  rejects({ ...valid, rules: [
    { host: "Example.org", instruction: "Use it" },
    { host: "example.org", instruction: "Use it" }
  ] }, "duplicate canonical rule");
  const sameHost = parsePack(JSON.stringify({ ...valid, rules: [
    { host: "example.org", instruction: "First" },
    { host: "example.org", instruction: "Second" }
  ] }));
  assert.equal(sameHost.rules.length, 2);
});

test("mergePack appends in order, dedupes exact lines and reports preset replacements", () => {
  const pack = parsePack(JSON.stringify({
    ...valid, rules: [
      { host: "zeta.example", instruction: "Existing rule" },
      { host: "Example.org", instruction: "Custom one" },
      { host: "example.org", instruction: "Custom two" },
      { host: "alpha.example", instruction: "New rule" }
    ]
  }));
  const merged = mergePack(pack, "zeta.example Existing rule\nExample.org Custom one", "", false);
  assert.equal(merged.domains,
    "zeta.example Existing rule\nexample.org Custom one\nexample.org Custom two\nalpha.example New rule");
  assert.deepEqual(merged.rules.map(rule => [rule.line, rule.present]), [
    ["zeta.example Existing rule", true],
    ["example.org Custom one", true],
    ["example.org Custom two", false],
    ["alpha.example New rule", false]
  ]);
  assert.deepEqual(merged.replaced, []);
  const reason = expected => error => error instanceof PackError && error.reason === expected;
  assert.throws(() => mergePack(pack, "example.org", "", false), reason("rules"));
  assert.throws(() => mergePack(pack, "bad/host Rule", "", false), reason("rules"));

  const github = presets.split("\n").find(line => line.startsWith("github.com "));
  const reddit = presets.split("\n").find(line => line.startsWith("www.reddit.com "));
  const presetPack = parsePack(JSON.stringify({
    ...valid, rules: [
      { host: "github.com", instruction: "Pack rule" },
      { host: "github.com", instruction: "Second pack rule" },
      { host: "other.example", instruction: "No preset" },
      { host: "sub.github.com", instruction: "Exact only" }
    ]
  }));
  const noted = mergePack(presetPack, "", presets, false);
  assert.deepEqual(noted.replaced, [{ host: "github.com", lines: [github] }]);
  assert.equal(noted.domains, [
    "github.com Pack rule", "github.com Second pack rule", "other.example No preset", "sub.github.com Exact only"
  ].join("\n"));
  assert.deepEqual(mergePack(presetPack, "", presets, true).replaced, []);
  assert.deepEqual(mergePack(presetPack, "github.com Existing custom", presets, false).replaced, []);
  assert.deepEqual(mergePack(presetPack, "github.com Pack rule", presets, false).replaced, []);

  const redditPack = parsePack(JSON.stringify({
    ...valid, rules: [{ host: "www.reddit.com", instruction: "Pack rule" }]
  }));
  assert.deepEqual(mergePack(redditPack, "", presets, false).replaced,
    [{ host: "www.reddit.com", lines: [reddit] }]);
  const edited = "github.com Edited preset\ngithub.com Second preset\n";
  assert.deepEqual(mergePack(presetPack, "", edited, false).replaced,
    [{ host: "github.com", lines: ["github.com Edited preset", "github.com Second preset"] }]);
});

test("mergePack enforces 8,192 UTF-16 units after append", () => {
  const pack = parsePack(JSON.stringify({
    ...valid, rules: [{ host: "b.example", instruction: "New" }]
  }));
  const line = "b.example New";
  const existing = "a.example " + "x".repeat(8192 - 1 - line.length - "a.example ".length);
  assert.equal(existing.length + 1 + line.length, 8192);
  const merged = mergePack(pack, existing, "", false);
  assert.equal(merged.domains.length, 8192);
  assert.equal(merged.domains, existing + "\n" + line);
  assert.equal((existing + "x").length + 1 + line.length, 8193);
  assert.throws(() => mergePack(pack, existing + "x", "", false),
    error => error instanceof PackError && error.reason === "limit");
});

test("exportPack emits only the v1 envelope and rejects empty or invalid rules", () => {
  const domains = "  Example.COM   Use   concise  \n\nmail.google.com Formal\nBücher.example Nutze Beispiele";
  const text = exportPack(domains);
  const data = JSON.parse(text);
  assert.deepEqual(Object.keys(data), ["format", "version", "rules"]);
  assert.equal(data.format, "umb.site-rules");
  assert.equal(data.version, 1);
  assert.deepEqual(data.rules, [
    { host: "example.com", instruction: "Use   concise" },
    { host: "mail.google.com", instruction: "Formal" },
    { host: "xn--bcher-kva.example", instruction: "Nutze Beispiele" }
  ]);
  assert.ok(text.includes('\n  "format"'));
  assert.deepEqual(parsePack(text).rules.map(rule => rule.line), parseDomainLines(domains));
  assert.throws(() => exportPack(""));
  assert.throws(() => exportPack(" \n\n "));
  assert.throws(() => exportPack("example.org"));
  assert.throws(() => exportPack("bad/host Use"));
  assert.throws(() => exportPack("example.org Bad\uD800"));
  assert.throws(() => exportPack("example.org Bad\u2028Split"));
});

test("exportPack rejects duplicate canonical rules and oversized UTF-8 output", () => {
  const reason = expected => error => error instanceof PackError && error.reason === expected;
  assert.throws(() => exportPack("example.org Use\nExample.Org  Use"), reason("duplicate"));
  const many = Array.from({ length: 240 }, (_, index) => `h${index}.example Use`).join("\n");
  assert.ok(many.length <= 8192);
  assert.throws(() => exportPack(many), reason("size"));
  const long = "example.org " + "é\"".repeat(4090);
  assert.equal(long.length, 8192);
  assert.throws(() => exportPack(long), reason("size"));
  const roundTrip = exportPack("example.org Use\nother.example Brief");
  assert.deepEqual(parsePack(roundTrip).rules.map(rule => rule.line),
    ["example.org Use", "other.example Brief"]);
});

test("pack messages exist in all six languages with literal values preserved", () => {
  const languages = ["en", "ru", "de", "fr", "es", "it"];
  for (const key of [
    "packs.importError", "packs.applied", "packs.exportError",
    "packs.invalidRules", "packs.limit", "packs.exportDuplicate", "packs.exportSize"
  ]) {
    const seen = new Set();
    for (const lang of languages) {
      setLanguage(lang);
      const text = t(key);
      assert.ok(text.trim() && !text.includes("{"), `${key} ${lang}: ${text}`);
      seen.add(text);
    }
    assert.equal(seen.size, 6, key);
  }
  const rule = "example.org $& {host} Use";
  const present = new Set();
  const replaced = new Set();
  for (const lang of languages) {
    setLanguage(lang);
    const line = t("packs.present", { rule });
    assert.ok(line.includes(rule), `${lang} present`);
    present.add(line);
    const note = t("packs.replacePreset", { host: "example.org", preset: rule });
    assert.ok(note.includes("example.org") && note.includes(rule), `${lang} replacePreset`);
    replaced.add(note);
  }
  assert.equal(present.size, 6);
  assert.equal(replaced.size, 6);
});
