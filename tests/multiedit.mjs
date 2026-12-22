import { readFileSync as read } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const root = process.argv[2] ?? "dist";
const load = (name) => import(pathToFileURL(resolve(root, name)));
const { default: init, Lexicon } = await load("generated/umb_wasm.js");
const { rank, manualOnly } = await load("dictionary.js");
await init({
  module_or_path: read(resolve(root, "generated/umb_wasm_bg.wasm")),
});
const lex = new Lexicon();
const sets = process.argv.includes("--holdout")
  ? {
      en: [
        "hospital",
        "morning",
        "believe",
        "information",
        "picture",
        "another",
      ],
      ru: ["помощник", "внимание", "половина", "свобода", "собачка", "природа"],
      de: [
        "wichtig",
        "bringen",
        "bekommen",
        "glauben",
        "bleiben",
        "problematisch",
      ],
      fr: ["revenir", "chambre", "journal", "demande", "exemple", "maladie"],
      es: ["familia", "contigo", "persona", "corazón", "derecho", "historia"],
      it: ["pensare", "signore", "parlare", "mattina", "ragazza", "giovane"],
    }
  : process.argv.includes("--fresh")
    ? {
        en: [
          "mountain",
          "language",
          "different",
          "remember",
          "beautifully",
          "tomorrow",
        ],
        ru: [
          "пожалуйста",
          "разговор",
          "квартира",
          "самолёт",
          "счастье",
          "праздник",
        ],
        de: [
          "schlafen",
          "brauchen",
          "natürlich",
          "vergessen",
          "zusammen",
          "gestern",
        ],
        fr: [
          "famille",
          "vraiment",
          "attention",
          "musique",
          "travail",
          "histoire",
        ],
        es: [
          "hermano",
          "necesito",
          "problema",
          "siempre",
          "gracias",
          "después",
        ],
        it: [
          "domanda",
          "bambino",
          "arrivare",
          "momento",
          "insieme",
          "qualcosa",
        ],
      }
    : {
        en: [
          "beautiful",
          "development",
          "important",
          "something",
          "education",
          "international",
        ],
        ru: [
          "путешествие",
          "телевизор",
          "библиотека",
          "сегодня",
          "университет",
          "образование",
        ],
        de: [
          "verstehen",
          "arbeiten",
          "sprechen",
          "vielleicht",
          "antworten",
          "eigentlich",
        ],
        fr: [
          "ordinateur",
          "personne",
          "maintenant",
          "toujours",
          "possible",
          "beaucoup",
        ],
        es: [
          "ventilador",
          "importante",
          "trabajar",
          "estudiante",
          "pregunta",
          "palabra",
        ],
        it: [
          "importante",
          "possibile",
          "ragazzo",
          "scrivere",
          "settimana",
          "famiglia",
        ],
      };
for (const lang of Object.keys(sets)) {
  const data = (ext) => read(resolve(root, lang + "." + ext), "utf8");
  lex.add(data("aff"), data("dic"));
}
// Uncurated check. Draw 50 stems per packaged dictionary with a fixed seed.
// Keep even accidental real-word collisions. Such cases should remain unchanged.
const sample = process.argv.includes("--sample");
let seed = Number(process.argv[4] ?? 142212);
function random(limit) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % limit;
}
function corrupt(word, lang) {
  const alphabet =
    lang === "ru"
      ? "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"
      : "abcdefghijklmnopqrstuvwxyz";
  let result = word;
  // Work from right to left so the disjoint positions stay stable.
  for (const i of [word.length - 3, 1]) {
    const left = result.slice(0, i),
      right = result.slice(i + 1);
    let c;
    do {
      c = alphabet[random(alphabet.length)];
    } while (c === result[i]);
    switch (random(97) % 4) {
      case 0:
        result = left + right;
        break;
      case 1:
        result = left + c + right;
        break;
      case 2:
        result = left + c + result.slice(i);
        break;
      default:
        result = left + right[0] + result[i] + right.slice(1);
        break;
    }
  }
  return result;
}
const times = [];
for (const [lang, words] of Object.entries(sets)) {
  let hit = 0,
    wrong = 0,
    autoWrong = 0;
  if (sample) {
    const roots = read(resolve(root, lang + ".dic"), "utf8")
      .split(/\r?\n/)
      .map((line) => line.split(/[\/\s]/)[0])
      .filter(
        (word) =>
          /^\p{Ll}{7,11}$/u.test(word) &&
          word[1] !== word[2] &&
          word.at(-3) !== word.at(-2),
      );
    const chosen = new Set();
    for (let i = 0; i < 500 && chosen.size < 50; i++) {
      const w = roots[random(roots.length)];
      if (lex.known(w)) chosen.add(w);
    }
    assert.equal(chosen.size, 50);
    words.splice(0, words.length, ...chosen);
  }
  for (const word of words) {
    const c = lang === "ru" ? "ф" : "x";
    const inputs = sample
      ? [corrupt(word, lang)]
      : process.argv.includes("--holdout")
        ? [
            word.slice(0, 1) + word.slice(2, -3) + word.slice(-2),
            word.slice(0, 3) + c + word.slice(4, -2) + c + word.slice(-1),
            word.slice(0, 3) + c + word.slice(3, -2) + word.slice(-1),
            word.slice(0, 3) + c + word.slice(3, -2) + c + word.slice(-2),
          ]
        : process.argv.includes("--fresh")
          ? [
              word.slice(0, 2) + word.slice(3, -3) + word.slice(-2),
              word.slice(0, 1) + c + word.slice(2, -3) + c + word.slice(-2),
              word.slice(0, 2) + c + word.slice(2, -3) + word.slice(-2),
              word.slice(0, 2) + c + word.slice(2, -3) + c + word.slice(-3),
            ]
          : [
              word.slice(0, 1) + word.slice(2, -2) + word.slice(-1),
              word.slice(0, 2) + c + word.slice(3, -2) + c + word.slice(-1),
              word.slice(0, 1) + c + word.slice(1, -2) + word.slice(-1),
              word.slice(0, 1) + c + word.slice(1, -2) + c + word.slice(-2),
            ];
    for (const input of inputs) {
      const t = performance.now();
      const choice = rank?.(lex, input);
      const top = rank
        ? choice?.replacement
        : (lex.correct(input) ?? lex.suggest(input));
      times.push(performance.now() - t);
      if (top === word) hit++;
      else if (top) {
        wrong++;
        if (rank ? !choice.manual : !manualOnly(input, lex.correct(input)))
          autoWrong++;
        if (!sample) console.log(input, word, top);
      }
    }
  }
  if (rank && sample) {
    assert(hit >= 25, lang);
    assert(autoWrong <= 3, lang);
  }
  if (rank && !sample) {
    assert(hit >= 15, lang);
    assert.equal(autoWrong, 0, lang);
  }
  console.log(lang, {
    hit,
    wrong,
    autoWrong,
    known: words.filter((w) => lex.known(w)).length,
  });
}
console.log(
  "p95",
  times.sort((a, b) => a - b)[Math.ceil(0.95 * times.length) - 1],
);
lex.free();
