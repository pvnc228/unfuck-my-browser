import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRelease } from "../scripts/release_check.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseText = [
  ".gitattributes",
  ".gitignore",
  ".github/workflows/release.yml",
  "LICENSE",
  "ATTRIBUTION.md",
  "DESIGN.md",
  "NOTICE.txt",
  "README.md",
  "crates/umb-core/common.txt",
  "docs/backup.md",
  "docs/context-table.md",
  "docs/design/mark.svg",
  "docs/install.md",
  "docs/limitations.md",
  "docs/privacy.md",
  "docs/release.md",
  "extension/rerank.NOTICE.txt",
  "scripts/check_archive_docs.py",
  "scripts/release_check.mjs",
  "scripts/release_notes.mjs",
  "tests/archive-docs.test.mjs",
  "tests/dist-budget.mjs",
  "tests/dist-size.test.mjs",
  "tests/release-notes.test.mjs",
  "tests/fixtures/typing/NOTICE.md",
  "tests/fixtures/typing/PROVENANCE.md",
  "tests/fixtures/typing-context/NOTICE.md",
  "tests/fixtures/typing-context/PROVENANCE.md",
  "tests/fixtures/typing-fresh/NOTICE.md",
  "tests/fixtures/typing-fresh/PROVENANCE.md",
  "tests/fixtures/typing-context-real/ATTRIBUTION.md",
  "tests/fixtures/typing-context-real/NOTICE.md",
  "tests/fixtures/typing-context-real/PROVENANCE.md",
];

function fixture(version, { release, install, notice } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "umb-release-check-"));
  mkdirSync(join(dir, "extension"), { recursive: true });
  mkdirSync(join(dir, "docs"), { recursive: true });
  writeFileSync(join(dir, "extension", "manifest.json"), JSON.stringify({ version }));
  writeFileSync(join(dir, "docs", "release.md"), release ?? [
    `umb-${version}-extension.zip`, `umb-${version}-windows-x64.zip`, `umb-${version}-source.zip`
  ].join("\n"));
  writeFileSync(join(dir, "docs", "install.md"), install ?? [
    `umb-${version}-extension.zip`, `umb-${version}-windows-x64.zip`, `umb-${version}-source.zip`
  ].join("\n"));
  writeFileSync(join(dir, "NOTICE.txt"), notice ?? `umb-${version}-source.zip`);
  return dir;
}

function env(refType, refName, eventName = "push") {
  return { env: { GITHUB_REF_TYPE: refType, GITHUB_REF_NAME: refName, GITHUB_EVENT_NAME: eventName } };
}

