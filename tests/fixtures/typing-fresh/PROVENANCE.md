# Fresh untouched held-out typing corpus provenance (P20.3)

This directory contains the fresh untouched held-out evaluation fixtures for
P20.3, extracted and frozen on 26 December 2026 from the same pinned P20.1
licensed sources and documented filters as `tests/fixtures/typing/`. The
source word pairs and licenses are unchanged; see `../typing/PROVENANCE.md`
and `../typing/NOTICE.md` (reproduced in `NOTICE.md`). No raw source text,
metadata, sentences, URLs, usernames, identifiers or filenames are committed
here, and no new license or third-party data is introduced.

## Extraction and freeze rule

1. Parse the same pinned source files listed in `../typing/PROVENANCE.md`
   using the same source rules and documented filters: keep single-word pairs
   whose input passes the product `eligible_word` rule (4–32 alphabetic
   letters, lowercase after the first), whose correction is accepted by the
   enabled default six-language lexicon built from `dist` (en, ru, de, fr,
   es, it), and whose input and correction differ. Merge exact duplicate
   pairs, merge sources with `+`, and aggregate multiple dictionary-known
   corrections for one exact input into an `accept[]` row (`class:
   "ambiguous"`). Classification matches P20.1 (`accent`, `real_word`,
   `typo`, `ambiguous`).
2. Drop every candidate whose lowercased input appears in any committed
   `tests/fixtures/typing/<lang>.jsonl` row for that language. Nothing was
   selected, tuned or filtered by baseline outcomes or gold labels.
3. Group the remaining rows by lowercased input so inputs sharing a name stay
   on one side. Order groups by the hex SHA-256 of the UTF-8 string
   `"umb-p20-fresh-v1\t" + lang + "\t" + lowercased_input` (ties by lowercased
   input).
4. The pre-set protocol treats `tune` as optional and unused for tuning.
   Because the hold-out sample is the one-shot evaluation target, fill
   `heldout` first with whole groups from the start while the component stays
   at most 40 rows (stopping at the first group that would exceed 40), then
   fill `tune` from the remaining order while at most 40 rows. No partial
   groups and no synthetic rows are added. `fr` is a thin remaining pool and
   has 40 held-out rows + 9 tune rows; all other languages have 40 + 40.
5. Each JSONL row copies the P20.1 source-row schema: `lang`, `split`,
   `input`, `gold` or sorted `accept[]`, `class`, and sorted unique `source`
   label(s) joined with `+`. No `context` field is present.

These fixtures are frozen before Rust/UI product code; the held-out outcomes
must be evaluated once, after the implementation is frozen, without tuning
the ordering on the fresh set. Extraction was deterministic from the pinned
raw files (ignored locally under `target/`, not committed).

## Counts and digests

| Lang | Remaining pool | Tune | Heldout | Heldout classes | Rows | Bytes | SHA-256 |
|---|---:|---:|---:|---|---:|---:|---|
| `en.jsonl` | 7,211 | 40 | 40 | typo 38, ambiguous 1, real_word 1 | 80 | 9,361 | `8157b6088751c6ee3b192bae6d7a289c1a961c6c6c98b308c76656f4c2191fa3` |
| `ru.jsonl` | 2,238 | 40 | 40 | typo 33, real_word 5, accent 1, ambiguous 1 | 80 | 11,985 | `fbe3a313521246a89784824eeea05aec24efe92d21e00bd56feac31309135bd4` |
| `de.jsonl` | 4,631 | 40 | 40 | typo 38, real_word 2 | 80 | 9,395 | `f5fdbf8d9ce61f3d5a35b6570959c7fc047e1d705ba12e625be72cefa1ef124e` |
| `fr.jsonl` | 49 | 9 | 40 | typo 34, accent 4, real_word 2 | 49 | 5,457 | `72e2705b3e5a1a38fd4f3f210af959d6f6bd988a45a6720cb7fb8ef3660adb7e` |
| `es.jsonl` | 252 | 40 | 40 | accent 26, typo 13, real_word 1 | 80 | 8,969 | `e147024ad2380245eb22bb6d19ddf25a7e6cf5eee86b21ec83e69123bd1e2dc3` |
| `it.jsonl` | 1,489 | 40 | 40 | real_word 21, typo 16, accent 2, ambiguous 1 | 80 | 9,054 | `3b1c3a9aa3565cd71cf0670bf57e54e9bbcfbacff585e8b0103285e52a956cd2` |

Total JSONL size: 54,221 bytes (80+80+80+49+80+80 = 449 rows; 240 held-out
rows, 209 tune rows). `fr` has only 49 non-committed pool inputs, so its
held-out component stops at 40 and tune takes the remaining 9; all others
have 40/40.

## Source accounting and limitations

- Source revisions, URLs, license terms, SHA-256 values and exclusions are
  the same as `../typing/PROVENANCE.md`; base attribution notices are in
  `../typing/NOTICE.md` and reproduced in `NOTICE.md`. Root `NOTICE.txt` is
  unchanged and the extension ZIP does not include fixtures.
- The fresh rows are a bounded selection from the remaining pools, not a new
  corpus or a population sample. `fr` has the thinnest remaining pool (49
  rows); gaps are reported as smaller counts rather than padded.
- Full-pool reproducibility depends on the pinned raw sources (ignored and
  not committed) plus the documented extraction rule. `tests/typing-fresh.test.mjs`
  verifies committed-row schema, provenance labels, digests, whole-group
  split integrity, non-overlap with P20.1 inputs and reproducible hash
  ordering over the committed rows.
