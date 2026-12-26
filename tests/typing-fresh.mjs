import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const languages = ["en", "ru", "de", "fr", "es", "it"];
const freshDir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "typing-fresh");

export function loadFreshFixtures() {
  const fixtures = {};
  for (const lang of languages) {
    fixtures[lang] = readFileSync(resolve(freshDir, `${lang}.jsonl`), "utf8")
      .split("\n").filter(Boolean).map(line => JSON.parse(line));
  }
  return fixtures;
}

export async function evaluateFresh(root, split = "heldout") {
  const mod = await import(pathToFileURL(resolve(root, "generated/umb_wasm.js")));
  await mod.default({ module_or_path: readFileSync(resolve(root, "generated/umb_wasm_bg.wasm")) });
  const { Lexicon } = mod;
  const lex = new Lexicon();
  for (const lang of languages) {
    const read = ext => readFileSync(resolve(root, `${lang}.${ext}`), "utf8");
    lex.add(read("aff"), read("dic"));
  }
  const { rank } = await import(pathToFileURL(resolve(root, "dictionary.js")));
  const fixtures = loadFreshFixtures();
  const result = { split, languages: {} };
  try {
    for (const lang of languages) {
      const rows = fixtures[lang].filter(row => row.split === split);
      const stats = {
        rows: rows.length, known_input: 0, n: 0,
        baseline_exact: 0, baseline_accepted: 0, baseline_abstain: 0,
        baseline_wrong_manual: 0, baseline_wrong_auto: 0,
        hybrid_hits: 0, gained: 0, lost: 0,
        list_size_sum: 0, list_size_max: 0, list_at_least_2: 0,
      };
      for (const row of rows) {
        const targets = row.gold !== undefined ? [row.gold] : row.accept;
        const known = lex.known(row.input);
        if (known) stats.known_input++;
        const ranked = known ? undefined : rank(lex, row.input);
        const top = ranked?.replacement ?? null;
        const list = known ? [] : lex.candidates(row.input, top ?? "").slice(0, 5);
        const baseHit = top !== null && targets.includes(top);
        const hybridHit = targets.some(target => list.includes(target));
        stats.n++;
        if (top === null) stats.baseline_abstain++;
        else if (row.gold !== undefined) {
          if (top === row.gold) stats.baseline_exact++;
          else if (row.accept?.includes(top)) stats.baseline_accepted++;
          else if (ranked.manual) stats.baseline_wrong_manual++;
          else stats.baseline_wrong_auto++;
        } else {
          if (row.accept.includes(top)) stats.baseline_accepted++;
          else if (ranked.manual) stats.baseline_wrong_manual++;
          else stats.baseline_wrong_auto++;
        }
        if (hybridHit) stats.hybrid_hits++;
        if (hybridHit && !baseHit) stats.gained++;
        if (baseHit && !hybridHit) stats.lost++;
        if (!known) {
          stats.list_size_sum += list.length;
          stats.list_size_max = Math.max(stats.list_size_max, list.length);
          if (list.length >= 2) stats.list_at_least_2++;
        }
      }
      result.languages[lang] = stats;
    }
  } finally {
    lex.free();
  }
  return result;
}

export function formatFresh(result) {
  const lines = [`P20.3 fresh untouched held-out evaluation (${result.split}; top-5 hybrid list)`];
  let rows = 0, gained = 0, lost = 0, hits = 0;
  for (const lang of languages) {
    const s = result.languages[lang];
    rows += s.rows; gained += s.gained; lost += s.lost; hits += s.hybrid_hits;
    lines.push(`${lang}: rows=${s.rows} known_input=${s.known_input} n=${s.n} ` +
      `baseline_exact=${s.baseline_exact} baseline_accepted=${s.baseline_accepted} ` +
      `baseline_abstain=${s.baseline_abstain} baseline_wrong_manual=${s.baseline_wrong_manual} ` +
      `baseline_wrong_auto=${s.baseline_wrong_auto} hybrid_hits=${s.hybrid_hits} ` +
      `gained=${s.gained} lost=${s.lost} list_size_sum=${s.list_size_sum} ` +
      `list_size_max=${s.list_size_max} list_at_least_2=${s.list_at_least_2}`);
  }
  lines.push(`all: rows=${rows} hybrid_hits=${hits} gained=${gained} lost=${lost}`);
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const split = args.find(arg => arg.startsWith("--split="))?.slice(8) ?? "heldout";
  const root = resolve(args.find(arg => !arg.startsWith("--")) ?? "dist");
  const result = await evaluateFresh(root, split);
  if (json) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  else console.log(formatFresh(result));
}

if (process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  await main();
}
