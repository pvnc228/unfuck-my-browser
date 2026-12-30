#!/usr/bin/env python3
"""Check relative Markdown links inside the three built release ZIPs."""
from __future__ import annotations

import argparse
import json
import posixpath
import re
import tempfile
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZIP_DEFLATED, ZipFile

ARCHIVES = ("extension", "windows-x64", "source")
LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)\n]+)\)")
FENCE_RE = re.compile(r"(?ms)^\s*```.*?^\s*```")
CODE_RE = re.compile(r"`[^`\n]*`")
SCHEME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:|^//")
INTERNAL_RE = re.compile(
    r"\bP2[4-8]\b|\bnot\s+(?:yet\s+)?published\b|\bunpublished\b|\blocal candidate\b|\bDo not publish\b|\bRelease status\b",
    re.I,
)


def documentation(names: set[str]) -> list[str]:
    return sorted(
        name for name in names
        if name == "README.md" or (name.startswith("docs/") and name.endswith(".md"))
    )


def slug(heading: str) -> str:
    text = re.sub(r"[^\w\s-]", "", heading.strip().lower(), flags=re.UNICODE)
    return re.sub(r"\s+", "-", text)


def anchors(text: str) -> set[str]:
    return {slug(m.group(1)) for m in re.finditer(r"^#{1,6}\s+(.+?)\s*$", text, re.M)}


def check_archive(path: Path) -> tuple[int, int, list[str]]:
    errors: list[str] = []
    docs_checked = 0
    links_checked = 0
    with ZipFile(path) as z:
        bad = z.testzip()
        if bad:
            return 0, 0, [f"{path.name}: corrupted entry {bad}"]
        names = set(z.namelist())
        docs = documentation(names)
        for doc in docs:
            docs_checked += 1
            text = z.read(doc).decode("utf-8")
            for number, line in enumerate(text.splitlines(), 1):
                marker = INTERNAL_RE.search(line)
                if marker:
                    errors.append(f"{path.name}: {doc}:{number} (internal status wording: {marker.group(0)})")
            cleaned = FENCE_RE.sub(lambda m: "\n" * m.group(0).count("\n"), text)
            cleaned = CODE_RE.sub(lambda m: " " * len(m.group(0)), cleaned)
            for match in LINK_RE.finditer(cleaned):
                raw = match.group(1).strip()
                if raw.startswith("<") and raw.endswith(">"):
                    raw = raw[1:-1].strip()
                if not raw or SCHEME_RE.match(raw):
                    continue
                links_checked += 1
                target, _, anchor = raw.partition("#")
                target = unquote(target.strip())
                line = cleaned[:match.start()].count("\n") + 1
                if not target:
                    resolved = doc
                    target_text = text
                else:
                    resolved = posixpath.normpath(posixpath.join(posixpath.dirname(doc), target))
                    if resolved.startswith("../") or resolved == ".." or resolved.startswith("/"):
                        errors.append(f"{path.name}: {doc}:{line} -> {raw} (escapes archive root)")
                        continue
                    if resolved not in names:
                        errors.append(f"{path.name}: {doc}:{line} -> {raw} (missing {resolved})")
                        continue
                    target_text = z.read(resolved).decode("utf-8") if resolved.endswith(".md") else ""
                if anchor and resolved.endswith(".md") and anchor not in anchors(target_text):
                    errors.append(f"{path.name}: {doc}:{line} -> {raw} (missing anchor #{anchor} in {resolved})")
    return docs_checked, links_checked, errors


def check_assets(assets: Path, version: str) -> list[str]:
    errors: list[str] = []
    for kind in ARCHIVES:
        path = assets / f"umb-{version}-{kind}.zip"
        if not path.is_file():
            errors.append(f"missing archive {path}")
            continue
        docs, links, found = check_archive(path)
        if found:
            errors.extend(found)
        else:
            print(f"OK {path.name}: docs={docs} relative_links={links}")
    return errors


def self_test() -> int:
    assert INTERNAL_RE.search("P28 cleanup")
    assert not INTERNAL_RE.search("p95 timing and target/p20-data/")
    with tempfile.TemporaryDirectory(prefix="umb-archive-docs-") as tmp:
        path = Path(tmp) / "umb-1.0.0-extension.zip"
        with ZipFile(path, "w", ZIP_DEFLATED) as z:
            z.writestr("README.md", "[Docs](docs/install.md)\n")
            z.writestr("docs/install.md", "# Install\nSee [release notes](release.md).\n[Self](install.md#install)\n")
        _, _, broken = check_archive(path)
        assert any("missing docs/release.md" in item for item in broken), broken
        with ZipFile(path, "w", ZIP_DEFLATED) as z:
            z.writestr("README.md", "[Docs](docs/install.md)\n")
            z.writestr("docs/install.md", "# Install\nSee [release notes](release.md).\n[Self](install.md#install)\n")
            z.writestr("docs/release.md", "# Release notes\nBack to [install](install.md).\n")
        _, _, fixed = check_archive(path)
        assert not fixed, fixed
    print("OK archive docs checker self-test (detects missing link and accepts fixed archive)")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--assets", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    root = args.root.resolve()
    version = json.loads((root / "extension/manifest.json").read_text(encoding="utf-8"))["version"]
    assets = args.assets.resolve() if args.assets else root / "target/release-assets" / version
    errors = check_assets(assets, version)
    if errors:
        for error in errors:
            print(error)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
