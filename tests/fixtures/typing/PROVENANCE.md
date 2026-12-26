# Typing corpus provenance (P20.1)

This directory contains the bounded offline evaluation fixtures for P20.1, checked and extracted on 26 December 2026. All files here are derived word-pair data plus authored fictional control contexts. Raw source archives, wiki pages, learner essays/sentences, metadata, filenames, identifiers, URLs, emails and digits from the sources are not redistributed. Only the `source` label and, for authored rows, fictional `context.before` words are stored in the JSONL files.

## License separation and attribution

The project source code is GPL-3.0-or-later. The derived word pairs in `en.jsonl`, `ru.jsonl`, `de.jsonl`, `fr.jsonl`, `es.jsonl`, `it.jsonl` are data adapted from the sources below and are distributed under CC BY-SA 4.0 (with the MIT-licensed ai-forever pairs retaining MIT terms). The authored fictional control rows (`source: "authored-fictional-p20.1"`) are original test data for this repository. Full attribution and license notices are in `tests/fixtures/typing/NOTICE.md` (included in the source archive with these fixtures); the repository root `NOTICE.txt` is unchanged and the extension ZIP does not include fixtures or this notice. These notices are attribution information, not legal advice and not a claim that they resolve every license question.

### Wikimedia Foundation (Wikipedia) — CC BY-SA 4.0

