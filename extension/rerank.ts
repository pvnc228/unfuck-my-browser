import { Reranker } from "./generated/umb_wasm.js";

export const RERANK_BYTES = 1891123;
export const RERANK_SHA256 = "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39";

let loaded: Reranker | null | undefined;
let loading: Promise<void> | undefined;

async function hex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function load() {
  try {
    const response = await fetch(chrome.runtime.getURL("rerank.bin"));
    if (!response.ok) throw new Error("missing table");
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength !== RERANK_BYTES) throw new Error("size");
    if (await hex(await crypto.subtle.digest("SHA-256", buffer)) !== RERANK_SHA256) throw new Error("digest");
    loaded = new Reranker(new Uint8Array(buffer));
  } catch {
    loaded = null;
  }
}

export function loadReranker() {
  loading ??= load();
  return loading;
}

export function readyReranker() {
  return loaded ?? null;
}
