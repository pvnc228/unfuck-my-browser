import assert from "node:assert/strict";
import test from "node:test";
import { endpoint, generate } from "../dist/providers.js";

const provider = (kind, model, base = "", key = "") => ({ kind, model, base, key });

function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", ...headers }
  });
}

test("endpoints have fixed provider paths and narrowly validated bases", () => {
  assert.equal(endpoint(provider("openai", "vendor/model-v1", "https://api.example.test/openai/v1/", "fictional-key")).href,
    "https://api.example.test/openai/v1/chat/completions");
  assert.equal(endpoint(provider("anthropic", "claude-3-7-sonnet-latest")).href,
    "https://api.anthropic.com/v1/messages");
  assert.equal(endpoint(provider("gemini", "gemini-2.0-flash")).href,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent");
  assert.equal(endpoint(provider("ollama", "llama3.2:3b", "http://127.0.0.1:11434/")).href,
    "http://127.0.0.1:11434/api/chat");
  assert.equal(endpoint(provider("llama", "local-model", "http://127.0.0.1:8080")).href,
    "http://127.0.0.1:8080/v1/chat/completions");

  for (const bad of [
    provider("openai", "gpt-4o-mini", ""),
    provider("openai", "gpt-4o-mini", "http://api.example.test/v1"),
    provider("openai", "gpt-4o-mini", "https://user:pass@api.example.test/v1"),
    provider("openai", "gpt-4o-mini", "https://@api.example.test/v1"),
    provider("openai", "gpt-4o-mini", "https://api.example.test/v1?"),
    provider("openai", "gpt-4o-mini", "https://api.example.test/v1#"),
    provider("openai", "gpt-4o-mini", "https://api.example.test/a/../v1"),
    provider("openai", "gpt-4o-mini", "https:\\api.example.test/v1"),
    provider("anthropic", "claude-3-7-sonnet-latest", "https://attacker.example.test"),
    provider("gemini", "gemini-2.0-flash", "https://attacker.example.test"),
    provider("ollama", "llama3.2:3b", "http://localhost:11434"),
    provider("ollama", "llama3.2:3b", "http://127.0.0.2:11434"),
    provider("ollama", "llama3.2:3b", "http://127.0.0.1"),
    provider("ollama", "llama3.2:3b", "http://127.0.0.1:0"),
    provider("ollama", "llama3.2:3b", "http://127.0.0.1:65536"),
    provider("ollama", "llama3.2:3b", "http://127.0.0.1:11434/path"),
    provider("llama", "local-model", "http://user@127.0.0.1:8080"),
    provider("llama", "local-model", "http://127.0.0.1:8080?query=1"),
    provider("builtin", "local-model")
  ]) assert.throws(() => endpoint(bad), /invalid provider configuration/);

  for (const model of ["", " bad", "bad ", "../escape", "bad/model", "bad?model", "bad#model", "a".repeat(129)]) {
    assert.throws(() => endpoint(provider("gemini", model)), /invalid provider configuration/);
  }
  assert.throws(() => endpoint(provider("ollama", "llama3.2:3b", "http://127.0.0.1:11434", "should-not-be-sent")),
    /invalid provider configuration/);
  assert.throws(() => endpoint(provider("openai", "gpt-4o-mini", "https://api.example.test/v1", "bad\r\nheader")),
    /invalid provider configuration/);
});

test("upstream pins stay in the compatible model field only", async t => {
  const base = "https://polza.ai/api/v1";
  const model = "deepseek/deepseek-v4.1-flash-1214@provider=deepseek";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(String(url), base + "/chat/completions");
    assert.equal(JSON.parse(init.body).model, model);
    return jsonResponse({ choices: [{ message: { content: "ok" } }] });
  });
  assert.equal(await generate(provider("openai", model, base), "test", new AbortController().signal), "ok");
  for (const suffix of ["", "a/b", "a?b", "a&other=x", "a@provider=b", "a b", "a#b", "a\n", "a".repeat(128)]) {
    assert.throws(() => endpoint(provider("openai", "vendor/model@provider=" + suffix, base)));
  }
  for (const kind of ["ollama", "llama", "gemini", "anthropic"]) {
    assert.throws(() => endpoint(provider(kind, "model@provider=abc", kind === "ollama" || kind === "llama" ? "http://127.0.0.1:8080" : "")));
  }
});

