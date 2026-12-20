# P11 · Local release preparation

## P11.R

20 December 2026, starting at aa8a43c. Pavel selected GPL-3.0-or-later and pvnc228 for original UMB work. The [distribution decision](../JOURNAL.md#distribution--question-35) covers GitHub Releases, source builds and Chrome Web Store. No upload, tag, public release, split or change of product name authorized.

- [Build comparison](../docs/research/findings.md#p11-release). Produce two independent locked builds from one source snapshot. Normalize archive metadata and compare every byte, including MSVC output. Use the existing host script layout. Exercise extracted files in isolated installed Chrome, including missing host, install, replacement and removal.
- [Licenses and listing requirements](../docs/research/sources.md#p11-check). Ship original notices, check locked dependency sources and package the matching build inputs. Compare manifest permissions and privacy text to implementation. Prepare English copy and images with fictional data.
- [Store risk](../docs/research/findings.md#scope). Keep the combined MVP for local tests. Require a separate distribution decision before submission. Record remaining gates and evidence for each channel.

## Acceptance

- [x] Build and compare extension, Windows x64 host and corresponding source ZIPs and SHA-256 lists.
- [x] Verify extracted artifacts, offline UI, host lifecycle and regression tests.
- [x] Review installation, updates, removal, license inventory, disclosures, listing assets and unresolved publication requirements.

## Results

20 December 2026. Local candidate 0.12.0. [Build and install](../docs/install.md) · [privacy](../docs/privacy.md) · [release drafts and store gates](../docs/release.md) · [notices](../NOTICE.txt).

Export the index with git archive of git write-tree to a clean directory, set UMB_BINDGEN to the absolute pinned CLI and run python scripts/release.py. Extract the resulting source ZIP to a different clean root and repeat. Git initially exported CRLF on Windows. The final .gitattributes fixes release inputs to LF. All 75 project files in the source ZIP match the Git index byte for byte. Both builds used the same Windows machine, compiler, CLI and dependency caches. ZIP entries use sorted names and fixed dates. MSVC links with /Brepro. The first matching builds exposed the Cargo home in panic paths. Remapping both roots and checking binary bytes removed those paths. The final archives passed CRC and SHA-256 checks and matched byte for byte, including SHA256SUMS.txt. No cross-machine guarantee.

~~~text
8bcf611c2087285597260d67764023a199c232799b66198d3c6bb0061963a9c0  umb-0.12.0-extension.zip
6000d70d1d5e02fcf79d4986dbd81aeeaaf7f5700f3be0642caabb60a826c1ae  umb-0.12.0-windows-x64.zip
82ccf39848926ebfe2c17a777c3f12b745ea89cb91277cc27866426ffcecbee6  umb-0.12.0-source.zip
~~~

Both binaries ship notices from all 27 locked registry package versions. The source bundle includes their vendored sources and six unmodified dictionary data and notice sets. Compared dictionary bytes to npm ci inputs. The GPL grant covers original UMB work. Third-party terms remain separate. This inventory does not establish legal clearance for every distribution channel.

The workspace build, Ruff, Rust formatting and Clippy passed. In the clean build npm.cmd test passed 17 core, nine native and 33 Node tests. Extract the source and Windows ZIPs to one fresh root and the extension ZIP into its dist subdirectory. Run python tests/<name>.py there for chrome, vault, portability, dictionary, sessions, models, completions, budget and sync_profiles. All nine passed on installed headless Chrome 159.0.8154.108 with disposable profiles. During the parallel run sessions hit the 15-second Playwright browser launch timeout. An isolated rerun passed unchanged. The offline popup and settings ran without a host. The vault fixture pre-granted nativeMessaging and simulated idle events. It exercised actual current-user DPAPI, missing host, install, replacement of a test executable, restart and uninstall. The temporary registration was absent afterwards. Network model scenarios used loopback and simulations. Prompt API was unavailable. Cross-device Sync and interactive grants remain unverified.

Additional upgrade probe using tests/sessions.py launch and tests/vault.py vault helpers. Build aa8a43c, load 0.11.0, initialize a fictional password vault, add Qorvani and save a pinned fixture tab. Close Chrome, overlay the extracted extension in the same path and reopen the same profile. Verified version 0.12.0, unchanged ID, identical dictionary and selected snapshot after unlock. In a separate fresh profile select English, enter Hello, wait for the status to show Hello world, capture the 1280 × 800 options screenshot and press Tab. The field accepted Hello world. The tile and icon are provisional artwork from scripts/artwork.py with Pillow 12 and Segoe UI.

Local preparation is complete. No signing, tag, upload or publication. GitHub artifacts await authorization. The combined store submission remains on hold for the scope decision and public disclosure checks in the release draft.

## GitHub Open Beta

Pavel authorized pushing CI/CD and releasing 0.12.0 as an Open Beta on GitHub only. The store is deferred throughout MVP. Keep the README local for review. Following [P11 build checks](../docs/research/findings.md#p11-release) and [GitHub delivery evidence](../docs/research/sources.md#p11-actions), build the existing three archives on Windows for main, pull requests and explicit beta tags. Grant write access only to the separate tag release job. Check the manifest version, tag, checksums and published ZIPs. Test installation from the downloaded assets. Release checksums may differ from the earlier local candidate due to updated documentation and runner tools.
