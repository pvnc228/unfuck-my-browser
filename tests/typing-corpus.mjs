import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const languages = ["en", "ru", "de", "fr", "es", "it"];
export const splits = ["tune", "heldout", "control"];
export const classes = ["typo", "accent", "real_word", "name", "slang_tech", "control", "ambiguous"];
const controlLike = new Set(["control", "name", "slang_tech"]);

export function fixtureDirectory() {
  return resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "typing");
}

export function loadFixtures(directory = fixtureDirectory()) {
  const fixtures = {};
  for (const lang of languages) {
    const text = readFileSync(resolve(directory, `${lang}.jsonl`), "utf8");
    fixtures[lang] = text.split("\n").filter(Boolean).map(line => JSON.parse(line));
  }
  return fixtures;
}

async function loadLexicon(root) {
  const { default: init, Lexicon } = await import(
    pathToFileURL(resolve(root, "generated/umb_wasm.js"))
  );
  await init({ module_or_path: readFileSync(resolve(root, "generated/umb_wasm_bg.wasm")) });
  const lex = new Lexicon();
  for (const lang of languages) {
    const read = ext => readFileSync(resolve(root, `${lang}.${ext}`), "utf8");
    lex.add(read("aff"), read("dic"));
  }
  const { rank } = await import(pathToFileURL(resolve(root, "dictionary.js")));
  return { lex, rank };
}

function emptyStats() {
  return {
    n: 0, exact: 0, accepted: 0, abstain: 0,
    wrong_manual: 0, wrong_auto: 0,
    other_manual: 0, other_auto: 0,
    interruptions: 0, auto_on_controls: 0,
    explicit_accent_reachable: 0,
  };
}

function record(stats, row, outcome) {
  stats.n++;
  stats[outcome.kind]++;
  if (outcome.kind === "exact" || outcome.kind === "accepted" || outcome.kind === "abstain") {
    // counted above
  }
  if (outcome.interruption) stats.interruptions++;
  if (outcome.autoOnControl) stats.auto_on_controls++;
  if (outcome.accentReachable) stats.explicit_accent_reachable++;
}

function classify(row, lex, ranked) {
  const top = ranked?.replacement ?? null;
  const automatic = Boolean(ranked && !ranked.manual);
  const targets = row.gold !== undefined ? [row.gold] : row.accept;
  const accent = lex.accent(row.input) ?? null;
  let kind;
  if (row.gold !== undefined) {
    if (top === null) kind = "abstain";
    else if (top === row.gold) kind = "exact";
    else if (row.accept?.includes(top)) kind = "accepted";
    else kind = automatic ? "wrong_auto" : "wrong_manual";
  } else {
    // Ambiguous accept[] rows: intent is unknowable, so other guesses are listed separately.
    if (top === null) kind = "abstain";
    else if (row.accept.includes(top)) kind = "accepted";
    else kind = automatic ? "other_auto" : "other_manual";
  }
  const interruption = controlLike.has(row.class) && top !== null;
  const autoOnControl = row.split === "control" && automatic && top !== null;
  const accentReachable = accent !== null && Array.isArray(targets) && targets.includes(accent);
  return { kind, interruption, autoOnControl, accentReachable };
}

