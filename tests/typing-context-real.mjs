import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, classes, splits } from "./typing-corpus.mjs";
import { formatText, loadContextFixtures, evaluateContext } from "./typing-context.mjs";

const tokenPattern = /\p{L}+/gu;
const allowedText = /^[\p{L}\p{Z}.,!?;:'"«»“”‘’…\-–—()]+$/u;
const forbiddenChars = /\p{C}/u;
const forbiddenPattern = /https?:\/\/|www\.|@|#|\\\\|<|>|\[|\]|\{|\}/i;
const domainPattern = /[\p{L}]\.[\p{L}]/u;

export function contextFixtureDirectory() {
  return resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "typing-context-real");
}

export function loadRealContextFixtures() {
  return loadContextFixtures(contextFixtureDirectory());
}

export function contextTokens(text) {
  return text.normalize("NFC").match(tokenPattern) ?? [];
}

export function contextHint(lang, input) {
  const hex = createHash("sha256").update(`umb-p20-real-hint-v1\t${lang}\t${input}`).digest("hex");
  return (parseInt(hex.slice(0, 2), 16) & 1) === 0;
}

export function contextSelectionKey(lang, input, target, sentenceId) {
  return createHash("sha256")
    .update(`umb-p20-real-context-v1\t${lang}\t${input}\t${target}\t${sentenceId}`).digest("hex");
}

export function realSentenceAllowed(text, lang, { cc0 = false, author = "", known = undefined } = {}) {
  const normalized = text.normalize("NFC");
  const tokens = contextTokens(normalized);
  if (tokens.length < 3 || tokens.length > 30) return false;
  if (normalized.length > 160) return false;
  if (forbiddenChars.test(normalized) || forbiddenPattern.test(normalized) || domainPattern.test(normalized)) return false;
  if (!allowedText.test(normalized)) return false;
  if (!cc0 && !author.trim()) return false;
  if (lang !== "de") {
    for (let index = 1; index < tokens.length; index++) {
      if (/[A-Z]/u.test(tokens[index]) || /\p{Lu}/u.test(tokens[index])) return false;
    }
  }
  if (lang === "de") {
    if (typeof known !== "function") return false;
    for (const token of tokens) {
      if (!known(token) && !known(token.toLowerCase())) return false;
    }
  }
  return true;
}

export function selectRealContext(lang, input, target, sentences, known = undefined) {
  let best = null;
  for (const sentence of sentences) {
    if (!realSentenceAllowed(sentence.text, lang, {
      cc0: !!sentence.cc0, author: sentence.author ?? "", known,
    })) continue;
    const tokens = contextTokens(sentence.text);
    const lowered = tokens.map(token => token.toLowerCase());
    let position = -1;
    for (let index = 2; index < lowered.length; index++) {
      if (lowered[index] === target.toLowerCase()) { position = index; break; }
    }
    if (position < 0) continue;
    const before = lowered.slice(Math.max(0, position - 5), position)
      .map(token => token.normalize("NFC"));
    if (before.length < 2) continue;
    const key = contextSelectionKey(lang, input, target, sentence.id);
    if (!best || key < best.key || (key === best.key && sentence.id < best.id)) {
      best = { key, id: sentence.id, before, license: sentence.cc0 ? "CC0-1.0" : "CC-BY-2.0-FR" };
    }
  }
  return best;
}

export function coverage(fixtures) {
  const out = {};
  for (const lang of languages) {
    const rows = fixtures[lang];
    out[lang] = {
      rows: rows.length,
      by_split: Object.fromEntries(splits.map(split => [split, rows.filter(row => row.split === split).length])),
      by_class: Object.fromEntries(classes.map(cls => [cls, rows.filter(row => row.class === cls).length])
        .filter(([, count]) => count)),
    };
  }
  return out;
}

export async function evaluateRealContext(root, fixtures = loadRealContextFixtures()) {
  return evaluateContext(root, fixtures);
}

function realFormat(evaluation, fixtures) {
  const lines = ["P20 context-data real-context subset (P20.2 policy diagnostic; denominators are real rows only)"];
  const counts = coverage(fixtures);
  for (const lang of languages) {
    const item = counts[lang];
    lines.push(`${lang}: real_rows=${item.rows} ` +
      splits.map(split => `${split}=${item.by_split[split]}`).join(" ") +
      " classes=" + Object.entries(item.by_class).map(([cls, count]) => `${cls}:${count}`).join(","));
  }
  lines.push(formatText(evaluation));
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const root = resolve(args.find(arg => !arg.startsWith("--")) ?? "dist");
  const fixtures = loadRealContextFixtures();
  const evaluation = await evaluateRealContext(root, fixtures);
  if (json) process.stdout.write(JSON.stringify({ coverage: coverage(fixtures), evaluation }, null, 2) + "\n");
  else console.log(realFormat(evaluation, fixtures));
}

if (process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  await main();
}