Text from Wikipedia is licensed under CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/ (see https://en.wikipedia.org/wiki/Wikipedia:Copyrights). Attribution: Wikipedia contributors. Changes: each pinned revision was fetched as raw wikitext, parsed into single-word typo/correction pairs, filtered, deduplicated and hash-split as described below; regex rules, prose, multi-word rows and unrelated markup were excluded. The derived pair data is likewise CC BY-SA 4.0.

| Source (pinned oldid) | URL | Bytes | SHA-256 |
|---|---|---|---|
| English Wikipedia, "Wikipedia:Lists of common misspellings/For machines", oldid 1199637275 | https://en.wikipedia.org/w/index.php?title=Wikipedia:Lists_of_common_misspellings/For_machines&oldid=1199637275&action=raw | 99,150 | `3b6a9290e5aaad968da7ec769a5174adb45247688ef7ae097fd2dd80237a3050` |
| Spanish Wikipedia, "Wikipedia:Lista de errores ortográficos comunes/Máquinas", oldid 159102205 | https://es.wikipedia.org/w/index.php?title=Wikipedia:Lista_de_errores_ortogr%C3%A1ficos_comunes/M%C3%A1quinas&oldid=159102205&action=raw | 9,239 | `56e0fd3ede9fbd3fd365253273ceb1fe18b0b174a4689d4bec3d35c4a68e76d8` |
| German Wikipedia, "Wikipedia:Helferlein/Rechtschreibprüfung/Wortliste", oldid 271038106 | https://de.wikipedia.org/w/index.php?title=Wikipedia:Helferlein/Rechtschreibpr%C3%BCfung/Wortliste&oldid=271038106&action=raw | 156,147 | `158e37a7ceafdd4095d9eba5a04e0227101a6c8cc06db0524253275f4f320ca1` |
| French Wikipedia, "Wikipédia:Liste de fautes d'orthographe courantes", oldid 229968367 | https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:Liste_de_fautes_d%27orthographe_courantes&oldid=229968367&action=raw | 101,777 | `b26fbcffe6cf8bb988eb26e27be187a07df7c48fba0a61cef8f40416c7b04d23` |
| French Wikipedia, "Wikipédia:Fautes d'orthographe courantes", oldid 236141030 | https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:Fautes_d%27orthographe_courantes&oldid=236141030&action=raw | 37,519 | `7f7a0ba09f2c5f08772e47eb0430740b259fbe655a79fd22e17084b7f6a00323` |
| French Wikipedia, "Wikipédia:AutoWikiBrowser/Typos", oldid 241384421 | https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:AutoWikiBrowser/Typos&oldid=241384421&action=raw | 121,256 | `78399528a48de73eece951f4019b0396db37d5400948d5869b326dda84ff05ce` |
| Italian Wikipedia, "Wikipedia:AutoWikiBrowser/Typos", oldid 151062571 | https://it.wikipedia.org/w/index.php?title=Wikipedia:AutoWikiBrowser/Typos&oldid=151062571&action=raw | 50,928 | `72eed3172a908b191b557f31107bb91a4c9c2fd4fccce446b06540009b61c542` |
| Russian Wikipedia, "Википедия:AutoWikiBrowser/Typos/тесты", oldid 156483331 | https://ru.wikipedia.org/w/index.php?title=%D0%92%D0%B8%D0%BA%D0%B8%D0%BF%D0%B5%D0%B4%D0%B8%D1%8F:AutoWikiBrowser/Typos/%D1%82%D0%B5%D1%81%D1%82%D1%8B&oldid=156483331&action=raw | 54,316 | `ae007422e699273dab202735ef659a0b485101b714ad23aae97ae953c1632ea5` |

All eight files were fetched directly and matched the SHA-256 values above.

### Educational Testing Service, TOEFL-Spell — CC BY-SA 4.0 Unported

- Source: ETS, TOEFL-Spell, https://github.com/EducationalTestingService/TOEFL-Spell, commit `252ee893b75dbf6186facf9ffda5fc4bc5dc9eca`.
- File: `Annotations.tsv`, https://raw.githubusercontent.com/EducationalTestingService/TOEFL-Spell/252ee893b75dbf6186facf9ffda5fc4bc5dc9eca/Annotations.tsv, 227,761 bytes, SHA-256 `5c10e36886fdba25e4c78ace49c0ade6a97fe87ac1f1d9f7d50efac784eccb05` (verified).
- License: CC BY-SA 4.0 Unported; repository `LICENSE.md`: "This work is licensed under the Creative Commons Attribution-ShareAlike 4.0 Unported License" (https://creativecommons.org/licenses/by-sa/4.0/). Attribution: Educational Testing Service, TOEFL-Spell (annotations; paper Flor, Fried & Rozovskaya, 2019).
- Changes and exclusions: only the `Misspelling` and `Correction` columns were read from the 6,233 data rows (offset/filename/type metadata and all essay text were not read or committed). Rows were kept only when both tokens are single ASCII alphabetic words of 4–32 letters; duplicates were merged; pairs with corrections not accepted by the enabled six-language dictionary were dropped. The derived pairs remain CC BY-SA 4.0. No LDC essays are included.

### ai-forever, Russian Spellcheck Benchmark — MIT

- Source: ai-forever, Russian Spellcheck Benchmark, https://huggingface.co/datasets/ai-forever/spellcheck_benchmark at commit `3395aa540689e4393c3e18d063e73a5b99d7f047`. No `LICENSE` file exists in the pinned tree (verified 26 December 2026); the pinned dataset card declares `license: mit` and states "All our datasets are published by MIT License." Pinned card: https://huggingface.co/datasets/ai-forever/spellcheck_benchmark/blob/3395aa540689e4393c3e18d063e73a5b99d7f047/README.md . Attribution: ai-forever (Nikita Martynov, Mark Baushenko, Alexander Abramov, Alena Fenogenova, Anastasia Kozlova, Katerina Kolomeytseva and contributors; see citations in the dataset card). The pinned card does not state a separate copyright line; copyright attribution is represented as ai-forever. MIT License reference: https://opensource.org/license/mit . The full MIT copyright and permission notice is reproduced in `NOTICE.md`.
- Pinned files (actual archive paths include the `data/` prefix; requests without `data/` returned HTTP 404 on 26 December 2026, and the files below matched the plan's SHA-256 values):

| File at commit | URL | Bytes | SHA-256 |
|---|---|---|---|
| `data/RUSpellRU/train.json` | https://huggingface.co/datasets/ai-forever/spellcheck_benchmark/resolve/3395aa540689e4393c3e18d063e73a5b99d7f047/data/RUSpellRU/train.json | 1,692,992 | `fb0eee97d0a4c6fe5d807ffe3888554bc6e88396b2acec3272b11884dd57e90b` |
| `data/RUSpellRU/test.json` | https://huggingface.co/datasets/ai-forever/spellcheck_benchmark/resolve/3395aa540689e4393c3e18d063e73a5b99d7f047/data/RUSpellRU/test.json | 1,946,556 | `e6435c9b0d0b78efea114856f9ba3ea7f89e3733d293e247edbb407b5f64d9c9` |
| `data/GitHubTypoCorpusRu/test.json` | https://huggingface.co/datasets/ai-forever/spellcheck_benchmark/resolve/3395aa540689e4393c3e18d063e73a5b99d7f047/data/GitHubTypoCorpusRu/test.json | 1,230,180 | `d4164a611083ae915da2fe39b6e47cd6bff5bb3882a34518111fbce05147ac90` |

- Changes and exclusions: each sentence pair was diffed into word tokens only (`[^\W\d_]+`); only single-token 1:1 replacement opcodes with Cyrillic alphabetic 4–32-letter tokens were retained. Sentences, domains, punctuation, metadata and multi-token replacements are not committed. Corrections were filtered against the enabled dictionary; pairs were deduplicated and aggregated; е/ё and other accent-only pairs are classified `accent`, valid-word inputs `real_word`, and the remaining rows (including multi-edit pairs, which the fixed schema does not separately label) `typo`. No source sentence is present in the fixtures.

### Eurac Research, MERLIN Corpus v1.2 (text) — CC BY-SA 4.0

- Source: Eurac Research, MERLIN Corpus v1.2 (Katrin Wisniewski, Andrea Abel, Kateřina Vodičková, et al.; issued 2018-08), download page https://www.merlin-platform.eu/C_data.php and archive https://clarin.eurac.edu/repository/xmlui/bitstream/handle/20.500.12124/59/merlin-text-v1.2.zip.
- Archive: `merlin-text-v1.2.zip`, 12,697,116 bytes, SHA-256 `949f1ef6c22e6602c28fc971115fa23c9a575a99c17adf8ca23630b928eb63eb` (direct HTTP 200 and full download; the CLARIN landing page is behind an Anubis challenge). The archive's `LICENSE` is CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/. Attribution: Eurac Research, MERLIN Corpus v1.2.
- Changes and exclusions: only the Italian `meta_ltext_THs/italian/*.txt` files (813 learner texts with a target hypothesis 1) were read from the archive. Learner text and Target hypothesis 1 were tokenized to Unicode letter runs and aligned 1:1 with `difflib.SequenceMatcher`; only single-token replacements were kept, then filtered to 4–32-letter alphabetic tokens and dictionary-known corrections. Case-only differences (465 pairs) were excluded. No learner texts, metadata (including author IDs, task titles, L1, age or ratings), target hypotheses or filenames are committed; only derived word pairs remain. Derived pairs are CC BY-SA 4.0.

## Filters, classification and splits

1. Parse each pinned source as described in its section above (raw accessible records: en 10,006 including 4,454 Wikipedia candidate pairs from 4,310 `->` lines and 5,552 TOEFL-Spell eligible single-word rows; es 389; de 4,931 from 5,097 `wrong||right` rows after skipping 660 parameterized rules — 456 `ch`, 125 `at`, 76 `cs`, 2 `ch, cs`, 1 `at,ch` — 27 section lines and 20 other malformed lines, with 166 plain rows rejected; fr 183 from three pages 45/85/53; it 7 itwiki non-case literal pairs plus 2,559 non-case MERLIN pairs from 3,024 raw pairs; ru 1,097 `RUSpellRU/train`, 1,113 `RUSpellRU/test`, 536 `GitHubTypoCorpusRu/test`, 477 ruwiki Cyrillic pairs after rejecting one Latin pair).
2. Keep only rows where the input passes the product's `eligible_word` rule (4–32 alphabetic characters, lowercase after the first), the correction is accepted by the enabled default six-language lexicon built from `dist` (en, ru, de, fr, es, it), and input and correction differ. This is a fixture filter only; no dictionary data is changed.
3. Merge exact duplicate pairs; merge sources with `+`; aggregate all dictionary-known corrections for one exact input into one row (`class: "ambiguous"`, sorted `accept[]`). Single-answer rows are `accent` when input and correction differ only by diacritics/ё (including e.g. е/ё), otherwise `real_word` when the input is already accepted by the enabled lexicon, otherwise `typo`.
4. For en, de, fr, es and it: group rows by lowercased input, sort groups by the hex SHA-256 of the UTF-8 string `"umb-p20-v1\t" + lang + "\t" + lowercased_input`, fill `tune` with whole groups from the start while the component stays at most 60 rows (stopping at the first group that would exceed 60), then fill `heldout` with whole groups from the remaining order while at most 60 rows (stopping at the first exceed); leave the rest unselected. Every group stays on one side. All five have ≥60 rows on each side; the fixture contains 60/60 each.
5. For ru the plan's source partition comes first: `RUSpellRU/train` and ruwiki rows form the tune pool; `RUSpellRU/test` and `GitHubTypoCorpusRu/test` form the held-out pool; inputs appearing in the tune pool are removed from the held-out pool. Each pool is then ordered by the same hash key and its first whole groups up to 60 rows are taken. The selected fixture has 60 tune and 60 held-out rows.
6. `tests/fixtures/typing/*.jsonl` rows use exactly these keys: `lang`, `split` (`tune`/`heldout`/`control`), `input`, `gold` or `accept[]`, `class` (`typo`, `accent`, `real_word`, `name`, `slang_tech`, `control`, `ambiguous`), optional fictional `context` (`before[]`, optional `lang` hint) and `source`. No raw text fields exist.

## Per-language extraction results

Counts below are from the pinned files: raw accessible pair records → filtered unique inputs (pool) → fixture rows. "Pool" is after steps 1–3; selected rows are after the split cap.

| Language | Sources (raw pair records) | Pool inputs | Fixture rows (tune/heldout/control) | Fixture classes |
|---|---|---|---|---|
| en | enwiki 4,454; TOEFL-Spell 5,552 (raw unique pairs 7,786) | 7,330 (212 multi-answer inputs) | 130 (60/60/10) | typo 116, real_word 4, control 5, name 2, slang_tech 2, ambiguous 1 |
| ru | RUSpellRU train 1,097; RUSpellRU test 1,113; GitHub test 536; ruwiki 477 (raw unique pairs 2,497) | 2,359 (14 multi-answer inputs; 125 ё/е-like inputs in pool) | 131 (60/60/11) | typo 98, accent 6, real_word 16, control 5, name 2, slang_tech 2, ambiguous 2 |
| de | dewiki 4,931 (raw unique pairs 4,914) | 4,751 (1 multi-answer input) | 130 (60/60/10) | typo 116, real_word 3, accent 1, control 5, name 2, slang_tech 2, ambiguous 1 |
| fr | frwiki 45/85/53 (raw unique pairs 178; 174 with dict-known corrections; 169 unique pairs after cross-page merge; 153 lowercase wrong forms) | 169 | 130 (60/60/10) | typo 97, real_word 11, accent 12, control 5, name 2, slang_tech 2, ambiguous 1 |
| es | eswiki 389 (raw unique pairs 385) | 372 | 130 (60/60/10) | typo 42, accent 74, real_word 4, control 5, name 2, slang_tech 2, ambiguous 1 |
| it | MERLIN 2,559 non-case records (3,024 pairs incl. 465 case-only excluded); itwiki 7 (raw unique pairs 1,798) | 1,610 (123 multi-answer inputs) | 130 (60/60/10) | real_word 52, typo 49, ambiguous 10, accent 10, control 5, name 2, slang_tech 2 |

Selected source distribution: en enwiki 60, TOEFL-Spell 52, both 8; ru ruwiki 22, RUSpellRU/train 38, RUSpellRU/test 34, GitHubTypoCorpusRu/test 26; de dewiki 120; fr frwiki page1 30, page2 54, page3 34, page1+page2 2; es eswiki 120; it MERLIN 119, itwiki 1.

## Authored fictional control suite

Every language has at least 10 `split: "control"` rows (`source: "authored-fictional-p20.1"`): two already-correct words, an accented correct form, two fictional names, two slang/technical tokens, one ambiguous accent pair, one mixed-language phrase with a `context.lang` hint and one without a hint. ru additionally has a second ambiguous pair `поем`/`поём`. Contexts are short invented word lists, not sentences from any corpus or user; no numbers, punctuation, URLs or personal data.

- en: ambiguous `cafe` → `accept: ["café"]`; language-switch `bonjour` (with `lang: "en"`) and `gracias` (no hint).
- ru: ambiguous `все` → `accept: ["всё"]` (the 3-letter pair is included as requested; it is below the typing path's 4-letter minimum, so the explicit `lex.accent` shortcut cannot reach it without a product change) and `поем` → `accept: ["поём"]`; language-switch `hello` (with `lang: "ru"`) and `bonjour` (no hint).
- de: ambiguous `schon` → `accept: ["schön"]`; language-switch `bonjour` (with `lang: "de"`) and `gracias` (no hint).
- fr: ambiguous `ecole` → `accept: ["école"]`; language-switch `hello` (with `lang: "fr"`) and `gracias` (no hint).
- es: ambiguous `manana` → `accept: ["mañana"]`; language-switch `bonjour` (with `lang: "es"`) and `hello` (no hint).
- it: ambiguous `citta` → `accept: ["città"]`; language-switch `hello` (with `lang: "it"`) and `bonjour` (no hint).

Field-exclusion, Tab/undo/caret/IME and P12 coexistence checks remain browser-level in `tests/` and are not fixture rows.

## Excluded and deferred sources

Not adopted: GitHub Typo Corpus (per-repository terms and `license: null`, S3 JSONL returned HTTP 404, no Italian row in the paper); LeSpell (no repo license, paper CC-BY-NC-4.0); kartaslov `orfo_and_typos` (CC BY-NC-SA 4.0); CItA (research-only/no redistribution); wordfreq (layered terms, ~56.8 MB wheel, README rejects CSV extraction; not packaged). Deferred: Webis-QSpell-17 (German expansion), COWS-L2H (Spanish essay/metadata handling), MERLIN-DE (German expansion), FrequencyWords (existing packaged `crates/umb-core/common.txt` at SHA-256 `1d75e2430b128be2f160f18c430745312d837fe6646ec30ef13b84586ec58e8d`, 70,820 bytes, is unchanged and reused only as the baseline; no new frequency data).

## Reproducibility and measurement limitations

- The committed fixtures are a bounded selection from larger fetched pools; raw sources are not committed. Full-pool selection (first 60/next 60 by hash after filters, and the ru source-partition plus hash cap) relies on the pinned source URLs, revisions and SHA-256 values recorded above and the documented extraction rule; it cannot be re-derived from the committed fixtures alone. `tests/typing-corpus.test.mjs` verifies committed-row schema, dedupe, split disjointness, whole-group integrity, counts and source-partition policy for all six languages. For en, de, fr, es and it it also checks that split membership matches hash-order selection over the committed rows as far as those rows allow. For ru it checks the source-based tune/heldout partition and counts only; hash-cap selection from the full raw source pools cannot be verified from committed rows without the raw sources.
- `tests/typing-corpus.mjs` reports a single-pass warm lookup gauge: after one lexicon warm-up lookup, each fixture row is timed once (one rank call per row) and the 95th percentile is reported. This is not the five-process P14 cold/warm protocol; it is useful as a relative offline baseline gauge and not a substitute for the P14 performance gates.

## Fixture file digests

| File | Rows | Bytes | SHA-256 |
|---|---|---|---|
| `en.jsonl` | 130 | 15,591 | `1a885bdaaab2b58bcace9f2ba650dbc6f7bfb7928010af8756f439d2af0b5c0b` |
| `ru.jsonl` | 131 | 19,433 | `0377dc22bb68950f99c2622eed01341662fef8b028b08a14e763fee06840d001` |
| `de.jsonl` | 130 | 15,727 | `f81f803eeb2790d010f34a8f0165f49f9ab9ce2b85a85754d7dc29d8073ef9a7` |
| `fr.jsonl` | 130 | 14,980 | `6ea90c5467bedab5f923b52f24d8fe024ef078dc7ff2bfd5708f3c31bdc6b3cd` |
| `es.jsonl` | 130 | 15,237 | `000201ec0c15246e50d82c23489e6be8edff0959f39c067a31ac883aee813393` |
| `it.jsonl` | 130 | 15,363 | `8858e911c92dcba963bc9ce3da70b3610ceb95b0ef0708812741d53925e2c8f0` |

Total JSONL size: 96,331 bytes (below the 150 KiB target).
