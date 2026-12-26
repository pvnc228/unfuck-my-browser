# P20.2 context fixture provenance

Derived on 26 December 2026 from the committed P20.1 fixtures in `tests/fixtures/typing/`.
The source word pairs, splits and base attributions are unchanged; see `../typing/PROVENANCE.md` and `../typing/NOTICE.md` (reproduced in `NOTICE.md`).
Only derived single-word pairs and authored fictional context phrases are committed; no third-party sentences, essays, metadata, messages, emails, URLs or digits are included.

## Derivation rule

For each P20.1 row, compute `h = SHA-256("umb-p20-context-v1\\t" + lang + "\\t" + input)` (hex). Let `v = int(h[0:8], 16) % 4` and `partner` be the language at index `(index(lang) + 1 + int(h[8:10], 16) % 5) % 6` in `[en, ru, de, fr, es, it]`.

- `v = 0`: `context.before` is the full target-language template; no `context.lang`.
- `v = 1`: full target-language template; `context.lang = lang`.
- `v = 2`: partner template last 4 words + target template last 3 words; no `context.lang` (recent words switch to target).
- `v = 3`: same switch phrase with stale `context.lang = partner` (hint contradicts recent words).

Templates (authored fictional word lists):

- `en`: `we are waiting for the review today`
- `ru`: `мы хотим проверить этот текст сегодня`
- `de`: `wir wollen heute noch lesen`
- `fr`: `nous voulons lire ce texte toujours`
- `es`: `queremos leer este texto otra vez hoy`
- `it`: `vogliamo leggere questo testo oggi nuovo`

Rows keep the P20.1 `lang`, `split`, `input`, `gold`/`accept` and `class`; `base_source` records the P20.1 `source`, and `source` is `authored-fictional-p20.2-context`.
No rows or split labels were changed or selected using baseline outcomes; rows were transformed deterministically from the committed P20.1 files.

## Counts and hashes

| Lang | Rows | plain_nohint | plain_hint | switch_nohint | switch_stalehint | Bytes | SHA-256 |
|---|---:|---:|---:|---:|---:|---:|---|
| `en.jsonl` | 130 | 20 | 38 | 42 | 30 | 32503 | `e71ba56c90e3f6dbc45c4c53a6e979177da057abdeffeaeb40a78b5c1c8a4efc` |
| `ru.jsonl` | 131 | 27 | 38 | 29 | 37 | 39166 | `0da5f9515e95f772f11e9263ce7023058a8476b1777ece08b2fdd95dc300ead3` |
| `de.jsonl` | 130 | 39 | 32 | 21 | 38 | 31499 | `e06c4472343c209d4cfc0af7cd0cb33e2c4818bdcbeba016d6c42cda19c2e04f` |
| `fr.jsonl` | 130 | 31 | 27 | 38 | 34 | 31734 | `643be213f98b5ebdab8431d338294436020d378a6fafb13d10f2727b57d4c3c8` |
| `es.jsonl` | 130 | 32 | 40 | 28 | 30 | 32058 | `a460cbcc028771b256a68366d4d32c354067ab20d69bca6ea635738fb17bcad2` |
| `it.jsonl` | 130 | 35 | 29 | 30 | 36 | 32111 | `24d7dd4b6779d03de38b12a3a24aff2013808fd669ba01338a65b9fb193bca11` |

## Limitations

Templates are short authored phrases, not sentences from natural messages; language-switch and stale-hint rows are controlled cases, not a population sample.
The experiment tests dictionary-membership language evidence plus `context.lang` hints; local bigram/trigram statistics and larger frequency tables are not included because no licensed data was added.
The context experiment is offline only: no product behavior, UI, storage or permissions change. Word-alone P20.1 results remain the frozen baseline.
