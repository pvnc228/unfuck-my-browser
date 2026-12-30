# Install, update and remove UMB

UMB is an unsigned Chrome extension for Windows x64. Local features work without an account, model, project server or additional application. Packages are distributed through GitHub Releases only; Chrome Web Store distribution is deferred. The 1.0.0 package set consists of `umb-1.0.0-extension.zip`, `umb-1.0.0-windows-x64.zip`, `umb-1.0.0-source.zip` and `SHA256SUMS.txt`. Compare every downloaded archive and `SHA256SUMS.txt` before extracting:

```powershell
Get-FileHash -Algorithm SHA256 .\umb-1.0.0-extension.zip
Get-Content .\SHA256SUMS.txt
```

A checksum detects changes only if you trust the list you compare it with. Use a separate Chrome profile for evaluation and keep an encrypted backup before replacing files.

## Extension

1. Download the extension archive for the version you are installing (for 1.0.0, `umb-1.0.0-extension.zip`) and extract it into a permanent, empty local directory.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and choose the directory containing `manifest.json`.
3. Review the [privacy notice](privacy.md) before enabling it. Pin UMB and open its options.
4. Use **Quick start** to try the offline demo (`Hello` → `Hello world`, or `ghbdtn` with English layout → `привет`). Idle discard and duplicate warnings start enabled with a 30-minute idle delay. AI is off by default.

