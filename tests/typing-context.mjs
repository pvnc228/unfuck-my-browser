import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { languages, splits, classes } from "./typing-corpus.mjs";

const dangerClasses = new Set(["real_word", "ambiguous", "control", "name", "slang_tech"]);
const controlLike = new Set(["control", "name", "slang_tech"]);

export const DEFAULT_CONFIG = Object.freeze({ window: 5, hintWeight: 4, minScore: 4, margin: 2 });
export const TEMPLATES = Object.freeze({
  en: Object.freeze(["we", "are", "waiting", "for", "the", "review", "today"]),
  ru: Object.freeze(["мы", "хотим", "проверить", "этот", "текст", "сегодня"]),
  de: Object.freeze(["wir", "wollen", "heute", "noch", "lesen"]),
  fr: Object.freeze(["nous", "voulons", "lire", "ce", "texte", "toujours"]),
  es: Object.freeze(["queremos", "leer", "este", "texto", "otra", "vez", "hoy"]),
  it: Object.freeze(["vogliamo", "leggere", "questo", "testo", "oggi", "nuovo"]),
});

export function deriveContext(lang, input) {
  const index = languages.indexOf(lang);
  if (index < 0) throw Error("Unknown language");
  const digest = createHash("sha256").update(`umb-p20-context-v1\t${lang}\t${input}`).digest("hex");
  const variant = parseInt(digest.slice(0, 8), 16) % 4;
  const target = TEMPLATES[lang];
  if (variant === 0) return { before: [...target] };
  if (variant === 1) return { before: [...target], lang };
  const partner = languages[(index + 1 + parseInt(digest.slice(8, 10), 16) % 5) % 6];
  const before = [...TEMPLATES[partner].slice(-4), ...target.slice(-3)];
  return variant === 2 ? { before } : { before, lang: partner };
}

export function contextFixtureDirectory() {
  return resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "typing-context");
}

