import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderReleaseNotes } from "../scripts/release_notes.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(resolve(root, "extension/manifest.json"), "utf8"));
const internal = /\bP2[4-8]\b|\bnot\s+(?:yet\s+)?published\b|\bunpublished\b|\blocal candidate\b|\bDo not publish\b|\bRelease status\b/i;

for (const [tag, channel, title] of [
  [`v${manifest.version}`, "Stable", `Unfuck My Browser ${manifest.version}`],
  [`v${manifest.version}-open-beta`, "Open Beta", `Unfuck My Browser ${manifest.version} — Open Beta`],
]) {
  test(`prepared GitHub release notes are public, versioned and linked for ${channel}`, () => {
    const result = renderReleaseNotes({ root, tag, repository: "pvnc228/unfuck-my-browser" });
    const text = result.markdown;
    assert.equal(result.channel, channel);
    assert.equal(result.title, title);
    assert.match(text, new RegExp(`^# Unfuck My Browser ${manifest.version.replaceAll(".", "\\.")}`));
    assert.match(text, new RegExp(`\\*\\*Version:\\*\\* ${manifest.version.replaceAll(".", "\\.")} · \\*\\*Release channel:\\*\\* ${channel}`));
    assert.match(text, /What’s new since 0\.13\.0 Open Beta/);
    assert.match(text, /Try the 1\.0\.0 features/);
    assert.match(text, /## Install and update/);
    assert.match(text, /umb-1\.0\.0-extension\.zip/);
    assert.match(text, /https:\/\/github\.com\/pvnc228\/unfuck-my-browser\/issues/);
    assert.doesNotMatch(text, internal, "internal status wording leaked");
    const links = [...text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)].map(match => match[1]);
    assert.ok(links.length > 5);
    for (const link of links) assert.match(link, /^https:\/\//, `not an absolute link: ${link}`);
    const blobPrefix = `https://github.com/pvnc228/unfuck-my-browser/blob/${tag}/`;
    const repoLinks = links.filter(link => link.startsWith(blobPrefix));
    assert.ok(repoLinks.length >= 5, "expected tag-pinned repository documentation links");
    for (const link of repoLinks) {
      const rel = link.slice(blobPrefix.length).split("#")[0];
      assert.equal(existsSync(resolve(root, decodeURIComponent(rel))), true, `missing linked path ${rel}`);
    }
  });
}

test("release notes renderer rejects unsupported or mismatched tags", () => {
  assert.throws(() => renderReleaseNotes({ root, tag: "v0.13.0-open-beta" }), /Unsupported release tag/);
  assert.throws(() => renderReleaseNotes({ root, tag: "v1.0.1" }), /Unsupported release tag/);
});
