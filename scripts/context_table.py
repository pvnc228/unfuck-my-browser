#!/usr/bin/env python3
"""Rebuild and attribute the packaged context reranking table (every-token C Maximum).

Reads only pinned Tatoeba detailed exports (and optional CC0 exports for attribution).
The table generator does not use dictionaries, panels, labels, fixtures or old tables.
No network access; inputs must already be present locally and match pinned hashes.

Example (from repository root):
  python scripts/context_table.py \
    --detail-dir target/p20-data/context-detail \
    --out extension/rerank.bin \
    --report target/p20-contextual-first-choice/implementation/rebuild-report.json
"""
from __future__ import annotations

import argparse
import bz2
import gzip
import hashlib
import json
import math
import re
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

LANGS = ["en", "ru", "de", "fr", "es", "it"]
ISO3 = {"en": "eng", "ru": "rus", "de": "deu", "fr": "fra", "es": "spa", "it": "ita"}
PINNED_DETAIL = {
    "en": {"file": "eng_sentences_detailed.tsv.bz2", "bytes": 35065217, "sha256": "5f86db739866d0b2950a3fe91bf8d1070843f5c1f9eaf8378eeb84c8877782f4"},
    "ru": {"file": "rus_sentences_detailed.tsv.bz2", "bytes": 23911649, "sha256": "cfdecc586e863919f49cbcb641e7a34a8b7943fe5403767130be37a58464deca"},
    "de": {"file": "deu_sentences_detailed.tsv.bz2", "bytes": 17826467, "sha256": "57e5e7353e4844aaf79472662fa58ac6854fa14a1d7d9f274ae54b7ecb4f5d1b"},
    "fr": {"file": "fra_sentences_detailed.tsv.bz2", "bytes": 14993108, "sha256": "7888d4195085d25702cd2a0124e614a25ea5d6f33d449fa28b3c765f27dc4fb3"},
    "es": {"file": "spa_sentences_detailed.tsv.bz2", "bytes": 9561386, "sha256": "00d60002d7885a77d2d1ff042c8188384e7e6d7b65b80c07e62e917de0804fbf"},
    "it": {"file": "ita_sentences_detailed.tsv.bz2", "bytes": 15081235, "sha256": "b0f34e2f181924a7003825336be236ecfb0607f6420f23860c1b02318c21606d"},
}
PINNED_METADATA = {"file": "metadata.json", "bytes": 2015, "sha256": "b35d410e4ab0c7ce2c37209191957e28e71138da8049edda6f700d35de605716"}
PINNED_CC0 = {
    "en": {"file": "eng_sentences_CC0.tsv.bz2", "bytes": 1288887, "sha256": "5f618742ccf2485934b2f56573d6b4f61bc7a6ccc6e87e0c12ddb6a47f554cfa"},
    "ru": {"file": "rus_sentences_CC0.tsv.bz2", "bytes": 518547, "sha256": "4ad09c5a2e111966483264a45a9f674bb04a652e887a5fc2c1dfe03ce2f22f56"},
    "de": {"file": "deu_sentences_CC0.tsv.bz2", "bytes": 1852, "sha256": "df8c16713e5715a0e1343bc1195004463e7facee08863d3cd709cbf123a74587"},
    "fr": {"file": "fra_sentences_CC0.tsv.bz2", "bytes": 312639, "sha256": "6a186386a4c6c2356a57a27946a60ea659c99758ceb52debeb84991ce0672659"},
    "es": {"file": "spa_sentences_CC0.tsv.bz2", "bytes": 2266, "sha256": "e8cecab4e084fa4d9843f66c1dab90c5747057e0bc63a758c406235297b636c7"},
    "it": {"file": "ita_sentences_CC0.tsv.bz2", "bytes": 1015, "sha256": "3c73ed486b6a8b97044ea80063365612596e6e5ea1f143362ccb0725a84eb366"},
}
SPLIT_SALT = "umb-p20-f10-clean-split-v1"
SPLIT_MOD = 4
SPLIT_RESERVED = 0
SELECTION = {"next_freq_min": 50, "next_len_min": 4, "count_power": 2, "next_freq_power": 0.5}
K = 850000
HASH_BITS = 32
REPS = [0, 1, 2, 3, 4, 5, 7, 10, 15, 22, 33, 55, 110, 300, 2000, 50000]
EDGES = [1, 2, 3, 4, 5, 7, 10, 15, 22, 33, 55, 110, 300, 2000, 50000]
EXPECTED_TABLE = {"bytes": 1891123, "sha256": "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39"}

