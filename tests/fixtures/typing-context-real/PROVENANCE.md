# P20 real-context fixtures provenance

This directory contains the offline real-context fixture layer for the P20
context-data stage, extracted and frozen on 26 December 2026 from a pinned
Tatoeba snapshot. All files are derived data; raw Tatoeba archives remain
ignored under `target/p20-data/` and are not committed. The word pairs and
splits are copied unchanged from `tests/fixtures/typing/` (see
`../typing/PROVENANCE.md` and `../typing/NOTICE.md`; base notices reproduced
in `NOTICE.md`). No product behavior, packaged dictionary, extension asset
or root `NOTICE.txt` changed.

## Licence and attribution

- Tatoeba Terms of Use checked 26 December 2026 (https://tatoeba.org/en/terms_of_use):
  textual sentences default to CC BY 2.0 FR with attribution to the author;
  sentences in the CC0 export may be used under CC0; weekly exports are
  updated Saturdays 06:30 UTC. Downloads documentation:
  https://tatoeba.org/en/downloads .
- Used sentence licence is `CC0-1.0` when its sentence ID appears in the
  pinned per-language CC0 export, otherwise `CC-BY-2.0-FR`. CC BY 2.0 FR
  attribution (sentence ID + public Tatoeba username, no other metadata) is
  listed in `ATTRIBUTION.md`; CC0 sentence IDs are recorded there too.
  Full sentences, translations, dates, URLs, emails and usernames are not
  stored in the JSONL fixtures. These notices are attribution information,
  not legal advice.

## Pinned snapshot files (checked 26 December 2026; ignored locally, not committed)

| Lang | Detailed export (`*_sentences_detailed.tsv.bz2`) size | SHA-256 | Last-Modified | CC0 export (`*_sentences_CC0.tsv.bz2`) size | SHA-256 |
|---|---:|---|---|---:|---|
| en (eng) | 35,065,217 | `5f86db739866d0b2950a3fe91bf8d1070843f5c1f9eaf8378eeb84c8877782f4` | `Sat, 26 Dec 2026 06:36:55 GMT` | 1,288,887 | `5f618742ccf2485934b2f56573d6b4f61bc7a6ccc6e87e0c12ddb6a47f554cfa` |
| ru (rus) | 23,911,649 | `cfdecc586e863919f49cbcb641e7a34a8b7943fe5403767130be37a58464deca` | `Sat, 26 Dec 2026 06:36:55 GMT` | 518,547 | `4ad09c5a2e111966483264a45a9f674bb04a652e887a5fc2c1dfe03ce2f22f56` |
| de (deu) | 17,826,467 | `57e5e7353e4844aaf79472662fa58ac6854fa14a1d7d9f274ae54b7ecb4f5d1b` | `Sat, 26 Dec 2026 06:36:55 GMT` | 1,852 | `df8c16713e5715a0e1343bc1195004463e7facee08863d3cd709cbf123a74587` |
| fr (fra) | 14,993,108 | `7888d4195085d25702cd2a0124e614a25ea5d6f33d449fa28b3c765f27dc4fb3` | `Sat, 26 Dec 2026 06:36:55 GMT` | 312,639 | `6a186386a4c6c2356a57a27946a60ea659c99758ceb52debeb84991ce0672659` |
| es (spa) | 9,561,386 | `00d60002d7885a77d2d1ff042c8188384e7e6d7b65b80c07e62e917de0804fbf` | `Sat, 26 Dec 2026 06:36:55 GMT` | 2,266 | `e8cecab4e084fa4d9843f66c1dab90c5747057e0bc63a758c406235297b636c7` |
| it (ita) | 15,081,235 | `b0f34e2f181924a7003825336be236ecfb0607f6420f23860c1b02318c21606d` | `Sat, 26 Dec 2026 06:36:55 GMT` | 1,015 | `3c73ed486b6a8b97044ea80063365612596e6e5ea1f143362ccb0725a84eb366` |

URLs: `https://downloads.tatoeba.org/exports/per_language/<iso3>/<iso3>_sentences_detailed.tsv.bz2`
and `.../<iso3>_sentences_CC0.tsv.bz2`. Snapshot timestamp: monthly/weekly
export dated 26 December 2026; detailed Last-Modified `Sat, 26 Dec 2026
06:36:55 GMT` (`2026-12-26T06:36:55Z`), dataset label `tatoeba-20261226`.

## Filters and selection rule

1. Read detailed rows `(sentence_id, lang3, text, username, date_added,
   date_modified)`; never commit text, username, dates or other metadata raw.
2. Normalize sentence text to NFC, tokenize with Unicode letter runs
   (`[^\W\d_]+`); keep sentences with 3–30 tokens and at most 160 UTF-16
   code units.
3. Reject sentences containing ASCII/Unicode digits, URLs, domain-like
   tokens (letter.letter), `@`/`#` handles, email-like forms, HTML/markup
   brackets or control characters. Allowed characters are Unicode letters,
   whitespace and basic sentence punctuation `.,!?;:'"«»“”‘’…-–—()`.
4. Reject non-CC0 sentences with a missing username. For en/ru/fr/es/it
   reject sentences with any uppercase character in a token after the first
   token. For de allow uppercase tokens but reject any token not present
   (case-insensitively: exact or lowercased form) in the enabled merged
   six-language dictionary.
5. Row target form: for `typo`/`accent`/`real_word` rows use `gold` (first
   sorted `accept[]` form if no `gold`); for `control`/`name`/`slang_tech`/
   `ambiguous` and any row without `gold`, use `input`. Match the target as
   a whole Unicode-letter token case-insensitively; take the preceding
   context tokens before its first occurrence with at least two preceding
   tokens, at most five tokens, lowercased and NFC-normalized. Reject
   single-token or empty contexts. Rows with no qualifying sentence are
   absent (never synthetic-filled).
6. Among qualifying sentences for a row choose the unique minimum by
   `SHA-256("umb-p20-real-context-v1\t" + lang + "\t" + input + "\t" +
   target + "\t" + sentence_id)` (ties by sentence ID). Selection is
   deterministic and independent of baseline outcomes, labels or splits.
7. Language hint: `h = SHA-256("umb-p20-real-hint-v1\t" + lang + "\t" +
   input)`; emit `context.lang = lang` only when the low bit of the first
   byte is 0 (`(int(h[0:2], 16) & 1) == 0`, hex), otherwise omit it. No
   deliberately wrong hint is emitted; P20.2 authored fixtures keep their
   stale-hint controls.
8. Copy `lang`, `split`, `input`, `gold`/`accept[]`, `class` and `source`
   unchanged from P20.1. Store `context: { before: [...], lang? }` and
   `context_source: { origin: "real", dataset: "tatoeba-20261226",
   sentence_id, license: "CC0-1.0" | "CC-BY-2.0-FR" }`. No context from
   P20.1's authored controls is copied into real rows.

## Coverage and digests (frozen 26 December 2026)

| Lang | P20.1 rows | Real rows | Tune | Heldout | Control | Heldout context | CC BY | CC0 | Unique CC-BY IDs | CC0 IDs | Bytes | SHA-256 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| en | 130 | 117 | 57 | 56 | 4 | 56/60 | 111 | 6 | 111 | 6 | 33,153 | `ac68184fc77427cd36805f6f6f89b90ea4dfa9671560c1606fe15d21b0528e50` |
| ru | 131 | 108 | 50 | 50 | 8 | 50/60 | 102 | 6 | 102 | 6 | 35,135 | `1d5d522d4817857a0e7b2222b669e8cdd1312f170e6f9704c9a1b7dc8fa76359` |
| de | 130 | 82 | 36 | 41 | 5 | 41/60 | 82 | 0 | 82 | 0 | 23,717 | `0f143713bad8235ca4f8b8db880f406c852995b95846b35b2ad6575fa4cdebac` |
| fr | 130 | 70 | 34 | 31 | 5 | 31/60 | 64 | 6 | 63 | 6 | 19,734 | `f31882608ef977063f89dc1967ec3240c9fc5e80358d14b30b7f6459444b6e71` |
| es | 130 | 113 | 54 | 55 | 4 | 55/60 | 113 | 0 | 109 | 0 | 31,775 | `769b4ecc1df703c3855b2073ee42e6c4d08eb0920155c11023a1f981afd39aa7` |
| it | 130 | 115 | 55 | 56 | 4 | 56/60 | 115 | 0 | 113 | 0 | 32,318 | `29c4421cc5f36d7a44c22f588dc40b1b67af48630ea85216835eafd4009ff3c5` |

Total JSONL: 605 rows, 175,832 bytes. Coverage acceptance
(≥40 real-context rows and ≥20 held-out rows per language) is met for all six
languages. Missing rows per language (P20.1 rows without a qualifying real
sentence): en tune 3, heldout 4, control 6, ru tune 10, heldout 10, control 3, de tune 24, heldout 19, control 5, fr tune 26, heldout 29, control 5, es tune 6, heldout 5, control 6, it tune 5, heldout 4, control 6.

## Files and limitations

- `en.jsonl`, `ru.jsonl`, `de.jsonl`, `fr.jsonl`, `es.jsonl`, `it.jsonl`: real
  context rows only; `PROVENANCE.md`, `NOTICE.md`, `ATTRIBUTION.md` carry
  notices and attribution. These files are source-archive only via
  `scripts/release.py`; `.gitattributes` pins LF; root `NOTICE.txt` and
  packaged dictionaries/WASM/dist are unchanged.
- Excluded as context text: Eurac MERLIN v1.2 zip (CC BY-SA 4.0, learner
  essays/metadata; used only for P20.1 word pairs, archive SHA-256
  `949f1ef6c22e6602c28fc971115fa23c9a575a99c17adf8ca23630b928eb63eb`), COWS-L2H
  (Apache-2.0 learner essays/metadata), Leipzig/Wortschatz (requests timed
  out; no licence file in mirror), public word lists (formal/exam bias).
- No packaged bigram/count/frequency bytes were built or added. Future P20.5
  count/training packs must exclude every `sentence_id` present in these
  fixtures (and P20.1/P20.2 text) before building any counts.
- Tatoeba is community-contributed everyday/translated text, not chat/IM;
  filters reduce coverage (especially German compounds and French proper
  names), fragments are 2–5 lowercase words and lose surrounding sentence
  context. Tatoeba terms and community content may change; attribution and
  notices are not legal advice and do not resolve every licence question.
- Raw source archives are ignored locally under `target/p20-data/` and are
  not committed; extraction was deterministic from the pinned files above.
