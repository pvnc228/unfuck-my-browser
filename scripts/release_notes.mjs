import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INTERNAL = /\bP2[4-8]\b|\bnot\s+(?:yet\s+)?published\b|\bunpublished\b|\blocal candidate\b|\bDo not publish\b|\bRelease status\b/i;

function assertPublic(markdown, label) {
  const match = markdown.match(INTERNAL);
  if (match) throw new Error(`${label} contains internal status wording: ${match[0]}`);
}

export function renderReleaseNotes({ root = scriptRoot, tag, repository = "pvnc228/unfuck-my-browser" } = {}) {
  const repo = resolve(root);
  const version = JSON.parse(readFileSync(resolve(repo, "extension/manifest.json"), "utf8")).version;
  const betaTag = `v${version}-open-beta`;
  const stableTag = `v${version}`;
  if (tag !== stableTag && tag !== betaTag) throw new Error(`Unsupported release tag ${JSON.stringify(tag)}`);
  const channel = tag === betaTag ? "Open Beta" : "Stable";
  const source = readFileSync(resolve(repo, "docs/release.md"), "utf8").replaceAll("\r\n", "\n");
  assertPublic(source, "docs/release.md");
  if (!source.startsWith("# ") || !source.split("\n", 1)[0].includes(version)) {
    throw new Error("docs/release.md must start with a versioned H1");
  }
  let markdown = source.replace(
    /(!?\[[^\]]*\]\()([^)\n]+)(\))/g,
    (whole, before, rawTarget, after) => {
      const trimmed = rawTarget.trim();
      if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) return whole;
      const inner = trimmed.startsWith("<") && trimmed.endsWith(">") ? trimmed.slice(1, -1) : trimmed;
      const [pathPart, anchor] = inner.split("#", 2);
      const resolvedPath = pathPart
        ? posix.normalize(posix.join("docs", pathPart))
        : "docs/release.md";
      if (resolvedPath.startsWith("../") || resolvedPath.startsWith("/")) {
        throw new Error(`Release note link escapes repository: ${trimmed}`);
      }
      if (!existsSync(resolve(repo, resolvedPath)) || !readFileSync(resolve(repo, resolvedPath))) {
        throw new Error(`Release note link target missing: ${resolvedPath}`);
      }
      const url = `https://github.com/${repository}/blob/${tag}/${resolvedPath}${anchor ? `#${anchor}` : ""}`;
      return `${before}${url}${after}`;
    },
  );
  const lines = markdown.split("\n");
  lines.splice(1, 0, "", `**Version:** ${version} · **Release channel:** ${channel}`);
  markdown = lines.join("\n");
  assertPublic(markdown, "Prepared release notes");
  const title = channel === "Open Beta" ? `Unfuck My Browser ${version} — Open Beta` : `Unfuck My Browser ${version}`;
  return { version, channel, tag, title, markdown };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const arg = name => {
    const index = process.argv.indexOf(name);
    return index === -1 ? undefined : process.argv[index + 1];
  };
  try {
    const root = arg("--root") ? resolve(arg("--root")) : scriptRoot;
    const result = renderReleaseNotes({
      root,
      tag: arg("--tag") ?? process.env.GITHUB_REF_NAME,
      repository: arg("--repository") ?? process.env.GITHUB_REPOSITORY ?? "pvnc228/unfuck-my-browser",
    });
    const output = arg("--output");
    if (output) writeFileSync(resolve(output), result.markdown, { encoding: "utf8" });
    else process.stdout.write(result.markdown);
    console.log(JSON.stringify({ version: result.version, channel: result.channel, tag: result.tag, title: result.title }));
  } catch (error) {
    console.error(`Release notes preparation failed: ${error.message}`);
    process.exit(1);
  }
}