TOKEN_RE = re.compile(r"[^\W\d_]+", re.UNICODE)
ALLOWED_RE = re.compile(
    r"^(?:[^\W\d_]|\s|[.,!?;:'\"\u00ab\u00bb\u201c\u201d\u2018\u2019\u2026\-\u2013\u2014()\u00bf\u00a1])+$",
    re.UNICODE,
)
FORBIDDEN_RE = re.compile(r"https?://|www\.|@|#|\\|<|>|\[|\]|\{|\}", re.IGNORECASE)
DOMAIN_RE = re.compile(r"[^\W\d_]\.[^\W\d_]", re.UNICODE)
CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9_.-]+$")


class InputError(RuntimeError):
    pass


def sha_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_file(path: Path, expected_bytes: int, expected_sha: str, label: str) -> dict:
    if not path.is_file():
        raise InputError(f"missing {label}: {path}")
    if path.stat().st_size != expected_bytes:
        raise InputError(f"size mismatch {label}: {path.stat().st_size} != {expected_bytes}")
    if sha_file(path) != expected_sha:
        raise InputError(f"sha256 mismatch {label}: {path}")
    return {"path": path.as_posix(), "bytes": expected_bytes, "sha256": expected_sha}


def verify_detail_inputs(detail_dir: Path) -> dict:
    meta_path = detail_dir / PINNED_METADATA["file"]
    verify_file(meta_path, PINNED_METADATA["bytes"], PINNED_METADATA["sha256"], "metadata.json")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if not isinstance(meta, dict) or set(meta) != set(LANGS):
        raise InputError("invalid metadata.json language records")
    checked = {}
    for lang in LANGS:
        exp = PINNED_DETAIL[lang]
        checked[lang] = verify_file(detail_dir / exp["file"], exp["bytes"], exp["sha256"], f"detail {lang}")
        rec = meta.get(lang, {})
        if rec.get("iso3") != ISO3[lang] or rec.get("bytes") != exp["bytes"] or rec.get("sha256") != exp["sha256"]:
            raise InputError(f"metadata record mismatch {lang}")
    return checked


def norm_tok(token: str) -> str:
    return unicodedata.normalize("NFC", token.lower())


def filter_tokens(text: str):
    t = unicodedata.normalize("NFC", text)
    if not t or len(t) > 160:
        return None
    if CONTROL_RE.search(t) or FORBIDDEN_RE.search(t) or DOMAIN_RE.search(t):
        return None
    if not ALLOWED_RE.match(t):
        return None
    tokens = TOKEN_RE.findall(t)
    if not tokens:
        return None
    return [norm_tok(token) for token in tokens]


def split_reserved(lang: str, sid: int) -> bool:
    digest = hashlib.sha256(f"{SPLIT_SALT}\t{lang}\t{sid}".encode("utf-8")).hexdigest()
    return int(digest[:8], 16) % SPLIT_MOD == SPLIT_RESERVED


def iter_detail_rows(path: Path):
    with bz2.open(path, "rt", encoding="utf-8", errors="replace", newline="") as fh:
        for line in fh:
            line = line.rstrip("\r\n")
            if not line:
                continue
            parts = line.split("\t")
            if len(parts) < 3:
                continue
            try:
                sid = int(parts[0])
            except ValueError:
                continue
            text = "\t".join(parts[2:-3]) if len(parts) > 6 else parts[2]
            username = parts[-3] if len(parts) >= 6 else ""
            yield sid, text, username, parts