test("all provider contracts use exact requests and parse their response envelopes", async t => {
  const entries = [
    {
      provider: provider("openai", "vendor/model-v1", "https://api.example.test/openai/v1", "fictional-openai-key"),
      url: "https://api.example.test/openai/v1/chat/completions",
      headers: {
        accept: "application/json",
        authorization: "Bearer fictional-openai-key",
        "content-type": "application/json"
      },
      body: {
        model: "vendor/model-v1", messages: [{ role: "user", content: "synthetic draft" }],
        max_tokens: 1024, stream: false
      },
      response: { choices: [{ message: { role: "assistant", content: "openai reply" } }] },
      result: "openai reply"
    },
    {
      provider: provider("anthropic", "claude-3-7-sonnet-latest", "", "fictional-anthropic-key"),
      url: "https://api.anthropic.com/v1/messages",
      headers: {
        accept: "application/json",
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "x-api-key": "fictional-anthropic-key"
      },
      body: {
        model: "claude-3-7-sonnet-latest", max_tokens: 1024,
        messages: [{ role: "user", content: "synthetic draft" }], stream: false
      },
      response: { content: [{ type: "text", text: "anthropic " }, { type: "text", text: "reply" }] },
      result: "anthropic reply"
    },
    {
      provider: provider("gemini", "gemini-2.0-flash", "", "fictional-gemini-key"),
      url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "x-goog-api-key": "fictional-gemini-key"
      },
      body: {
        contents: [{ role: "user", parts: [{ text: "synthetic draft" }] }],
        generationConfig: { maxOutputTokens: 1024 }
      },
      response: { candidates: [{ content: { parts: [{ text: "gemini reply" }] } }] },
      result: "gemini reply"
    },
    {
      provider: provider("ollama", "llama3.2:3b", "http://127.0.0.1:11434"),
      url: "http://127.0.0.1:11434/api/chat",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: {
        model: "llama3.2:3b", messages: [{ role: "user", content: "synthetic draft" }],
        options: { num_predict: 1024 }, stream: false
      },
      response: { message: { role: "assistant", content: "ollama reply" }, done: true },
      result: "ollama reply"
    },
    {
      provider: provider("llama", "local-model", "http://127.0.0.1:8080"),
      url: "http://127.0.0.1:8080/v1/chat/completions",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: {
        model: "local-model", messages: [{ role: "user", content: "synthetic draft" }],
        max_tokens: 1024, stream: false
      },
      response: { choices: [{ message: { role: "assistant", content: "llama reply" } }] },
      result: "llama reply"
    }
  ];

  let fetchCalls = 0;
  const mockedFetch = t.mock.method(globalThis, "fetch", (input, init) => {
    const entry = entries[fetchCalls++];
    assert.ok(entry, "unexpected provider request");
    assert.equal(String(input), entry.url);
    assert.equal(init.method, "POST");
    assert.deepEqual(Object.fromEntries(new Headers(init.headers)), entry.headers);
    assert.deepEqual(JSON.parse(init.body), entry.body);
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal(init.referrer, "");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.signal instanceof AbortSignal, true);
    return Promise.resolve(jsonResponse(entry.response));
  });

  for (const entry of entries) {
    const controller = new AbortController();
    const pending = generate(entry.provider, "synthetic draft", controller.signal);
    assert.equal(fetchCalls, mockedFetch.mock.callCount(), "fetch starts before generate yields");
    assert.equal(fetchCalls, entries.indexOf(entry) + 1);
    assert.equal(await pending, entry.result);
  }
  assert.equal(fetchCalls, entries.length);
});

test("provider failures, malformed envelopes and oversized output stay bounded", async t => {
  const p = provider("openai", "gpt-4o-mini", "https://api.example.test/v1");
  let lastResponse;
  t.mock.method(globalThis, "fetch", () => Promise.resolve(lastResponse));

  lastResponse = new Response("synthetic secret diagnostic", { status: 503 });
  await assert.rejects(generate(p, "synthetic draft", new AbortController().signal), error => {
    assert.equal(error.message, "provider HTTP 503");
    assert.doesNotMatch(error.message, /synthetic secret/);
    return true;
  });

  lastResponse = new Response("not json", { status: 200 });
  await assert.rejects(generate(p, "synthetic draft", new AbortController().signal),
    { message: "invalid provider response" });
  lastResponse = jsonResponse({ choices: [] });
  await assert.rejects(generate(p, "synthetic draft", new AbortController().signal),
    { message: "invalid provider response" });

  let cancelled = false;
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); },
    cancel() { cancelled = true; }
  });
  lastResponse = new Response(oversized, { status: 200 });
  await assert.rejects(generate(p, "synthetic draft", new AbortController().signal),
    { message: "provider response too large" });
  assert.equal(cancelled, true);
});

test("abort signal is passed to fetch and aborts the pending request", async t => {
  t.mock.method(globalThis, "fetch", (_input, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  const controller = new AbortController();
  const pending = generate(provider("openai", "gpt-4o-mini", "https://api.example.test/v1"),
    "synthetic draft", controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("official OpenAI endpoint uses the completion limit", async t => {
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.max_completion_tokens, 1024);
    assert.ok(!("max_tokens" in body));
    return jsonResponse({ choices: [{ message: { content: "" } }] });
  });
  assert.equal(await generate(provider("openai", "fixture", "https://api.openai.com/v1"),
    "draft", new AbortController().signal), "");
});
