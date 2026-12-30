import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function checkRelease({ root = scriptRoot, env = {} } = {}) {
  const repo = resolve(root);
  const manifest = JSON.parse(readFileSync(resolve(repo, "extension/manifest.json"), "utf8"));
  const version = manifest.version;
  const errors = [];
  if (typeof version !== "string" || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) {
    errors.push("Invalid manifest version");
  }
  const refType = env.GITHUB_REF_TYPE || "branch";
  const refName = env.GITHUB_REF_NAME || "";
  const eventName = env.GITHUB_EVENT_NAME || "push";
  let channel = "branch";
  let tag = null;
  let publish = false;
  if (refType === "tag") {
    const stable = `v${version}`;
    const beta = `v${version}-open-beta`;
    if (refName !== stable && refName !== beta) {
      errors.push(`Wrong tag ${JSON.stringify(refName)}; expected ${stable} or ${beta}`);
    }
    channel = refName === beta ? "open-beta" : "stable";
    tag = refName;
    publish = eventName === "push";
  } else if (refType !== "branch") {
    errors.push(`Unsupported ref type ${JSON.stringify(refType)}`);
  }

  const releaseText = readFileSync(resolve(repo, "docs/release.md"), "utf8");
  const installText = readFileSync(resolve(repo, "docs/install.md"), "utf8");
  const noticeText = readFileSync(resolve(repo, "NOTICE.txt"), "utf8");
  for (const archive of ["extension", "windows-x64", "source"]) {
    const name = `umb-${version}-${archive}.zip`;
    if (!releaseText.includes(name)) errors.push(`docs/release.md is missing ${name}`);
    if (!installText.includes(name)) errors.push(`docs/install.md is missing ${name}`);
  }
  if (!noticeText.includes(`umb-${version}-source.zip`)) errors.push(`NOTICE.txt is missing umb-${version}-source.zip`);
  const internal = releaseText.match(/\bP2[4-8]\b|\bnot\s+(?:yet\s+)?published\b|\bunpublished\b|\blocal candidate\b|\bDo not publish\b|\bRelease status\b/i);
  if (internal) errors.push(`docs/release.md contains internal status wording: ${internal[0]}`);

  if (errors.length) throw new Error(errors.join("; "));
  const title = channel === "open-beta" ? `Unfuck My Browser ${version} — Open Beta`
    : channel === "stable" ? `Unfuck My Browser ${version}` : null;
  return { version, channel, tag, publish, title };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  let root = scriptRoot;
  const index = process.argv.indexOf("--root");
  if (index !== -1 && process.argv[index + 1]) root = resolve(process.argv[index + 1]);
  try {
    const result = checkRelease({ root, env: process.env });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(`Release check failed: ${error.message}`);
    process.exit(1);
  }
}