def count_c_pool(detail_dir: Path) -> tuple[dict[str, int], dict[str, int], list[tuple[str, str, int]]]:
    t0 = time.time()
    outgoing: dict[str, int] = defaultdict(int)
    tokens_by_lang: dict[str, list[str]] = {lang: [] for lang in LANGS}
    detail_stats = {}
    for lang in LANGS:
        path = detail_dir / PINNED_DETAIL[lang]["file"]
        lines = used = reserved = filtered = 0
        out_lang: Counter[str] = Counter()
        with bz2.open(path, "rt", encoding="utf-8", errors="replace", newline="") as fh:
            for line in fh:
                lines += 1
                line = line.rstrip("\r\n")
                if not line:
                    continue
                parts = line.split("\t")
                if len(parts) < 3:
                    continue
                try:
                    sid = int(parts[0])
                except ValueError:
                    continue
                if split_reserved(lang, sid):
                    reserved += 1
                    continue
                text = "\t".join(parts[2:-3]) if len(parts) > 6 else parts[2]
                tokens = filter_tokens(text)
                if tokens is None:
                    filtered += 1
                    continue
                used += 1
                tokens_by_lang[lang].append("\t".join(tokens))
                for i in range(len(tokens) - 1):
                    out_lang[tokens[i]] += 1
        for token, count in out_lang.items():
            outgoing[token] += count
        detail_stats[lang] = {"lines_scanned": lines, "reserved_split_excluded": reserved, "sentences_skipped_filter": filtered, "sentences_used": used}
        print(f"stage1 {lang}: used={used} reserved={reserved} filtered={filtered} seconds={time.time()-t0:.1f}", flush=True)
    eligible_c = {tok for tok, d in outgoing.items() if d >= SELECTION["next_freq_min"] and len(tok) >= SELECTION["next_len_min"]}
    pair_counts: dict[tuple[str, str], int] = defaultdict(int)
    for lang in LANGS:
        for joined in tokens_by_lang[lang]:
            tokens = joined.split("\t")
            for i in range(len(tokens) - 1):
                nxt = tokens[i + 1]
                if nxt in eligible_c:
                    pair_counts[(tokens[i], nxt)] += 1
        print(f"stage2 {lang}: pairs_so_far={len(pair_counts)} seconds={time.time()-t0:.1f}", flush=True)
    pairs = [(prev, nxt, c, outgoing[nxt]) for (prev, nxt), c in pair_counts.items()]
    return detail_stats, outgoing, pairs


def utf16_key(text: str) -> bytes:
    return text.encode("utf-16-le", "surrogatepass")


def fnv1a_utf16(text: str) -> int:
    data = text.encode("utf-16-le", "surrogatepass")
    h = 2166136261
    for i in range(0, len(data), 2):
        unit = data[i] | (data[i + 1] << 8)
        h ^= unit
        h = (h * 16777619) & 0xffffffff
    return h


def cat_of(count: int) -> int:
    for i in range(len(EDGES) - 1, -1, -1):
        if count >= EDGES[i]:
            return i + 1
    return 0


def encoded_length(hashes: list[int], k: int) -> int:
    bits = 0
    prev = -1
    for h in hashes:
        d = h - prev - 1
        bits += d // (1 << k) + 1 + k
        prev = h
    return bits


def choose_k(hashes: list[int], min_k: int = 2, max_k: int = 28) -> tuple[int, int]:
    best_k, best_bits = min_k, None
    for k in range(min_k, max_k + 1):
        bits = encoded_length(hashes, k)
        if best_bits is None or bits < best_bits:
            best_k, best_bits = k, bits
    return best_k, best_bits


