import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DIST_BYTE_CEILING, RUNTIME_BYTE_CEILING, LEGAL_BYTE_CEILING } from "./dist-budget.mjs";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)), "dist");

test("offline credits include the original notices and every packaged licence", () => {
  const page = readFileSync(resolve(root, "options.html"), "utf8");
  const files = [...page.matchAll(/<option value="([^"]+)">/g)].map(m => m[1]);
  for (const name of ["LICENSE", "NOTICE.txt", "ATTRIBUTION.md"]) {
    assert.deepEqual(readFileSync(resolve(root, name)), readFileSync(resolve(root, "..", name)));
    assert(files.includes(name), name);
  }
  for (const name of readdirSync(root, { recursive: true })) {
    const path = name.replaceAll("\\", "/");
    if (path.startsWith("notices/") && statSync(resolve(root, name)).isFile() || path.endsWith(".license")) {
      assert(files.includes(path), path);
    }
  }
  assert(files.includes("rerank.NOTICE.txt"));
  assert(files.some(name => name.startsWith("notices/spellbook-")));
});

test("built dist stays within the deterministic byte budget", () => {
  assert.equal(existsSync(root), true, "run npm.cmd run build before npm.cmd test");
  let legal = 0;
  const bytes = readdirSync(root, { recursive: true }).reduce((total, name) => {
    const stat = statSync(resolve(root, name));
    if (!stat.isFile()) return total;
    if (["LICENSE", "NOTICE.txt", "ATTRIBUTION.md"].includes(name) || name.replaceAll("\\", "/").startsWith("notices/")) {
      legal += stat.size;
    }
    return total + stat.size;
  }, 0);
  assert.ok(legal <= LEGAL_BYTE_CEILING, `legal files: ${legal}`);
  assert.ok(bytes - legal <= RUNTIME_BYTE_CEILING, `runtime: ${bytes - legal}`);
  assert.ok(bytes <= DIST_BYTE_CEILING, `dist ${bytes} bytes exceeds ${DIST_BYTE_CEILING}`);
  const benchmark = readFileSync(new URL("./spelling.mjs", import.meta.url), "utf8");
  assert.match(benchmark, /from "\.\/dist-budget\.mjs";/, "spelling benchmark shares the budget module");
});
