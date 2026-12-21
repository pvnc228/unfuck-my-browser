export type Provider = {
  kind: string;
  model: string;
  base: string;
  key: string;
};

const MAX_MODEL_ID = 128;
const MAX_BASE_URL = 2048;
const MAX_API_KEY = 8192;
const MAX_RESPONSE_BYTES = 1024 * 1024;
export const MAX_OUTPUT_TOKENS = 1024;
const ANTHROPIC_VERSION = "2023-06-01";

type NetworkProvider = "openai" | "anthropic" | "gemini" | "ollama" | "llama";

function invalidConfiguration(): never {
  throw new Error("invalid provider configuration");
}

function isNetworkProvider(kind: string): kind is NetworkProvider {
  return kind === "openai" || kind === "anthropic" || kind === "gemini" ||
    kind === "ollama" || kind === "llama";
}

function validModelId(kind: NetworkProvider, model: string): boolean {
  if (model.length === 0 || model.length > MAX_MODEL_ID || !model.isWellFormed()) return false;

  // Compatible gateways such as Polza read the upstream pin in the JSON
  // model field. Strip it only for validation, never from the wire value.
  if (kind === "openai") model = model.replace(/@provider=[A-Za-z0-9][A-Za-z0-9._-]*$/, "");

  // OpenAI-compatible and local registries commonly use a namespace/model form.
  // The other fixed API paths take a single model name.
  const expression = kind === "openai" || kind === "ollama" || kind === "llama"
    ? /^[A-Za-z0-9][A-Za-z0-9._:-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:-]*)*$/
    : /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
  return expression.test(model);
}

function validateProvider(p: Provider): NetworkProvider {
  if (!p || typeof p !== "object" || typeof p.kind !== "string" ||
      !isNetworkProvider(p.kind) || typeof p.model !== "string" ||
      typeof p.base !== "string" || typeof p.key !== "string" ||
      !validModelId(p.kind, p.model) || !p.key.isWellFormed() ||
      p.key.length > MAX_API_KEY || /[\u0000-\u001f\u007f]/.test(p.key)) {
    return invalidConfiguration();
  }

  if (p.kind === "ollama" || p.kind === "llama") {
    if (p.key !== "") return invalidConfiguration();
  } else if (p.kind === "anthropic" || p.kind === "gemini") {
    // These providers have fixed service origins; an override is never used.
    if (p.base !== "") return invalidConfiguration();
  }

  return p.kind;
}

function validBasePath(base: string, authorityEnd: number): boolean {
  const rawPath = base.slice(authorityEnd);
  if (rawPath === "" || rawPath === "/") return true;
  if (!rawPath.startsWith("/") || rawPath.includes("\\")) return false;

  const segments = rawPath.slice(1).split("/");
  if (segments.at(-1) === "") segments.pop();
  if (segments.length === 0 || segments.some(segment => segment === "")) return false;

  try {
    return segments.every(segment => {
      const decoded = decodeURIComponent(segment);
      return decoded !== "." && decoded !== ".." &&
        !/[\\/\u0000-\u0020\u007f]/.test(decoded);
    });
  } catch {
    return false;
  }
}