def rank_and_encode(pairs: list[tuple[str, str, int, int]]):
    ranked = []
    for prev, nxt, count, denom in pairs:
        score = math.pow(count, SELECTION["count_power"]) / math.sqrt(denom + 1)
        ranked.append((prev, nxt, count, denom, score))
    ranked.sort(key=lambda row: (-row[4], -row[2], utf16_key(row[0]), utf16_key(row[1])))
    selected = ranked[:K]
    seen = set()
    kept = []
    dropped = 0
    for prev, nxt, count, denom, score in selected:
        h = fnv1a_utf16(prev + "\t" + nxt)
        if h in seen:
            dropped += 1
            continue
        seen.add(h)
        kept.append((h, count, prev, nxt))
    kept.sort(key=lambda row: row[0])
    hashes = [row[0] for row in kept]
    n = len(kept)
    header = 9
    k, bits = choose_k(hashes)
    hash_bytes = (bits + 7) // 8
    count_bytes = (n + 1) // 2
    buf = bytearray(header + hash_bytes + count_bytes)
    buf[0:2] = b"R2"
    buf[2] = k
    buf[3] = HASH_BITS
    buf[4:8] = n.to_bytes(4, "little")
    buf[8] = 4
    bit_pos = 0

    def write_bit(bit: int):
        nonlocal bit_pos
        byte_index = header + (bit_pos >> 3)
        if bit:
            buf[byte_index] |= 1 << (7 - (bit_pos & 7))
        bit_pos += 1

    prev_hash = -1
    for h in hashes:
        d = h - prev_hash - 1
        q = d // (1 << k)
        r = d - q * (1 << k)
        for _ in range(q):
            write_bit(1)
        write_bit(0)
        for i in range(k - 1, -1, -1):
            write_bit((r >> i) & 1)
        prev_hash = h
    if bit_pos > hash_bytes * 8:
        raise InputError("bit overflow during table encoding")
    count_start = header + hash_bytes
    for i, (_, count, _, _) in enumerate(kept):
        cat = cat_of(count)
        if not 1 <= cat <= 15:
            raise InputError(f"count category out of range: {count}")
        if i % 2 == 0:
            buf[count_start + (i // 2)] = cat << 4
        else:
            buf[count_start + (i // 2)] |= cat
    report = {
        "format": "R2",
        "K": K,
        "hash_bits": HASH_BITS,
        "selection": SELECTION,
        "scoring": {"margin": 4, "p0": 0.005, "formula": "log((quantized_count+0.005)/0.005)"},
        "entries_selected": len(selected),
        "entries_kept": n,
        "dropped_hash_collisions": dropped,
        "bytes": len(buf),
        "sha256": hashlib.sha256(buf).hexdigest(),
        "rice_k": k,
        "hash_bytes": hash_bytes,
        "count_bytes": count_bytes,
    }
    return bytes(buf), report, selected, kept


def load_cc0(cc0_dir: Path) -> tuple[dict[str, dict[int, tuple[str, str, str]]], dict[str, dict]]:
    cc0: dict[str, dict[int, tuple[str, str, str]]] = {lang: {} for lang in LANGS}
    stats = {}
    for lang in LANGS:
        exp = PINNED_CC0[lang]
        path = cc0_dir / exp["file"]
        verify_file(path, exp["bytes"], exp["sha256"], f"CC0 {lang}")
        n = 0
        with bz2.open(path, "rt", encoding="utf-8", errors="replace", newline="") as fh:
            for line in fh:
                line = line.rstrip("\r\n")
                if not line:
                    continue
                n += 1
                parts = line.split("\t")
                if len(parts) != 4:
                    raise InputError(f"malformed CC0 row {lang}: columns={len(parts)}")
                cc0[lang][int(parts[0])] = (parts[1], parts[2], parts[3])
        stats[lang] = {"lines": n, "seen_in_detailed": 0, "matched_id_lang_text_date": 0, "mismatch_lang": 0, "mismatch_text": 0, "mismatch_date": 0}
    return cc0, stats


def generate_attribution(detail_dir: Path, cc0_dir: Path, eligible_c: set[str], selected, kept, out_dir: Path, table_bytes: bytes) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    selected_mask: dict[str, int] = {}
    selected_next: set[str] = set()
    for prev, nxt, count, denom, score in selected:
        selected_mask[prev + "\t" + nxt] = 1
        selected_next.add(nxt)
    cc0, cc0_stats = load_cc0(cc0_dir)
    direct_records = 0
    denom_records = 0
    df_records = 0
    cons_records = 0
    cons_cat: Counter = Counter()
    direct_cat: Counter = Counter()
    denom_cat: Counter = Counter()
    df_cat: Counter = Counter()
    direct_names: set[str] = set()
    denom_names: set[str] = set()
    df_names: set[str] = set()
    cons_names: set[str] = set()
    export_stats = {lang: {"lines": 0, "missing_username": 0, "blank_username": 0, "literal_backslash_N": 0, "short_rows": 0, "distinct_usernames": 0, "lines_used": 0, "reserved_split": 0, "filtered": 0} for lang in LANGS}
    username_by_lang: dict[str, set[str]] = {lang: set() for lang in LANGS}
    global_usernames: set[str] = set()
    seen_cc0: dict[str, set[int]] = {lang: set() for lang in LANGS}
    unverified_examples = []
    local = out_dir / "local"
    local.mkdir(parents=True, exist_ok=True)
    lineage_path = local / "lineage_records.tsv.gz"
    lineage_sha = hashlib.sha256()
    lineage_lines = 0
    lineage_bytes_count = 0
    with lineage_path.open("wb") as raw_out:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw_out, mtime=0, compresslevel=6) as gz:
            for lang in LANGS:
                path = detail_dir / PINNED_DETAIL[lang]["file"]
                lang_cc0 = cc0[lang]
                st = export_stats[lang]
                with bz2.open(path, "rt", encoding="utf-8", errors="replace", newline="") as fh:
                    for line in fh:
                        st["lines"] += 1
                        line = line.rstrip("\r\n")
                        if not line:
                            continue
                        parts = line.split("\t")
                        if len(parts) < 3:
                            continue
                        if len(parts) < 6:
                            st["short_rows"] += 1
                        try:
                            sid = int(parts[0])
                        except ValueError:
                            continue
                        username = parts[-3] if len(parts) >= 6 else ""
                        if username == "":
                            st["blank_username"] += 1
                            st["missing_username"] += 1
                        elif username == "\\N":
                            st["literal_backslash_N"] += 1
                            st["missing_username"] += 1
                        elif not username.strip():
                            st["missing_username"] += 1
                        else:
                            username_by_lang[lang].add(username)
                            global_usernames.add(username)
                        text = "\t".join(parts[2:-3]) if len(parts) > 6 else parts[2]
                        cc0_match = False
                        if sid in lang_cc0:
                            cs = cc0_stats[lang]
                            cs["seen_in_detailed"] += 1
                            seen_cc0[lang].add(sid)
                            c_lang, c_text, c_date = lang_cc0[sid]
                            if c_lang != ISO3[lang]:
                                cs["mismatch_lang"] += 1
                            if c_text != text:
                                cs["mismatch_text"] += 1
                            if len(parts) >= 6 and c_date == parts[-1]:
                                pass
                            else:
                                cs["mismatch_date"] += 1
                            if c_lang == ISO3[lang] and c_text == text and len(parts) >= 6 and c_date == parts[-1]:
                                cs["matched_id_lang_text_date"] += 1
                                cc0_match = True
                        if split_reserved(lang, sid):
                            st["reserved_split"] += 1
                            continue
                        tokens = filter_tokens(text)
                        if tokens is None:
                            st["filtered"] += 1
                            continue
                        st["lines_used"] += 1
                        n = len(tokens)
                        has_pair = any(tokens[i + 1] in eligible_c for i in range(n - 1))
                        has_denom = any(tokens[i] in eligible_c for i in range(n - 1))
                        if not (has_pair or has_denom):
                            continue
                        direct = False
                        for i in range(n - 1):
                            if (tokens[i] + "\t" + tokens[i + 1]) in selected_mask:
                                direct = True
                                break
                        denominator = any(tokens[i] in selected_next for i in range(n - 1))
                        short = len(parts) < 6
                        if sid in lang_cc0 and not cc0_match:
                            cat = "unverified_license"
                            if len(unverified_examples) < 20:
                                unverified_examples.append({"lang": lang, "sentence_id": sid, "reason": "cc0_mismatch"})
                        elif short:
                            cat = "unverified_license"
                            if len(unverified_examples) < 20:
                                unverified_examples.append({"lang": lang, "sentence_id": sid, "reason": "short_row"})
                        elif sid in lang_cc0:
                            cat = "cc0_verified"
                        elif not username or username == "\\N" or not username.strip():
                            cat = "missing_author"
                        else:
                            cat = "cc_by_credited"
                        cons_records += 1
                        cons_cat[cat] += 1
                        credited = cat == "cc_by_credited"
                        if credited:
                            cons_names.add(username)
                        if direct:
                            direct_records += 1
                            direct_cat[cat] += 1
                            if credited:
                                direct_names.add(username)
                        if denominator:
                            denom_records += 1
                            denom_cat[cat] += 1
                            if credited:
                                denom_names.add(username)
                        if direct or denominator:
                            df_records += 1
                            df_cat[cat] += 1
                            if credited:
                                df_names.add(username)
                        rec_name = username if credited else ""
                        payload = f"{lang}\t{sid}\t{cat}\t{int(direct)}\t{int(denominator)}\t{rec_name}\n".encode("utf-8")
                        lineage_sha.update(payload)
                        lineage_bytes_count += len(payload)
                        lineage_lines += 1
                        gz.write(payload)
    for lang in LANGS:
        export_stats[lang]["distinct_usernames"] = len(username_by_lang[lang])
        missing = set(cc0[lang]) - seen_cc0[lang]
        cc0_stats[lang]["missing_in_detailed"] = len(missing)
        if cc0_stats[lang]["matched_id_lang_text_date"] != cc0_stats[lang]["lines"] or missing or cc0_stats[lang]["mismatch_lang"] or cc0_stats[lang]["mismatch_text"] or cc0_stats[lang]["mismatch_date"]:
            raise InputError(f"CC0 verification failed {lang}: {cc0_stats[lang]}")
    for name in cons_names:
        if not SAFE_NAME_RE.fullmatch(name):
            raise InputError(f"unsafe public username characters: {name!r}")
    lineage_file_sha = sha_file(lineage_path)
    total_lines = sum(export_stats[lang]["lines"] for lang in LANGS)
    total_missing = sum(export_stats[lang]["missing_username"] for lang in LANGS)
    verified_cc0 = sum(cc0_stats[lang]["matched_id_lang_text_date"] for lang in LANGS)
    total_cc0_rows = sum(cc0_stats[lang]["lines"] for lang in LANGS)
    summary = {
        "schema": "umb-p20-contextual-first-choice-attribution-v1",
        "snapshot": "tatoeba-20261226",
        "export": {
            "total_rows": total_lines,
            "missing_username_rows": total_missing,
            "missing_username_percent": round(100.0 * total_missing / total_lines, 4),
            "distinct_usernames_global": len(global_usernames),
            "per_language": export_stats,
            "cc0_exports": cc0_stats,
        },
        "scopes": {
            "direct_pairs": {"records": direct_records, "categories": dict(sorted(direct_cat.items())), "unique_credited_names": len(direct_names)},
            "denominator": {"records": denom_records, "categories": dict(sorted(denom_cat.items())), "unique_credited_names": len(denom_names)},
            "direct_or_denominator": {"records": df_records, "categories": dict(sorted(df_cat.items())), "unique_credited_names": len(df_names)},
            "conservative_pool": {"records": cons_records, "categories": dict(sorted(cons_cat.items())), "unique_credited_names": len(cons_names)},
        },
        "cc0_match": {"matched": verified_cc0, "rows": total_cc0_rows, "all_matched": verified_cc0 == total_cc0_rows},
        "unverified_rows": cons_cat.get("unverified_license", 0),
        "unverified_examples": unverified_examples,
        "local_lineage": {"path": "local/lineage_records.tsv.gz", "sha256": lineage_file_sha, "lines": lineage_lines, "uncompressed_bytes": lineage_bytes_count, "uncompressed_sha256": lineage_sha.hexdigest()},
        "table": {"bytes": len(table_bytes), "sha256": hashlib.sha256(table_bytes).hexdigest()},
    }
    (out_dir / "attribution_counts.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    committed_names = sorted(cons_names, key=lambda s: (s.casefold(), s))
    def role(name: str) -> str:
        if name in direct_names:
            return "Direct pair"
        if name in denom_names:
            return "Denominator"
        return "Conservative pool"
    attr = [
        "# Tatoeba contributor attribution for the UMB context reranking table",
        "",
        "English attribution list for the packaged context reranking table rerank.bin (every-token C Maximum), generated 29 December 2026 from the pinned Tatoeba snapshot of 26 December 2026. This list contains only credited public Tatoeba usernames supplied in the Tatoeba detailed exports; it contains no sentence text, sentence IDs, user dates, contact details or profile links.",
        "",
        "Source and licences: Tatoeba (https://tatoeba.org/en/downloads ; https://tatoeba.org/en/terms_of_use), Creative Commons Attribution 2.0 France (https://creativecommons.org/licenses/by/2.0/fr/) with a separate CC0 1.0 subset (https://creativecommons.org/publicdomain/zero/1.0/).",
        "",
        f"This index uses conservative pool coverage: all {len(committed_names)} listed names are supplied usernames from contributing CC-BY rows; the role column distinguishes direct selected-pair support, denominator support and conservative-pool coverage. Missing-author contributing rows are retained and disclosed, never relabelled as CC0, and no names are invented. CC0 rows were verified against the separate CC0 exports by sentence ID, language, exact text and per-sentence last-modified version ({verified_cc0} of {total_cc0_rows} matched). See rerank.NOTICE.txt and repository NOTICE.txt for scope and limitations. Attribution information only, not legal advice or a legal guarantee.",
        "",
        "| Contributor (public Tatoeba username) | Role for this table |",
        "|---|---|",
    ]
    for name in committed_names:
        attr.append(f"| `{name}` | {role(name)} |")
    attr += ["", f"Total credited public usernames: {len(committed_names)}.", ""]
    (out_dir / "ATTRIBUTION.md").write_text("\n".join(attr), encoding="utf-8", newline="\n")

    c = cons_cat
    notice = [
        "UMB context reranking table — data and licence notice",
        "",
        f"This file accompanies the bundled local context reranking table rerank.bin ({len(table_bytes)} bytes, SHA-256 {hashlib.sha256(table_bytes).hexdigest()}).",
        "",
        "Source: Tatoeba sentence exports, snapshot 26 December 2026: https://tatoeba.org/en/downloads ; terms: https://tatoeba.org/en/terms_of_use .",
        "Licences: Creative Commons Attribution 2.0 France (CC BY 2.0 FR), https://creativecommons.org/licenses/by/2.0/fr/ , with a CC0 1.0 subset, https://creativecommons.org/publicdomain/zero/1.0/ .",
        "Code licence: UMB project code, including the context table generator, is GPL-3.0-or-later; data notices and Tatoeba data licences are separate. Dictionary inputs: none were used for token gating or count construction in this every-token table; runtime dictionary packages retain their own separate licences and notices.",
        "",
        "Changes: UMB filtered and normalized Tatoeba sentence text, tokenized Unicode letter runs, counted adjacent word tokens, selected word pairs with count/outgoing-frequency scoring, computed pair hashes and quantized counts into the binary table. A deterministic 25% sentence-ID-hash split was reserved and excluded; no research panels, evaluation labels, fixtures, old counts or old tables were used. The binary contains no sentence text or usernames.",
        "",
        f"Attribution: conservative pool contributes {cons_records} rows: {c.get('cc_by_credited', 0)} credited CC-BY rows, {c.get('cc0_verified', 0)} verified CC0 rows, {c.get('missing_author', 0)} missing-author rows (retained and disclosed; no username supplied; not relabelled CC0), and {c.get('unverified_license', 0)} unverified rows. Credited public Tatoeba usernames: {len(committed_names)}. Direct pair rows: {direct_records}; denominator rows: {denom_records}; direct or denominator rows: {df_records}.",
        "Contributor index: ATTRIBUTION.md in this distribution/repository. The Tatoeba Username field is the public owner label at snapshot time, not proof of legal identity or ownership. Seek legal review before redistribution if relying on collective attribution. Attribution information only, not legal advice or a legal guarantee.",
        "",
    ]
    (out_dir / "rerank.NOTICE.txt").write_text("\n".join(notice), encoding="utf-8", newline="\n")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--detail-dir", type=Path, default=Path("target/p20-data/context-detail"))
    parser.add_argument("--cc0-dir", type=Path, default=Path("target/p20-data/context-check"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--attribution-dir", type=Path)
    args = parser.parse_args()
    t0 = time.time()
    try:
        detail = verify_detail_inputs(args.detail_dir)
        detail_stats, outgoing, pairs = count_c_pool(args.detail_dir)
    except InputError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    table_bytes, report, selected, kept = rank_and_encode(pairs)
    report.update({
        "schema": "umb-p20-contextual-first-choice-table-rebuild-v1",
        "generator": "scripts/context_table.py",
        "inputs": detail,
        "detail_stats": detail_stats,
        "pool_size": len(pairs),
        "expected": EXPECTED_TABLE,
        "matches_pinned": len(table_bytes) == EXPECTED_TABLE["bytes"] and hashlib.sha256(table_bytes).hexdigest() == EXPECTED_TABLE["sha256"],
        "seconds": round(time.time() - t0, 3),
    })
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(table_bytes)
    print(json.dumps(report, indent=2, sort_keys=True), flush=True)
    if not report["matches_pinned"]:
        print("ERROR: rebuilt table digest does not match pinned table", file=sys.stderr)
        return 1
    if args.attribution_dir:
        eligible_c = {tok for tok, d in outgoing.items() if d >= SELECTION["next_freq_min"] and len(tok) >= SELECTION["next_len_min"]}
        summary = generate_attribution(args.detail_dir, args.cc0_dir, eligible_c, selected, kept, args.attribution_dir, table_bytes)
        print(json.dumps({"attribution": summary["scopes"], "cc0_match": summary["cc0_match"], "seconds": round(time.time() - t0, 3)}, indent=2, sort_keys=True), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
