# Context reranking table

`extension/rerank.bin` (packaged in `dist`) is the local every-token word-pair table used to order opt-in manual spelling candidates when the immediately preceding complete word is available. It contains only hashed adjacent token pairs and quantized counts, no sentence text, usernames, field history or model data.

- File size / SHA-256: 1,891,123 bytes / `ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39` (R2, 32-bit FNV-1a hashes over normalized `prev\toption`, 849,899 kept entries from 850,000 selected pairs; 101 dropped hash collisions).
- Pinned inputs: six Tatoeba detailed sentence exports from snapshot 26 December 2026 (`Last-Modified: Sat, 26 Dec 2026 06:36:55 GMT`). URLs, byte sizes, SHA-256 values, Last-Modified and ETag values are recorded in `docs/context-table-inputs.json`, which is byte-identical to the pinned `metadata.json` checked by `scripts/context_table.py` (2,015 bytes, SHA-256 `b35d410e4ab0c7ce2c37209191957e28e71138da8049edda6f700d35de605716`). Its original CRLF bytes are preserved via `.gitattributes` `-text` so the hash stays exact; copy it unchanged rather than re-formatting. The script also pins the same sizes and hashes and the six CC0 `*_sentences_CC0.tsv.bz2` files in `target/p20-data/context-check/`.
- Raw exports are **not** redistributed in the repository or source archive. Tatoeba updates its exports weekly, so exact pinned bytes may need to be obtained from Tatoeba's historical snapshot/archive if the public URLs have moved on.

## Reacquire pinned inputs and rebuild

From the repository/source root, create the ignored input directories and place the pinned metadata copy at the filename the generator checks:

```powershell
New-Item -ItemType Directory -Force target/p20-data/context-detail | Out-Null
Copy-Item docs/context-table-inputs.json target/p20-data/context-detail/metadata.json
```

Download the six detailed exports using the URLs in `docs/context-table-inputs.json` into `target/p20-data/context-detail/` with the listed filenames (`eng_sentences_detailed.tsv.bz2`, `rus_sentences_detailed.tsv.bz2`, `deu_sentences_detailed.tsv.bz2`, `fra_sentences_detailed.tsv.bz2`, `spa_sentences_detailed.tsv.bz2`, `ita_sentences_detailed.tsv.bz2`). The URLs follow `https://downloads.tatoeba.org/exports/per_language/<iso3>/<iso3>_sentences_detailed.tsv.bz2`; verify each file against the size and SHA-256 in the JSON. For attribution regeneration, also place the six CC0 files from `https://downloads.tatoeba.org/exports/per_language/<iso3>/<iso3>_sentences_CC0.tsv.bz2` in `target/p20-data/context-check/` (pinned sizes/hashes are in `scripts/context_table.py`).

Rebuild the table and optionally regenerate attribution:

```powershell
python scripts/context_table.py --detail-dir target/p20-data/context-detail --out extension/rerank.bin --report target/p20-data/rebuild-report.json
python scripts/context_table.py --detail-dir target/p20-data/context-detail --cc0-dir target/p20-data/context-check --out extension/rerank.bin --report target/p20-data/rebuild-report.json --attribution-dir target/p20-data/attribution
```

The script verifies every pinned input hash/size before use, writes the exact pinned table digest, refuses a mismatched result, and regenerates `ATTRIBUTION.md` and `rerank.NOTICE.txt` byte-for-byte when `--attribution-dir` is given. It writes local lineage data under the attribution output directory; public attribution contains no sentence text, sentence IDs, dates, contact details or profile links.

- The table uses 4,437,976 contributing rows from [Tatoeba](https://tatoeba.org/). Of these, 4,355,173 have contributor credit under CC BY 2.0 France and 50,354 are verified CC0. We retain the remaining 32,449 rows under the default text licence. The export supplies no username for these rows. We do not assign invented names or count those rows as CC0.
- [ATTRIBUTION.md](../ATTRIBUTION.md) lists 9,836 public usernames. All 78,972 CC0 export rows matched the detailed export by ID, language, exact text and last modification date. Only a subset contributed to the table. See the [data notice](../extension/rerank.NOTICE.txt) and [limitations](limitations.md).
- Runtime/publication binding: `scripts/build.mjs` checks the table digest before copying it to `dist`; `extension/rerank.ts` checks the packaged bytes and SHA-256 before activating the decoded table in the worker; `scripts/release.py` binds the same digest in the extension archive and includes the generator, attribution index, notice, input metadata and source table in the source archive.
- History: deterministic automatic split excludes sentence IDs whose SHA-256 of `umb-p20-f10-clean-split-v1\tlang\tid` has first-8-hex mod 4 == 0; selection keeps next tokens of length ≥4 with outgoing count ≥50, score `count² / sqrt(outgoing+1)`, top 850,000 sorted by score, count and code-point keys; counts are quantized to the fixed 16-level grid. No panels, labels, fixtures or old tables are read by the generator.
