# P4 · Protected storage and recovery

## P4.R

- [x] Reviewed journal decisions 18–21, [R0 protection](../docs/research/findings.md#p4-lock), [Windows protocol](../docs/research/sources.md#p4), [Web Crypto and lifecycle](../docs/research/sources.md#p4-platform), P3 code and [independent design review](../docs/research/alternatives.md#p4-design) before implementation. Protect copied persistent extension data. Trust Chrome, Windows, installed code and the local integrity anchor. Exclude live same-user compromise, browser-owned history, swap, full rollback and replacement of the entire profile. Never log secrets. No automatic restore.
- [x] Use a random 256-bit root wrapped with password-derived AES-GCM (random 128-bit salt, PBKDF2-SHA256 600000) or current-user DPAPI. Native Messaging optional, exact Chrome origin and bounded single request. A random recovery key independently wraps the root. Rewrap after recovery. Separately password-encrypt a consistent portable history and import only into an empty profile with fresh credentials. No reset or ordinary settings export. Test corruption and wrong credentials before mutation.
- [x] Encrypt the RSA-3072 private key under the root. For locked writes seal a fresh AES key with RSA-OAEP SHA-256. Authenticate the envelope before writing. Retain the protected restart target and five recent observations in one strict transaction. P3 comparison stays in Rust. Only normal HTTP(S) tabs without embedded credentials. Defer discard while protected exceptions are unavailable. Keep local spelling available.
- [x] Use trusted storage.session for worker restarts. Lock from popup, machine lock and optional idle interval (off by default). Invalidate outstanding operations. OS automatic unlock on new browser session only. Test event races and worker termination separately from hardware transitions.

## Acceptance and ownership

- [x] Primary developer owns extension, build, browser tests and notes. Native work originally covered crates/umb-native, Cargo.toml, Cargo.lock and scripts/native.ps1. The primary developer completed native integration and fixes after the handoff. Independent review was read-only.
- [x] Verify cryptographic failure paths, both modes, recovery key and portable backup in isolated installed Chrome. Verify actual registered host and malformed frames. Repeat P3 crashes with locked writes, regression tests and independent review.

The preimplementation review led to one sealed record per snapshot. Rotate opaque records directly in the authenticated P3 index, including its protected pointer and pending window number. This removes a separate merge and makes restart promotion possible without a private key. The index exposes ordering, counts, sizes, recovery state, mode, idle setting and an opaque launch ID. A digest for consecutive duplicate suppression stays in memory for one Chrome session. Validate history after decryption.

## Use and verification

Build with the [P0 tools](P0-foundation.md) and npm.cmd run build. Load dist as an unpacked extension. Open Settings → Хранилище. Saving starts only after setup. Choose a long master passphrase (minimum 12 characters) or install the Windows host below. Save the displayed recovery key outside Chrome before confirming. The key permits replacing either access method with a new master password. It remains valid after recovery. Keep it private.

For Windows mode, copy the ID from chrome://extensions and run these commands from the repository with PowerShell 7. Use a dedicated local directory. Replace the placeholder with the actual extension ID.

```powershell
cargo build --locked --release -p umb-native
$id = '<extension ID>'
$directory = Join-Path $env:LOCALAPPDATA 'UMB\Native'
pwsh -NoProfile -File scripts/native.ps1 -ExtensionId $id -Directory $directory
```

Select Windows in options and grant Native Messaging when prompted. To unregister and remove the installed files, repeat the last command with -Uninstall. Keep a recovery key or encrypted backup before uninstalling. A new Chrome session attempts automatic access once. Manual lock survives worker shutdown. Extension reload also clears session storage and counts as a new launch. The optional timer accepts 15–86400 seconds, or zero to disable it.

Export while unlocked with a different passphrase. The .umb file contains the encrypted P4 session history including protected and pending state. It excludes credentials and settings. The limit is 32 MB. To import, use an unconfigured profile, select fresh protection, save the new recovery key and supply the file and its original backup password. An existing vault cannot be overwritten. Later stages own dictionary, prompt, rule and provider data. P1 exceptions remain memory-only.

## Results

19 December 2026. UMB 0.5.0. Run the builds above, cargo fmt --all --check, cargo clippy --all-targets --all-features --locked -- -D warnings, npm.cmd test, ruff check tests/sessions.py tests/vault.py, python tests/chrome.py, python tests/sessions.py and python tests/vault.py. The last test requires a free org.umb.vault host name. It registers a temporary HKCU host for the disposable extension and removes it in a finally block.

- Formatting, Clippy, Ruff, both builds, 15 Rust tests and 14 Node tests passed. Installed Chrome 159.0.8154.108 passed the P0–P2 scenarios and encrypted P3 recovery with three forced exits, transaction abort, pending recovery and late windows.
- The vault suite checked no saving before setup, popup lock, local correction while locked, worker replacement, two additional password-mode crashes, locked history rotation, recovery key, new password, encrypted download and clean import. Wrong credentials, modified ciphertext, altered public key and overwrite were rejected. Node checks cover replay within the signed index. A complete valid older database remains replayable.
- Real Chrome launched the registered Rust executable. Current-user DPAPI setup, unlock, fresh launch, forced exit, locked writes and absent host were exercised. Direct executable checks rejected foreign origin, oversized and truncated frames. Install and uninstall refused a different ID. Confirmed registration absent after cleanup.
- Independent design and code review led to signing the index, confirming the recovery key before commit, serializing root changes, invalidating pending requests, retrying captures interrupted by locking, rechecking discard eligibility and rejecting installer reparse points. Tests injected idle and locked events, a suspended KDF, a delayed session write and a lock during IndexedDB put. A lock cannot undo a window creation already dispatched to Chrome.
- Physical Windows lock, sleep/resume, a second Windows user and interactive optional-permission approval remain unverified. Headless Chrome left the permission prompt pending. The Windows test grants nativeMessaging in its temporary manifest only. Browser tests use fictional data. Hardware power loss, same-user malware and a full security audit are outside this result. See [R0 limitations](../docs/research/alternatives.md#p4-design) and [P3 races](P3-sessions.md#results).