test("release text inputs stay LF in attributes and bytes", () => {
  const attributes = readFileSync(resolve(root, ".gitattributes"), "utf8");
  for (const rule of [
    ".gitattributes text eol=lf",
    ".gitignore text eol=lf",
    "*.md text eol=lf",
    "*.txt text eol=lf",
    "*.yml text eol=lf",
    "*.svg text eol=lf",
    "LICENSE text eol=lf",
    "NOTICE.txt text eol=lf",
    "docs/install.md text eol=lf",
    "docs/privacy.md text eol=lf",
    "docs/context-table-inputs.json -text",
    "crates/umb-core/common.txt text eol=lf",
    "tests/fixtures/typing/* text eol=lf",
    "tests/fixtures/typing-context/* text eol=lf",
    "tests/fixtures/typing-fresh/* text eol=lf",
    "tests/fixtures/typing-context-real/* text eol=lf",
  ]) {
    assert.match(attributes, new RegExp(`^${rule.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
  }
  for (const name of releaseText) {
    const path = resolve(root, name);
    // A release.py source archive omits repository-only docs.
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    assert.equal(bytes.includes(0x0d), false, `${name} LF only`);
  }
});

test("pinned context-table metadata copy preserves exact bytes and hash", () => {
  const bytes = readFileSync(resolve(root, "docs/context-table-inputs.json"));
  assert.equal(bytes.length, 2015);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "b35d410e4ab0c7ce2c37209191957e28e71138da8049edda6f700d35de605716");
});

test("release source selection includes .gitattributes and shipped docs", () => {
  const release = readFileSync(resolve(root, "scripts/release.py"), "utf8");
  const common = release.slice(release.indexOf("common = "), release.indexOf("source = "));
  assert.doesNotMatch(common, /\.gitattributes/, ".gitattributes stays out of extension/windows archives");
  for (const name of ["ATTRIBUTION.md", "extension/rerank.NOTICE.txt", "README.md", "docs/settings.png", "docs/install.md", "docs/privacy.md",
    "docs/backup.md", "docs/limitations.md", "docs/release.md", "docs/context-table.md", "docs/context-table-inputs.json"]) {
    assert.match(common, new RegExp(`"${name.replaceAll(".", "\\.")}"`), `${name} in common docs`);
  }
  const selection = release.slice(release.indexOf("source = dict(common)"), release.indexOf("vendor = "));
  for (const name of [".gitattributes", ".github/workflows/release.yml", "README.md", "docs/release.md", "docs/context-table-inputs.json", "scripts/release_check.mjs", "scripts/release_notes.mjs", "scripts/check_archive_docs.py"]) {
    assert.match(selection, new RegExp(`"${name.replaceAll(".", "\\.")}"`), `${name} in source archive`);
  }
});

test("stable and beta release tags match manifest 1.0.0 and branch pushes cannot publish", () => {
  assert.deepEqual(
    checkRelease({ root, ...env("tag", "v1.0.0") }),
    { version: "1.0.0", channel: "stable", tag: "v1.0.0", publish: true, title: "Unfuck My Browser 1.0.0" },
  );
  assert.deepEqual(
    checkRelease({ root, ...env("tag", "v1.0.0-open-beta") }),
    { version: "1.0.0", channel: "open-beta", tag: "v1.0.0-open-beta", publish: true,
      title: "Unfuck My Browser 1.0.0 — Open Beta" },
  );
  for (const tag of ["v1.0.1", "v1.0.1-open-beta", "v0.13.0-open-beta", "v1.0.0-rc.1", "1.0.0", "v1.0", "v1.0.0-open-beta-extra"]) {
    assert.throws(() => checkRelease({ root, ...env("tag", tag) }), /Wrong tag/, tag);
  }
  for (const [eventName, refType, refName] of [
    ["push", "branch", "main"], ["pull_request", "branch", "123/merge"],
  ]) {
    const result = checkRelease({ root, ...env(refType, refName, eventName) });
    assert.equal(result.publish, false, `${eventName} ${refName}`);
    assert.equal(result.channel, "branch");
  }
  assert.equal(checkRelease({ root, ...env("tag", "v1.0.0", "pull_request") }).publish, false);
});

test("beta path remains valid for a matching beta manifest and docs are version-bound", () => {
  const dir = fixture("0.13.0");
  try {
    assert.equal(checkRelease({ root: dir, ...env("tag", "v0.13.0-open-beta") }).title,
      "Unfuck My Browser 0.13.0 — Open Beta");
    assert.equal(checkRelease({ root: dir, ...env("tag", "v0.13.0") }).channel, "stable");
    assert.throws(() => checkRelease({ root: dir, ...env("tag", "v0.14.0-open-beta") }), /Wrong tag/);
    assert.throws(() => checkRelease({ root: dir, ...env("tag", "v1.0.0") }), /Wrong tag/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  for (const broken of [
    { release: "umb-1.0.0-extension.zip" },
    { notice: "old notice" },
    { install: "umb-1.0.0-extension.zip" },
    { release: "umb-1.0.0-extension.zip\numb-1.0.0-windows-x64.zip\numb-1.0.0-source.zip\nP28 cleanup" },
    { release: "umb-1.0.0-extension.zip\numb-1.0.0-windows-x64.zip\numb-1.0.0-source.zip\nP25 repairs pending" },
  ]) {
    const invalid = fixture("1.0.0", broken);
    try {
      assert.throws(() => checkRelease({ root: invalid, ...env("tag", "v1.0.0") }));
    } finally {
      rmSync(invalid, { recursive: true, force: true });
    }
  }
});

test("release packaging verifies all three fresh archives before completing", () => {
  const release = readFileSync(resolve(root, "scripts/release.py"), "utf8");
  const built = release.indexOf('archive("source", source)');
  const check = release.indexOf('subprocess.run([sys.executable, "scripts/check_archive_docs.py", "--assets", str(output.resolve())]');
  const sums = release.indexOf('(output / "SHA256SUMS.txt").write_text');
  const done = release.lastIndexOf("print(checks)");
  assert.ok(built !== -1 && check > built, "archive docs check runs after building archives");
  assert.ok(check < sums && sums < done, "archives are verified before checksums and successful completion");
});

test("workflow publishes only on pushed tags and keeps stable and beta release naming", () => {
  const workflow = readFileSync(resolve(root, ".github/workflows/release.yml"), "utf8");
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /tags: \['v\*'\]/);
  assert.match(workflow, /run: node scripts\/release_check\.mjs/);
  assert.match(workflow, /if: github\.event_name == 'push' && github\.ref_type == 'tag'/);
  assert.match(workflow, /name: release/);
  assert.doesNotMatch(workflow, /workflow_dispatch/);
  assert.doesNotMatch(workflow, /name: open-beta/);
  assert.match(workflow, /\[\[ "\$tag" =~ \^v\(\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\)\(-open-beta\)\?\$ \]\]/);
  assert.match(workflow, /title="Unfuck My Browser \$v — Open Beta"/);
  assert.match(workflow, /title="Unfuck My Browser \$v"/);
  assert.match(workflow, /--verify-tag --latest/);
  assert.match(workflow, /--notes-file release\.md/);
  assert.match(workflow, /node scripts\/release_notes\.mjs --tag "\$env:GITHUB_REF_NAME" --output "bundle\/release\.md"/);
  assert.doesNotMatch(workflow, /Copy-Item docs\/release\.md/);
  assert.match(workflow, /sort SHA256SUMS\.txt \| diff - actual/);
  assert.ok(workflow.includes('git/ref/tags/$tag"'));
  assert.ok(workflow.includes('git/tags/${ref#tag }"'));
  assert.ok(workflow.includes('if [[ "$ref" != "commit $GITHUB_SHA" ]]; then'));
});