export function loadContextFixtures(directory = contextFixtureDirectory()) {
  const fixtures = {};
  for (const lang of languages) {
    const text = readFileSync(resolve(directory, `${lang}.jsonl`), "utf8");
    fixtures[lang] = text.split("\n").filter(Boolean).map(line => JSON.parse(line));
  }
  return fixtures;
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

function classify(row, lex, merged, ranked) {
  const top = ranked?.replacement ?? null;
  const automatic = Boolean(ranked && !ranked.manual);
  const targets = row.gold !== undefined ? [row.gold] : row.accept;
  const accent = merged.accent(row.input) ?? null;
  let kind;
  if (row.gold !== undefined) {
    if (top === null) kind = "abstain";
    else if (top === row.gold) kind = "exact";
    else if (row.accept?.includes(top)) kind = "accepted";
    else kind = automatic ? "wrong_auto" : "wrong_manual";
  } else {
    if (top === null) kind = "abstain";
    else if (row.accept.includes(top)) kind = "accepted";
    else kind = automatic ? "other_auto" : "other_manual";
  }
  const interruption = controlLike.has(row.class) && top !== null;
  const autoOnControl = row.split === "control" && automatic && top !== null;
  const accentReachable = accent !== null && targets.includes(accent);
  const hit = kind === "exact" || kind === "accepted";
  return { top, kind, hit, automatic, interruption, autoOnControl, accentReachable };
}

function record(stats, row, outcome) {
  stats.n++;
  stats[outcome.kind]++;
  if (outcome.interruption) stats.interruptions++;
  if (outcome.autoOnControl) stats.auto_on_controls++;
  if (outcome.accentReachable) stats.explicit_accent_reachable++;
}

function emptyStatsTree() {
  const byClass = Object.fromEntries(classes.map(cls => [cls, emptyStats()]));
  const bySplit = Object.fromEntries(splits.map(split => [split, emptyStats()]));
  return { overall: emptyStats(), by_class: byClass, by_split: bySplit };
}

function addStats(target, row, outcome) {
  record(target.overall, row, outcome);
  record(target.by_class[row.class], row, outcome);
  record(target.by_split[row.split], row, outcome);
}

function dominantLanguage(row, lexes, config) {
  const before = Array.isArray(row.context?.before) ? row.context.before : [];
  const recent = before.slice(-config.window);
  const scores = Object.fromEntries(languages.map(lang => [lang, 0]));
  for (let index = 0; index < recent.length; index++) {
    const word = recent[index];
    const weight = index + 1;
    for (const lang of languages) {
      if (lexes[lang].known(word)) scores[lang] += weight;
    }
  }
  if (config.hintWeight && typeof row.context?.lang === "string" &&
      Object.hasOwn(scores, row.context.lang)) {
    scores[row.context.lang] += config.hintWeight;
  }
  const ordered = [...languages].sort((a, b) =>
    scores[b] - scores[a] || languages.indexOf(a) - languages.indexOf(b));
  const top = ordered[0];
  const second = ordered[1];
  if (scores[top] < config.minScore || scores[top] - scores[second] < config.margin) return null;
  return top;
}

export async function createEngine(root) {
  const base = resolve(root);
  const initMod = await import(pathToFileURL(resolve(base, "generated/umb_wasm.js")));
  await initMod.default({ module_or_path: readFileSync(resolve(base, "generated/umb_wasm_bg.wasm")) });
  const { Lexicon } = initMod;
  const { rank } = await import(pathToFileURL(resolve(base, "dictionary.js")));
  const read = (lang, ext) => readFileSync(resolve(base, `${lang}.${ext}`), "utf8");
  const merged = new Lexicon();
  for (const lang of languages) merged.add(read(lang, "aff"), read(lang, "dic"));
  const lexes = {};
  for (const lang of languages) {
    const lex = new Lexicon();
    lex.add(read(lang, "aff"), read(lang, "dic"));
    lexes[lang] = lex;
  }
  return {
    evaluate(fixtures, config = DEFAULT_CONFIG) {
      const variants = ["baseline", "dominant", "fill"];
      const result = Object.fromEntries(variants.map(name => [name, { languages: {} }]));
      const comparison = Object.fromEntries(variants.filter(name => name !== "baseline").map(name =>
        [name, Object.fromEntries(languages.map(lang => [lang, {
          changed: 0, dominant: 0, gained: 0, lost: 0, wrong_new: 0,
          heldout_base_correct: 0, heldout_variant_correct: 0,
          heldout_base_wrong: 0, heldout_variant_wrong: 0,
          heldout_base_wrong_auto: 0, heldout_variant_wrong_auto: 0,
          danger_wrong_auto: 0, control_wrong: 0, control_interruptions: 0,
        }]))]));
      for (const lang of languages) {
        const rows = fixtures[lang];
        const stats = Object.fromEntries(variants.map(name => [name, emptyStatsTree()]));
        for (const row of rows) {
          const known = merged.known(row.input);
          const base = rank(merged, row.input);
          const baseTop = base?.replacement ?? null;
          const dominant = known ? null : dominantLanguage(row, lexes, config);
          let candidate = null;
          if (dominant && !known) {
            candidate = rank(lexes[dominant], row.input)?.replacement ?? null;
            if (candidate === baseTop) candidate = null;
          }
          const ranked = {
            baseline: base,
            dominant: candidate !== null ? { replacement: candidate, manual: true } : base,
            fill: baseTop === null && candidate !== null ? { replacement: candidate, manual: true } : base,
          };
          const outcomes = Object.fromEntries(variants.map(name =>
            [name, classify(row, lexes[lang], merged, ranked[name])]));
          for (const name of variants) addStats(stats[name], row, outcomes[name]);
          for (const name of variants.filter(n => n !== "baseline")) {
            const c = comparison[name][lang];
            const outcome = outcomes[name];
            const baseOutcome = outcomes.baseline;
            const baseWrong = baseOutcome.kind === "wrong_manual" || baseOutcome.kind === "wrong_auto";
            const variantWrong = outcome.kind === "wrong_manual" || outcome.kind === "wrong_auto";
            if (outcome.top !== baseOutcome.top) c.changed++;
            if (dominant) c.dominant++;
            if (row.split === "heldout") {
              if (baseOutcome.hit) c.heldout_base_correct++;
              if (outcome.hit) c.heldout_variant_correct++;
              if (baseWrong) c.heldout_base_wrong++;
              if (variantWrong) c.heldout_variant_wrong++;
              if (baseOutcome.kind === "wrong_auto") c.heldout_base_wrong_auto++;
              if (outcome.kind === "wrong_auto") c.heldout_variant_wrong_auto++;
              if (outcome.hit && !baseOutcome.hit) c.gained++;
              if (!outcome.hit && baseOutcome.hit) c.lost++;
              if (variantWrong && !baseWrong) c.wrong_new++;
            }
            if ((row.split === "control" || dangerClasses.has(row.class)) &&
                outcome.kind === "wrong_auto") c.danger_wrong_auto++;
            if (row.split === "control" && variantWrong) c.control_wrong++;
            if (row.split === "control" && outcome.interruption) c.control_interruptions++;
          }
        }
        for (const name of variants) {
          const entry = stats[name];
          result[name].languages[lang] = {
            metrics: {
              overall: entry.overall,
              by_class: entry.by_class,
              by_split: entry.by_split,
            },
          };
        }
      }
      const gates = {};
      for (const name of ["dominant", "fill"]) {
        const perLang = comparison[name];
        let netGain = 0;
        let nonNegative = 0;
        let zeroDangerAuto = true;
        let zeroLost = true;
        let noWrongIncrease = true;
        let noWrongAutoIncrease = true;
        for (const lang of languages) {
          const c = perLang[lang];
          netGain += c.heldout_variant_correct - c.heldout_base_correct;
          if (c.heldout_variant_correct >= c.heldout_base_correct) nonNegative++;
          if (c.danger_wrong_auto !== 0) zeroDangerAuto = false;
          if (c.lost !== 0) zeroLost = false;
          if (c.heldout_variant_wrong > c.heldout_base_wrong) noWrongIncrease = false;
          if (c.heldout_variant_wrong_auto > c.heldout_base_wrong_auto) noWrongAutoIncrease = false;
        }
        gates[name] = {
          net_heldout_gain: netGain,
          non_negative_languages: nonNegative,
          zero_danger_wrong_auto: zeroDangerAuto,
          zero_lost_heldout: zeroLost,
          no_wrong_increase: noWrongIncrease,
          no_wrong_auto_increase: noWrongAutoIncrease,
          passes: zeroDangerAuto && zeroLost && noWrongIncrease && noWrongAutoIncrease &&
            netGain >= 10 && nonNegative >= 4,
        };
      }
      return { config, variants: result, comparison, gates };
    },
    free() {
      merged.free();
      for (const lang of languages) lexes[lang].free();
    },
  };
}

export async function evaluateContext(root, fixtures = loadContextFixtures(), config = DEFAULT_CONFIG) {
  const engine = await createEngine(root);
  try {
    return engine.evaluate(fixtures, config);
  } finally {
    engine.free();
  }
}

const statKeys = [
  "n", "exact", "accepted", "abstain", "wrong_manual", "wrong_auto",
  "other_manual", "other_auto", "interruptions", "auto_on_controls",
  "explicit_accent_reachable",
];

function formatStats(name, stats) {
  return `${name}: ` + statKeys.map(key => `${key}=${stats[key]}`).join(" ");
}

export function formatText(evaluation) {
  const lines = [];
  lines.push("P20.2 offline context/language experiment (word-alone merged baseline vs per-language candidates)");
  lines.push(`config: window=${evaluation.config.window} hintWeight=${evaluation.config.hintWeight} minScore=${evaluation.config.minScore} margin=${evaluation.config.margin}`);
  for (const variant of ["baseline", "dominant", "fill"]) {
    lines.push("");
    lines.push(`=== ${variant} ===`);
    for (const lang of languages) {
      const metrics = evaluation.variants[variant].languages[lang].metrics;
      lines.push(`${lang}: ${formatStats("overall", metrics.overall)}`);
      for (const split of splits) {
        lines.push(`  ${formatStats(`split ${split}`, metrics.by_split[split])}`);
      }
      for (const cls of classes) {
        if (metrics.by_class[cls].n) lines.push(`  ${formatStats(`class ${cls}`, metrics.by_class[cls])}`);
      }
    }
    if (variant !== "baseline") {
      lines.push(`comparison: ${JSON.stringify(evaluation.comparison[variant])}`);
      lines.push(`gates: ${JSON.stringify(evaluation.gates[variant])}`);
    }
  }
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const rootArg = args.find(arg => !arg.startsWith("--")) ?? "dist";
  const evaluation = await evaluateContext(resolve(rootArg));
  if (json) process.stdout.write(JSON.stringify(evaluation, null, 2) + "\n");
  else console.log(formatText(evaluation));
}

if (process.argv[1] &&
    resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  await main();
}
