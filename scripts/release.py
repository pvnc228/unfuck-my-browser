"""Build the three local Windows release archives from a clean source tree."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def files(root):
    return {p.relative_to(root).as_posix(): p for p in root.rglob("*") if p.is_file()}


def archive(name, entries):
    path = output / f"umb-{version}-{name}.zip"
    with ZipFile(path, "x") as z:
        for key, file in sorted(entries.items()):
            z.writestr(ZipInfo(key), file.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as z:
        if z.testzip() or set(z.namelist()) != entries.keys():
            raise ValueError(path)
    return f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"


os.chdir(Path(__file__).resolve().parents[1])
RERANK_BYTES = 1891123
RERANK_SHA256 = "ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39"
version = json.loads(Path("extension/manifest.json").read_text())["version"]
output = Path("target/release-assets") / version
output.mkdir(parents=True, exist_ok=False)
os.environ["CARGO_TARGET_DIR"] = str(Path("target").resolve())
cargo_home = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo")).resolve()
os.environ["CARGO_ENCODED_RUSTFLAGS"] = "\x1f".join([
    f"--remap-path-prefix={Path.cwd()}=/umb", f"--remap-path-prefix={cargo_home}=/cargo",
])
subprocess.run(["npm.cmd", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], check=True)
subprocess.run(["npm.cmd", "run", "build"], check=True)
subprocess.run(["cargo", "rustc", "--release", "--locked", "-p", "umb-native",
                "--", "-C", "link-arg=/Brepro"], check=True)
for binary in ("dist/generated/umb_wasm_bg.wasm", "target/release/umb-native.exe"):
    data = Path(binary).read_bytes().lower()
    for path in (Path.home(), Path.cwd(), cargo_home):
        for prefix in (str(path), path.as_posix()):
            if prefix.lower().encode() in data or prefix.lower().encode("utf-16le") in data:
                raise ValueError(f"Local build path in {binary}")
metadata = json.loads(subprocess.check_output(["cargo", "metadata", "--locked", "--format-version", "1"]))
common = {name: Path(name) for name in ("LICENSE", "NOTICE.txt", "docs/install.md", "docs/privacy.md")}
source = dict(common)
for name in ("crates/umb-core/common.txt", "Cargo.toml", "Cargo.lock", "package.json", "package-lock.json", "tsconfig.json",
             "scripts/native.ps1", "scripts/build.mjs", "scripts/release.py", "scripts/artwork.py", "scripts/context_table.py",
             "extension/guard.js", "extension/manifest.json", "extension/ui.css", "extension/icon.png",
             "extension/rerank.bin", "extension/rerank.NOTICE.txt", "ATTRIBUTION.md", "docs/context-table.md"):
    source[name] = Path(name)
for pattern in ("docs/design/*.png", "crates/*/Cargo.toml", "crates/*/src/*.rs", "extension/*.ts", "extension/*.html", "tests/*.py", "tests/*.mjs", "tests/fixtures/typing/*", "tests/fixtures/typing-context/*", "tests/fixtures/typing-fresh/*",
             "tests/fixtures/typing-context-real/*"):
    for path in Path().glob(pattern):
        source[path.as_posix()] = path

vendor = Path("target/vendor")
subprocess.run(["cargo", "vendor", "--locked", "--offline", "--versioned-dirs", vendor],
               check=True, stdout=subprocess.DEVNULL)
for package in metadata["packages"]:
    if package["source"] is None:
        continue
    label = package["name"] + "-" + package["version"]
    crate = files(vendor / label)
    notices = {key: p for key, p in crate.items() if key.lower().startswith(("license", "copying", "notice"))}
    if not notices:
        raise ValueError(f"Review notices for {label}")
    common.update({f"notices/{label}/{k}": p for k, p in notices.items()})
    source.update({f"vendor/{label}/{k}": p for k, p in crate.items()})

extension = files(Path("dist"))
if len(extension["rerank.bin"].read_bytes()) != RERANK_BYTES or hashlib.sha256(extension["rerank.bin"].read_bytes()).hexdigest() != RERANK_SHA256:
    raise ValueError("rerank.bin provenance binding")
if "rerank.NOTICE.txt" not in extension:
    raise ValueError("rerank.NOTICE.txt")
for name in ("ATTRIBUTION.md", "extension/rerank.bin", "extension/rerank.NOTICE.txt", "scripts/context_table.py", "docs/context-table.md"):
    if not source[name].is_file():
        raise ValueError(f"source notice/generator {name}")
for lang in ("en", "ru", "de", "es", "it", "fr"):
    for suffix in ("aff", "dic", "license"):
        key = f"{lang}.{suffix}"
        original = Path("node_modules", f"dictionary-{lang}", "license" if suffix == "license" else "index." + suffix)
        if original.read_bytes() != extension[key].read_bytes():
            raise ValueError(key)
        source[f"dictionaries/{key}"] = original

native = {name: Path(name) for name in ("scripts/native.ps1", "target/release/umb-native.exe")}
attribution = {"ATTRIBUTION.md": Path("ATTRIBUTION.md")}
checks = (archive("extension", extension | common | attribution) +
          archive("windows-x64", native | common) + archive("source", source))
(output / "SHA256SUMS.txt").write_text(checks, encoding="ascii", newline="\n")
print(checks)