function p95(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

export async function evaluate(root, fixtures = loadFixtures()) {
  const start = performance.now();
  const { lex, rank } = await loadLexicon(root);
  rank(lex, "hlelo");
  const coldLoadAndFirstLookupMs = performance.now() - start;
  const repetitions = 1;
  const allTimes = [];
  const result = { languages: {} };
  const add = (table, key, row, outcome) => {
    record(table[key] ??= emptyStats(), row, outcome);
  };
  for (const lang of languages) {
    const rows = fixtures[lang];
    const counts = {
      total: rows.length,
      by_split: Object.fromEntries(splits.map(split => [split, 0])),
      by_class: Object.fromEntries(classes.map(cls => [cls, 0])),
      by_split_class: Object.fromEntries(splits.map(split => [split, Object.fromEntries(classes.map(cls => [cls, 0]))])),
    };
    const metrics = {
      overall: emptyStats(),
      by_class: {},
      by_split: {},
    };
    const times = [];
    for (const row of rows) {
      counts.by_split[row.split]++;
      counts.by_class[row.class]++;
      counts.by_split_class[row.split][row.class]++;
      const t = performance.now();
      const ranked = rank(lex, row.input);
      const elapsed = performance.now() - t;
      times.push(elapsed);
      allTimes.push(elapsed);
      const outcome = classify(row, lex, ranked);
      record(metrics.overall, row, outcome);
      add(metrics.by_class, row.class, row, outcome);
      add(metrics.by_split, row.split, row, outcome);
    }
    const sortObject = (object, order) => {
      const out = {};
      for (const key of order) {
        if (key in object) out[key] = object[key];
      }
      return out;
    };
    result.languages[lang] = {
      counts: {
        total: counts.total,
        by_split: sortObject(counts.by_split, splits),
        by_class: sortObject(counts.by_class, classes),
        by_split_class: Object.fromEntries(splits.map(split => [split, sortObject(counts.by_split_class[split], classes)])),
      },
      metrics: {
        overall: metrics.overall,
        by_class: sortObject(metrics.by_class, classes),
        by_split: sortObject(metrics.by_split, splits),
      },
      timing: { warm_p95_ms: Number(p95(times).toFixed(4)) },
    };
  }
  result.timing = {
    cold_load_and_first_lookup_ms: Number(coldLoadAndFirstLookupMs.toFixed(3)),
    warm_p95_ms: Number(p95(allTimes).toFixed(4)),
    repetitions,
  };
  lex.free();
  return result;
}

const statKeys = [
  "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "other_manual", "other_auto", "interruptions", "auto_on_controls", "explicit_accent_reachable",
];

function formatStats(name, stats) {
  const cells = statKeys.map(key => {
    const value = stats[key];
    const pct = stats.n ? ` (${(value * 100 / stats.n).toFixed(1)}%)` : "";
    return `${key}=${value}${key === "n" ? "" : pct}`;
  });
  return `${name}: ${cells.join(" ")}`;
}

export function formatText(result) {
  const lines = [];
  lines.push("Offline typing corpus (frozen word-alone baseline; all six dictionaries enabled)");
  lines.push("Columns/keys: n, exact (strict gold), accepted (alternate target), abstain (no suggestion), wrong_manual, wrong_auto, other_manual/other_auto (ambiguous only, not scored wrong), interruptions (suggestion on control/name/slang_tech), auto_on_controls (automatic edits on split=control), explicit_accent_reachable (lex.accent matches gold/accept).");
  for (const lang of languages) {
    const entry = result.languages[lang];
    const counts = entry.counts;
    const classesText = classes.filter(cls => counts.by_class[cls]).map(cls => `${cls}=${counts.by_class[cls]}`).join(", ");
    lines.push("");
    lines.push(`${lang}: total=${counts.total} splits=${splits.map(s => `${s}=${counts.by_split[s]}`).join(",")} classes=${classesText}`);
    lines.push(`  ${formatStats("overall", entry.metrics.overall)}`);
    for (const cls of classes) {
      if (entry.metrics.by_class[cls]) {
        lines.push(`  ${formatStats(`class ${cls}`, entry.metrics.by_class[cls])}`);
      }
    }
    lines.push(`  warm_p95_ms=${entry.timing.warm_p95_ms}`);
  }
  lines.push("");
  lines.push(`all: cold_load_and_first_lookup_ms=${result.timing.cold_load_and_first_lookup_ms} warm_p95_ms=${result.timing.warm_p95_ms} repetitions=${result.timing.repetitions}`);
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const rootArg = args.find(arg => !arg.startsWith("--")) ?? "dist";
  const root = resolve(rootArg);
  const fixtures = loadFixtures();
  const result = await evaluate(root, fixtures);
  if (json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else {
    console.log(formatText(result));
  }
}

if (process.argv[1] &&
    resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  await main();
}