function httpsBase(base: string): URL {
  if (base.length === 0 || base.length > MAX_BASE_URL || base.trim() !== base ||
      /[\u0000-\u0020\u007f\\]/.test(base) || base.includes("?") || base.includes("#") ||
      !/^https:\/\//i.test(base)) {
    return invalidConfiguration();
  }

  const authorityStart = base.indexOf("://") + 3;
  const authorityEndOffset = base.slice(authorityStart).search(/[/?#]/);
  const authorityEnd = authorityEndOffset < 0 ? base.length : authorityStart + authorityEndOffset;
  const authority = base.slice(authorityStart, authorityEnd);
  if (authority === "" || authority.includes("@") || !validBasePath(base, authorityEnd)) {
    return invalidConfiguration();
  }

  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return invalidConfiguration();
  }
  if (url.protocol !== "https:" || url.hostname === "" || url.hostname.includes("*") || url.username !== "" ||
      url.password !== "" || url.search !== "" || url.hash !== "") {
    return invalidConfiguration();
  }
  return url;
}

function loopbackBase(base: string): URL {
  if (base.length === 0 || base.length > 64 || base.trim() !== base ||
      /[\u0000-\u0020\u007f\\?#]/.test(base)) {
    return invalidConfiguration();
  }
  const match = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/?$/i.exec(base);
  if (!match) return invalidConfiguration();
  const port = Number(match[1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return invalidConfiguration();
  try {
    return new URL(`http://127.0.0.1:${port}/`);
  } catch {
    return invalidConfiguration();
  }
}

export function endpoint(p: Provider): URL {
  const kind = validateProvider(p);
  if (kind === "openai") {
    const url = httpsBase(p.base);
    const prefix = url.pathname.replace(/\/+$/, "");
    url.pathname = `${prefix}/chat/completions`;
    return url;
  }
  if (kind === "anthropic") return new URL("https://api.anthropic.com/v1/messages");
  if (kind === "gemini") {
    return new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`);
  }

  const base = loopbackBase(p.base);
  base.pathname = kind === "ollama" ? "/api/chat" : "/v1/chat/completions";
  return base;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function invalidResponse(): never {
  throw new Error("invalid provider response");
}

function responseText(kind: NetworkProvider, value: unknown): string {
  const root = object(value);
  if (!root) return invalidResponse();

  if (kind === "openai" || kind === "llama") {
    const choices = root.choices;
    const first = Array.isArray(choices) ? object(choices[0]) : undefined;
    const message = object(first?.message);
    if (typeof message?.content !== "string") return invalidResponse();
    return message.content;
  }

  if (kind === "ollama") {
    const message = object(root.message);
    if (typeof message?.content !== "string") return invalidResponse();
    return message.content;
  }

  if (kind === "anthropic") {
    if (!Array.isArray(root.content)) return invalidResponse();
    const parts = root.content.map(item => object(item))
      .filter((item): item is Record<string, unknown> => item?.type === "text" && typeof item.text === "string")
      .map(item => item.text as string);
    if (parts.length === 0) return invalidResponse();
    return parts.join("");
  }

  const candidates = root.candidates;
  const first = Array.isArray(candidates) ? object(candidates[0]) : undefined;
  const content = object(first?.content);
  if (!Array.isArray(content?.parts)) return invalidResponse();
  const parts = content.parts.map(item => object(item))
    .filter((item): item is Record<string, unknown> => typeof item?.text === "string")
    .map(item => item.text as string);
  if (parts.length === 0) return invalidResponse();
  return parts.join("");
}

function requestHeaders(p: Provider, kind: NetworkProvider): Headers {
  const headers = new Headers({
    Accept: "application/json",
    "Content-Type": "application/json"
  });
  if (p.key !== "") {
    if (kind === "openai") headers.set("Authorization", `Bearer ${p.key}`);
    else if (kind === "anthropic") headers.set("x-api-key", p.key);
    else if (kind === "gemini") headers.set("x-goog-api-key", p.key);
  }
  if (kind === "anthropic") headers.set("anthropic-version", ANTHROPIC_VERSION);
  return headers;
}

function requestBody(p: Provider, kind: NetworkProvider, text: string): string {
  if (kind === "gemini") {
    return JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS }
    });
  }

  const limit = kind === "ollama" ? { options: { num_predict: MAX_OUTPUT_TOKENS } }
    : kind === "openai" && new URL(p.base).hostname === "api.openai.com"
      ? { max_completion_tokens: MAX_OUTPUT_TOKENS } : { max_tokens: MAX_OUTPUT_TOKENS };
  return JSON.stringify({
    model: p.model,
    messages: [{ role: "user", content: text }],
    ...limit,
    stream: false
  });
}

function cancelBody(response: Response): void {
  if (response.body) void response.body.cancel().catch(() => undefined);
}

async function boundedBody(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && /^(?:0|[1-9]\d*)$/.test(declaredLength.trim()) &&
      Number(declaredLength) > MAX_RESPONSE_BYTES) {
    cancelBody(response);
    throw new Error("provider response too large");
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pieces: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        void reader.cancel().catch(() => undefined);
        throw new Error("provider response too large");
      }
      pieces.push(decoder.decode(value, { stream: true }));
    }
    pieces.push(decoder.decode());
    return pieces.join("");
  } finally {
    reader.releaseLock();
  }
}

export async function generate(p: Provider, text: string, signal: AbortSignal, report?: (usage: Usage) => void): Promise<string> {
  const kind = validateProvider(p);
  if (typeof text !== "string" || !text.isWellFormed() || !(signal instanceof AbortSignal)) {
    return invalidConfiguration();
  }

  const url = endpoint(p);
  const request = fetch(url, {
    method: "POST",
    headers: requestHeaders(p, kind),
    body: requestBody(p, kind, text),
    signal,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrer: "",
    referrerPolicy: "no-referrer"
  });
  const response = await request;
  if (!response.ok) {
    cancelBody(response);
    throw new Error(`provider HTTP ${response.status}`);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(await boundedBody(response));
  } catch (error) {
    if (error instanceof Error && error.message === "provider response too large") throw error;
    throw new Error("invalid provider response");
  }
  const usage = readUsage(kind, payload);
  if (usage) report?.(usage);
  return responseText(kind, payload);
}

export type Usage = { input: number; output: number; cached: number };

function tokens(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

export function readUsage(kind: NetworkProvider, payload: unknown): Usage | undefined {
  const root = object(payload);
  const u = object(kind === "gemini" ? root?.usageMetadata : root?.usage);
  if (!u) return;
  if (kind === "gemini") {
    const { promptTokenCount: input, totalTokenCount: total, candidatesTokenCount: reply, cachedContentTokenCount: cached = 0 } = u;
    if (tokens(input) && tokens(total) && tokens(reply) && total >= input + reply && tokens(cached) && cached <= input)
      return { input, output: total - input, cached };
  } else if (kind === "anthropic") {
    const { input_tokens: input, output_tokens: output, cache_creation_input_tokens: write = 0,
      cache_read_input_tokens: read = 0 } = u;
    if (tokens(input) && tokens(output) && write === 0 && tokens(read) && tokens(input + read))
      return { input: input + read, output, cached: read };
  } else if (kind === "openai") {
    const { prompt_tokens: input, completion_tokens: output, total_tokens: total } = u;
    const details = object(u.prompt_tokens_details);
    if (u.prompt_tokens_details != null && !details) return;
    const { cached_tokens: cached = 0, cache_write_tokens: write = 0 } = details ?? {};
    if (tokens(input) && tokens(output) && (total === undefined || total === input + output) &&
        tokens(cached) && cached <= input && write === 0)
      return { input, output, cached };
  }
}

export const routerBase = "https://openrouter.ai/api/v1";

export async function routerPrices(model: string) {
  const response = await fetch(routerBase + "/models", {
    credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return invalidResponse();
  const data = object(JSON.parse(await boundedBody(response)))?.data;
  if (!Array.isArray(data)) return invalidResponse();
  const row = object(data.find(item => object(item)?.id === model));
  const price = object(row?.pricing);
  function rate(value: unknown) {
    if (typeof value !== "string" || !/^0(?:\.\d{1,12})?$/.test(value)) return invalidResponse();
    const micros = Number(value.slice(2).padEnd(12, "0"));
    if (!tokens(micros)) return invalidResponse();
    return micros / 1e6;
  }
  if (!tokens(row?.context_length) || !row.context_length || Number(price?.request ?? 0) !== 0) return invalidResponse();
  return { inputRate: rate(price?.prompt), outputRate: rate(price?.completion),
    cacheRate: price?.input_cache_read == null ? undefined : rate(price.input_cache_read), ceiling: row.context_length };
}