Changing the extraction directory, loading a second copy, or switching between unpacked and Chrome Web Store installations can change the extension ID and its storage. Remove UMB via `chrome://extensions` only after saving required data; see [backup and recovery](backup.md) and [update and remove](#update-and-remove).

For sessions and personal words, set up the vault first. Choose a master password of at least 12 characters or the optional Windows storage below, save the recovery key separately and check **Key saved**. A recovery key alone cannot recreate deleted records. Settings JSON export is separate and excludes vault data. Before updating, lock the vault while Settings is still in the foreground. Chrome can retain earlier copies of site lists and writing rules across restarts. See the [privacy notice](privacy.md) and [limitations guide](limitations.md).

## Optional Windows storage

Extract the matching Windows archive separately (`umb-1.0.0-windows-x64.zip` for 1.0.0) and keep its directory layout. Choose an absolute destination on a local fixed drive. In PowerShell 7 from the extracted folder, use the actual 32-letter extension ID shown on `chrome://extensions` for this profile:

```powershell
$id = Read-Host 'Chrome extension ID'
$dir = Join-Path $env:LOCALAPPDATA 'UMB\Native'
pwsh -NoProfile -File .\scripts\native.ps1 -ExtensionId $id -Directory $dir
```

Then select **Windows · UMB Native required** in UMB and grant Native Messaging when prompted. The current Windows user protects vault key material with DPAPI. One Chrome host registration serves one extension ID per Windows user. The host does not need your tabs or drafts. The installer requires PowerShell 7; Windows PowerShell 5.1 is not supported. We verified installation, reinstallation, Chrome communication with DPAPI and removal with a temporary host registration. The test profile already had Native Messaging permission.

To update the companion for a new release, close Chrome and repeat the command from the newly extracted host package with the same extension ID and `$dir`. To remove it, first export an encrypted vault backup, retain the recovery key and close Chrome. In the same PowerShell 7 shell, run:

```powershell
pwsh -NoProfile -File .\scripts\native.ps1 -ExtensionId $id -Directory $dir -Uninstall
```

Then delete the extracted host package. Do not delete the companion before exporting a backup if you still need the Windows-protected vault.

## Update and remove

Test updates in a separate profile and keep backups first.

Before updating:

- Unlock the vault and click **Download encrypted backup** with a separate backup password of at least 12 characters. Keep that password and the recovery key separately from the backup file.
- Optionally export settings JSON under **Transfer settings**. It contains preferences only and is readable plaintext; it is not a vault backup.
- Close open UMB screens and options. Note the extension ID and extraction folder.

Updating the extension:

1. Replace the files in the **same extraction folder** with the files from the new release. Do not load a second folder.
2. Open `chrome://extensions`, click **Reload** for UMB and refresh affected pages.
3. Check that the extension ID is unchanged, unlock the vault and verify your dictionary and sessions. Temporary tab exceptions are cleared by reload/restart.
4. For the optional Windows companion, repeat the host install command from the new archive with the same ID and directory, then restart Chrome.

Review [limitations](limitations.md) and the [release notes](release.md) before updating. Older model settings containing hostnames outside the strict DNS-style exact-host grammar (for example underscores or hyphen-edge labels) are not auto-migrated and must be corrected before saving model settings or exporting/importing packs.

To remove UMB, export any required backups first, then remove the extension via `chrome://extensions`, uninstall the optional host separately with the command above and delete any exported backups or plaintext settings/rules files you no longer want. Removal clears the extension's local storage but cannot recall data already sent to a model provider.

## Build from source

Use a fresh, short local path on Windows x64 with MSVC Build Tools and the Windows SDK. The tested toolchain is Rust 1.97.1 (`x86_64-pc-windows-msvc`), Node 24.19.0, npm 11.17.0, Python 3.13.3 and PowerShell 7. From the extracted source archive (`umb-1.0.0-source.zip`) or a clean LF checkout, run with network access:

```powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked --root .tools
npm.cmd ci
npm.cmd run build
npm.cmd test
python scripts/release.py
```

Ordinary build and tests do not require release packaging: `npm.cmd run build` writes `dist`, and `npm.cmd test` runs Rust and Node tests plus a deterministic `dist` byte-size assertion (`tests/dist-size.test.mjs` sharing the budget constant with `tests/spelling.mjs`) and the synthetic archive documentation-link self-test (`scripts/check_archive_docs.py`), without requiring or checking release ZIPs. `node tests/spelling.mjs dist` remains the latency/memory benchmark and should not be used as a timing gate in ordinary unit tests.

`python scripts/release.py` runs `npm ci`, builds `dist` and the native executable, writes three archives plus `SHA256SUMS.txt` under `target/release-assets/<version>` (for 1.0.0, `target/release-assets/1.0.0`), and validates relative documentation links in all three freshly built archives with `scripts/check_archive_docs.py` before completing; a missing archive or broken link stops packaging with an error. It uses the version from `extension/manifest.json`. Use a fresh directory per build. `UMB_BINDGEN` can point to an existing absolute `wasm-bindgen.exe` of the same version. The source archive includes `.gitattributes` (LF rules for shipped text inputs), build scripts, locked Rust dependency sources under `vendor/`, unmodified dictionaries, the context table generator, `docs/context-table-inputs.json`, `ATTRIBUTION.md`, notices, documentation (`README.md`, `docs/install.md`, `docs/privacy.md`, `docs/backup.md`, `docs/limitations.md`, `docs/release.md`, `docs/context-table.md`) and source test fixtures. The default build fetches locked packages; browser tests need Playwright 1.64.1 for Python and should run in a disposable profile/test account without a registered UMB host. Release inputs use LF attributes and the source archive includes `.gitattributes`; verify downloaded archives against `SHA256SUMS.txt` and test in a separate profile before relying on a build.

For the context table itself, `scripts/context_table.py` verifies pinned Tatoeba export sizes and SHA-256 values before rebuilding `extension/rerank.bin` (`1,891,123` bytes, SHA-256 `ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39`). Raw Tatoeba exports are not redistributed in the source archive; reacquire the pinned snapshot and verify its hashes as described in [docs/context-table.md](context-table.md). Data terms and attribution are separate from the GPL-3.0-or-later code licence; see [NOTICE.txt](../NOTICE.txt) and [ATTRIBUTION.md](../ATTRIBUTION.md).

## Where to get help

Report installation problems or documentation errors through the [Issues tracker](https://github.com/pvnc228/unfuck-my-browser/issues) without including private data, keys or personal URLs.
