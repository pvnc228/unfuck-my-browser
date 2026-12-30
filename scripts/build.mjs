import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const cli = process.env.UMB_BINDGEN || ".tools/bin/wasm-bindgen.exe";
const generated = "extension/generated";
for (const path of ["dist", generated]) rmSync(path, { recursive: true, force: true });
assert.equal(execFileSync(cli, ["--version"], { encoding: "utf8" }).trim(), "wasm-bindgen 0.2.130");
execFileSync("cargo", ["build", "--locked", "--release", "--target-dir", "target",
  "--target", "wasm32-unknown-unknown", "-p", "umb-wasm"], { stdio: "inherit" });
execFileSync(cli, ["target/wasm32-unknown-unknown/release/umb_wasm.wasm",
  "--target", "web", "--out-dir", generated], { stdio: "inherit" });
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], { stdio: "inherit" });

const RERANK_BYTES = 1891123;
const RERANK_SHA256 = "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39";
const rerank = readFileSync("extension/rerank.bin");
assert.equal(rerank.length, RERANK_BYTES, "context table size");
assert.equal(createHash("sha256").update(rerank).digest("hex"), RERANK_SHA256, "context table digest");

const assets = ["guard.js", "manifest.json", "popup.html", "options.html", "ui.css",
  "rerank.bin", "rerank.NOTICE.txt", "generated/umb_wasm.js", "generated/umb_wasm_bg.wasm"];
mkdirSync("dist/generated", { recursive: true });
for (const file of assets) copyFileSync(join("extension", file), join("dist", file));
for (const size of [16, 20, 24, 32, 48, 128]) {
  const name = `mark-${size}.png`;
  assets.push(name);
  copyFileSync(`docs/design/${size}.png`, join("dist", name));
}
for (const lang of ["en", "ru", "de", "es", "it", "fr"]) {
  for (const ext of ["aff", "dic", "license"]) {
    const file = lang + "." + ext;
    assets.push(file);
    copyFileSync(join("node_modules", "dictionary-" + lang, ext === "license" ? ext : "index." + ext), join("dist", file));
  }
}
// Include the same offline credits when loading dist directly or from a ZIP.
for (const name of ["LICENSE", "NOTICE.txt", "ATTRIBUTION.md"]) {
  assets.push(name);
  copyFileSync(name, join("dist", name));
}
const licences = assets.filter(name => name.endsWith(".license"));
// The WASM build alone does not populate native dependency licences on a fresh runner.
const metadata = JSON.parse(execFileSync("cargo", ["metadata", "--locked", "--format-version", "1"],
  { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));
assets.push("notices");
for (const pkg of metadata.packages.filter(pkg => pkg.source)) {
  const folder = dirname(pkg.manifest_path);
  const target = `notices/${pkg.name}-${pkg.version}`;
  const names = readdirSync(folder).filter(name => /^(license|copying|notice)/i.test(name));
  assert(names.length, `Missing licence for ${pkg.name}`);
  mkdirSync(join("dist", target), { recursive: true });
  assets.push(target);
  for (const name of names) {
    const path = `${target}/${name}`;
    assets.push(path);
    licences.push(path);
    copyFileSync(join(folder, name), join("dist", path));
  }
}
const options = licences.sort().map(path => {
  assert(/^[a-zA-Z0-9._+/-]+$/.test(path));
  return `<option value="${path}">${path.replace(/^notices\//, "").replace("/", " · ")}</option>`;
});
const settings = readFileSync("dist/options.html", "utf8");
assert(settings.includes("<!-- bundled licences -->"));
writeFileSync("dist/options.html", settings.replace("<!-- bundled licences -->", options.join("\n")));

const files = readdirSync("dist", { recursive: true }).map(f => f.replaceAll("\\", "/"));
assert.deepEqual(files.sort(), [...assets, "generated", "languages.js", "static.js", "messages.js", "welcome.js", "portability.js", "budget.js", "packs.js", "presets.js", "models.js", "model-panel.js", "providers.js", "agent.js", "agent-panel.js", "dictionary.js", "rerank.js", "crypto.js", "vault.js", "vault-panel.js", "sessions.js", "session-panel.js", "typing.js", "spelling.js", "worker.js", "diagnostic.js", "settings.js", "tabs.js", "recommendations.js", "client.js", "ui.js"].sort());
const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
assert.deepEqual(manifest, {
  manifest_version: 3, name: "Unfuck My Browser", version: "1.0.0",
  description: "Manage idle and duplicate tabs, recover saved sessions and correct spelling as you type. Optional model suggestions.", icons: {"16": "mark-16.png", "20": "mark-20.png", "24": "mark-24.png", "32": "mark-32.png", "48": "mark-48.png", "128": "mark-128.png"},
  "permissions": ["tabs", "storage", "alarms", "idle"],
  "optional_host_permissions": ["https://*/*", "http://127.0.0.1/*"],
  "optional_permissions": ["nativeMessaging"],
  "content_scripts": [{
    "matches": ["http://*/*", "https://*/*"],
    "js": ["guard.js", "typing.js"],
    "run_at": "document_start"
  }],
  action: { default_popup: "popup.html", default_icon: {"16": "mark-16.png", "20": "mark-20.png", "24": "mark-24.png", "32": "mark-32.png"} }, options_page: "options.html",
  background: { service_worker: "worker.js", type: "module" },
  content_security_policy: {
    extension_pages: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self' https: http://127.0.0.1:*"
  }
});
for (const file of files.filter(f => /\.(html|js|css)$/.test(f))) {
  const source = readFileSync(join("dist", file), "utf8");
  const report = "https://github.com/pvnc228/unfuck-my-browser/issues/new";
  const checked = file === "options.html" ? source.replace(`href="${report}"`, "")
    : ["providers.js", "model-panel.js", "models.js", "packs.js"].includes(file)
    ? source.replace(/https:\/\/(?:openrouter\.ai|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)\/|http:\/\/127\.0\.0\.1:|https:\/\/(?=")/g, "")
    : source;
  assert.doesNotMatch(checked, /(?:https?|wss?):\/\//i);
  if (file.endsWith(".html")) {
    assert.deepEqual([...source.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]),
      file === "options.html" ? ["ui.css", "ui.js", report] : ["ui.css", "ui.js"]);
  }
}
console.log("dist ready");
