import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const python = process.platform === "win32" ? "python" : "python3";
const version = JSON.parse(readFileSync(resolve(root, "extension/manifest.json"), "utf8")).version;

function runScript(args) {
  return spawnSync(python, [resolve(root, "scripts/check_archive_docs.py"), ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

test("archive docs checker detects a missing relative link in a self-test archive", () => {
  const result = runScript(["--self-test"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /detects missing link/);
});

test("archive docs checker reports missing release archives without checkout ZIPs", () => {
  const dir = mkdtempSync(join(tmpdir(), "umb-archive-docs-"));
  try {
    const result = runScript(["--root", root, "--assets", join(dir, version)]);
    assert.equal(result.status, 1);
    for (const kind of ["extension", "windows-x64", "source"]) {
      assert.match(result.stdout, new RegExp(`missing archive .*umb-${version}-${kind}\\.zip`));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
