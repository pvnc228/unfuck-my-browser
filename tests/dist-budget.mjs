// Frozen P20.3 contextual-reranking dist budget: previous working dist
// 9,985,489 + packaged context table 1,891,123 + rerank.NOTICE.txt 2,018
// + measured WASM/JS growth 153,319 = 12,031,949, plus 100 KiB review headroom.
export const RUNTIME_BYTE_CEILING = 9985489 + 1891123 + 2018 + 153319 + 100 * 1024;
// Legal documents were previously included only in release archives.
export const LEGAL_BYTE_CEILING = 640 * 1024;
export const DIST_BYTE_CEILING = RUNTIME_BYTE_CEILING + LEGAL_BYTE_CEILING;
export const MAX_LINEAR_MEMORY_BYTES = 96 * 1024 ** 2;
