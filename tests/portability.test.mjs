import test from "node:test";
import assert from "node:assert/strict";
import { apply, decode, encode, fields, portable, synced } from "../dist/portability.js";
import { locale } from "../dist/languages.js";

test("regional locale, unsupported fallback and manual override", () => {
  assert.equal(locale("auto", "fr-CA"), "fr");
  assert.equal(locale("auto", "ja"), "en");
  assert.equal(locale("it", "de"), "it");
});

test("strict settings envelope, exact fields and bounded values", () => {
  assert.deepEqual(decode(encode(portable)), portable);
  assert.equal(JSON.parse(encode(portable)).version, 2);
  assert.equal(Object.keys(JSON.parse(encode(portable)).settings).length, 7);
  const legacy = { ...portable };
  delete legacy.candidates;
  assert.deepEqual(decode(JSON.stringify({ version: 1, settings: legacy })), portable);
  for (const patch of [{ secret: "fictional" }, { language: "xyz" }, { seconds: -1 },
    { seconds: 2 ** 32 }, { seconds: 1.2 }, { automatic: 0 }, { warnings: null },
    { dictionaries: "" }, { dictionaries: "en,en" }, { dictionaries: "en,private" }, { mode: "ai" },
    { candidates: "yes" }, { candidates: 1 }, { candidates: null }]) {
    assert.throws(() => decode(JSON.stringify({version: 2, settings: {...portable, ...patch}})));
    assert.throws(() => decode(JSON.stringify({version: 1, settings: {...legacy, ...patch}})));
  }
  for (const text of ["{", " ".repeat(4096) + encode(portable),
    JSON.stringify({version: 3, settings: portable}),
    JSON.stringify({version: 2, settings: legacy}),
    JSON.stringify({version: 1, settings: portable}),
    JSON.stringify({version: 1, settings: legacy, extra: 1}),
    JSON.stringify({version: 2, settings: portable, secret: 1})])
    assert.throws(() => decode(text));
  for (const key of fields) assert.throws(() => encode({...portable, [key]: undefined}));
});

test("two clients, stale conflict, unrelated changes, quota and invalid sync", async () => {
  const remote = {};
  let here = {...portable};
  globalThis.chrome = {storage: {
    local: { get: async () => ({...here}), set: async patch => Object.assign(here, patch) },
    sync: { get: async () => ({...remote}), set: async patch => Object.assign(remote, patch) }
  }};
  const a = {...portable, language: "de"};
  const b = {...portable, seconds: 10, language: "fr"};
  here = a;
  await apply("push", ["language"], a, {});
  here = b;
  await apply("push", ["seconds"], b, {});
  await assert.rejects(apply("push", ["language"], b, {}));
  assert.deepEqual(await synced(), {seconds: 10, language: "de"});
  await apply("pull", ["language"], b, await synced());
  assert.equal(here.language, "de");
  chrome.storage.sync.set = async () => { throw Error("quota"); };
  await assert.rejects(apply("push", ["automatic"], here, await synced()), /quota/);
  remote["umb.v1.candidates"] = true;
  assert.deepEqual(await synced(), {seconds: 10, language: "de", candidates: true});
  remote["umb.v1.candidates"] = "yes";
  await assert.rejects(synced(), /Invalid sync value/);
  remote["umb.v1.mode"] = "unknown";
  await assert.rejects(synced());
  assert.equal(here.mode, "tab");
  assert.equal(here.candidates, false);
});

test("competing confirmations cannot both replace the same local value", async () => {
  const values = {...portable};
  globalThis.chrome = {storage: {local: {
    get: async () => ({...values}),
    set: async patch => Object.assign(values, patch)
  }}};
  const results = await Promise.allSettled([42, 87].map(seconds =>
    apply("file", ["seconds"], portable, {...portable, seconds})));
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected"]);
  assert.equal(values.seconds, 42);
});

test("model approval retains literal user strings in every locale", async () => {
  const {setLanguage, t} = await import("../dist/messages.js");
  for (const lang of ["en", "de", "es", "it", "fr", "ru"]) {
    setLanguage(lang);
    const model = "$& {host} $$";
    const text = t("models.preview.masked", {host: "example.org", target: "test.invalid", model});
    assert.ok(text.includes("example.org → test.invalid · " + model), lang);
  }
});
