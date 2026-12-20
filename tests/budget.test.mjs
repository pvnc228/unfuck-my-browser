import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import init from "../dist/generated/umb_wasm.js";
import { admit, currentLedger, validateLimits } from "../dist/budget.js";
import { readUsage, routerPrices } from "../dist/providers.js";

await init({ module_or_path: readFileSync("dist/generated/umb_wasm_bg.wasm") });
const rates = { inputRate: 1000000, outputRate: 2000000, ceiling: 1000, budget: 3048 };
const start = Date.parse("2026-12-27T23:59:59Z");

test("last balance is unavailable to a second caller until settlement", () => {
  const book = currentLedger(undefined, start);
  const settle = admit(book, rates, true);
  assert.equal(book.held, 3048);
  const restored = structuredClone(book);
  assert.equal(admit(restored, rates, true), "budget");
  assert.equal(restored.day, 1);
  settle(restored, { input: 2, output: 3 });
  assert.equal(restored.spent, 8);
  assert.equal(restored.held, 0);
  assert.equal(admit(restored, rates, true), "budget");
  assert.equal(typeof admit(restored, { ...rates, inputRate: 500000 }, true), "function");
  assert.equal(restored.held, 2548);
  assert.equal(restored.spent, 8);
});

test("unknown costs fail closed, local models remain available", () => {
  const book = currentLedger(undefined, start);
  assert.equal(admit(book, { budget: 1 }, true), "unknown");
  assert.equal(admit(book, { ...rates, ceiling: undefined }, true), "unknown");
  admit(book, {}, true);
  assert.equal(admit(book, rates, true), "unknown");
  assert.equal(typeof admit(book, rates, false), "function");
  assert.equal(book.month, 2);
  for (const l of [{ minute: -1 }, { daily: 1.2 }, { inputRate: 1 }, { budget: NaN }, { ceiling: 2**32 }])
    assert.throws(() => validateLimits(l));
});

test("rolling minute spans Monday midnight, prior-month responses cannot refund January", () => {
  const book = currentLedger(undefined, start);
  const settle = admit(book, rates, true);
  assert.equal(admit(book, { daily: 1 }, false), "daily");
  const next = currentLedger(book, start + 1000);
  assert.deepEqual([next.day, next.week, next.month], [0, 0, 1]);
  assert.equal(admit(next, { minute: 1 }, false), "minute");
  assert.equal(typeof admit(currentLedger(next, start + 60000), { minute: 1 }, false), "function");
  const jan = currentLedger(next, Date.UTC(2027, 0, 1));
  assert.deepEqual([jan.month, jan.held], [0, 0]);
  settle(jan, { input: 1, output: 2 });
  assert.equal(jan.spent, 0);
  assert.throws(() => currentLedger(jan, start));
});

test("read complete provider totals including reasoning, reject ambiguous pricing", () => {
  assert.deepEqual(readUsage("gemini", { usageMetadata: { promptTokenCount: 3, totalTokenCount: 11,
    candidatesTokenCount: 2, cachedContentTokenCount: 2 } }), { input: 3, output: 8, cached: 2 });
  const usage = { input_tokens: 2, output_tokens: 4, cache_read_input_tokens: 3 };
  assert.deepEqual(readUsage("anthropic", { usage }), { input: 5, output: 4, cached: 3 });
  assert.equal(readUsage("anthropic", { usage: { ...usage, cache_creation_input_tokens: 1 } }), undefined);
  for (const completion_tokens of [-1, null, 2.5, 2**32, undefined])
    assert.equal(readUsage("openai", { usage: { prompt_tokens: 4, completion_tokens } }), undefined);
});

test("price lookup sends no key, model or draft and converts per-token decimals", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/models");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    assert.equal(options.body, undefined);
    return Response.json({ data: [{ id: "fixture", context_length: 8192,
      pricing: { prompt: "0.0000001", completion: "0" } }] });
  });
  assert.deepEqual(await routerPrices("fixture"), { inputRate: 0.1, outputRate: 0, cacheRate: undefined, ceiling: 8192 });
  await assert.rejects(routerPrices("absent"));
});

test("explicit free rates are known, missing rates are not", () => {
  const book = currentLedger(undefined, start);
  const free = { ...rates, inputRate: 0, outputRate: 0, budget: 1 };
  validateLimits(free);
  const settle = admit(book, free, true);
  assert.equal(book.unknown, 0);
  settle(book, { input: 5, output: 9 });
  assert.equal(book.unknown, 0);
  assert.equal(book.spent, 0);
  assert.equal(typeof admit(book, { ...rates, outputRate: 0 }, true), "function");
  assert.equal(book.held, 1000);
});

test("cache reads replace ordinary input once, at the reserved or lower rate", () => {
  const usage = cached_tokens => readUsage("openai", { usage: { prompt_tokens: 10,
    completion_tokens: 2, prompt_tokens_details: { cached_tokens } } });
  for (const bad of [11, -1, null, 0.1]) assert.equal(usage(bad), undefined);
  for (const [cacheRate, spent] of [[undefined, 14], [0, 6], [500000, 10], [2000000, 22]]) {
    const book = currentLedger(undefined, start);
    const settle = admit(book, { ...rates, budget: 4048, cacheRate }, true);
    assert.equal(book.held, cacheRate === 2000000 ? 4048 : 3048);
    settle(book, usage(8));
    assert.equal(book.spent, spent);
    assert.equal(book.held, 0);
  }
  assert.throws(() => validateLimits({ ...rates, cacheRate: -1 }));
});
