# P9 · Settings portability and first use

## P9.R

20 December 2026. [Portability](../docs/research/findings.md#p9-portability), [Chrome references](../docs/research/sources.md#p9), [session precedent](../docs/research/alternatives.md#tsm) and journal questions 29–31, 34. Reviewed options, worker, spelling and local defaults. Chrome [storage](https://developer.chrome.com/docs/extensions/reference/api/storage) buffers sync locally when offline and exposes no cross-device transaction. Use explicit publish and fetch with per-setting keys, preview and local confirmation. Separate keys preserve disjoint edits. For the same key use the latest value returned by Chrome, with user choice before overwrite. Never assert remote delivery. Test two simulated clients, malformed versions, size, quota failure and actual signed-out storage. No downloads or identity permission.

Only duration, discard, duplicate warnings, typing mode, dictionary languages and UI locale are portable. Strict versioned JSON, small byte ceiling, validate before a single local write. Protected transfer requires a separate agreement per R0. Leave existing vault backup untouched.

[UI language](https://developer.chrome.com/docs/extensions/reference/api/i18n) gives the browser locale, including regional variants. Use bundled translations for manual override and Auto with English fallback. Translate authored labels only. Verify six languages, long controls and keyboard use. Offer a dismissible guide in settings and popup, reuse existing protection/provider controls. Test offline dictionary corrections, layout and a labeled local completion example, no provider or learning. Verify skipped defaults in a fresh Chrome profile.

## Ownership

Primary owns portability, guide, dictionary selection, integration and tests. Static and dynamic translations have separate owners. Independent reviewer reads the integrated changes only.

## Concurrent writes

[Web Locks](../docs/research/sources.md#p9-locks) cover all UMB preference writers in the same profile. Recheck both snapshots inside the lock. Reject a stale selected field while preserving unrelated edits. Cross-device delivery remains subject to Chrome reconciliation after the final read.

## Usage

Open Quick start from the popup or expand it in Settings. Dismiss it at any time. Local defaults work immediately. Auto follows Chrome, with English for unsupported locales. Language changes and local imports reload the current page, so save edits first. Choose one or more bundled dictionaries independently. With Russian enabled, type `ghbdtn` or `првиет` and press Tab after the suggestion appears. Try `Hello` for a fixed offline completion. Escape dismisses the hint. The demo bypasses learning. Open typing mode or protection from the guide. Model setup becomes available after unlocking.

Under Transfer settings, export a version 1 JSON file or select a file of at most 4096 bytes. Review the old and new values, check the changes to accept and apply. Send to Chrome Sync and Read Chrome Sync use the same explicit selection in opposite directions. A missing remote field leaves local settings alone. Reopen the preview after a conflict. UMB never syncs the dismissal flag, personal words, session data, model settings, rules, credentials or usage records. The existing separately encrypted recovery backup still covers sessions and the personal dictionary.

## Results

- [x] Version 0.10.0, unchanged permissions. `npm.cmd run build`, `cargo fmt --all --check`, `cargo clippy --all-targets --all-features --locked -- -D warnings`, `ruff check tests` and `npm.cmd test`. 23 Rust and 33 Node tests passed. Simulations covered two clients, quota rejection, invalid fields, oversized input and stale approval. Dynamic catalog check found matching keys and interpolation fields across all six sets of 104 messages.
- [x] `python tests/portability.py` in signed-out Chrome 159.0.8154.108. Six locales in popup and options, narrow settings viewport, keyboard dismissal, Auto, dictionary switching, offline corrections and demo completion, JSON download and selective import, rejected future version, local Sync push and pull. Two settings pages competing to apply different values from the same preview produced one success. Independent review identified the race and verified the Web Lock fix.
- [x] Limits. No signed-in cross-device run or guarantee about remote delivery. Quota exhaustion was simulated. No live model call, professional translation review or new protected transfer format. The demo completion is a fixed example. No publication.
- [x] Chrome regression scripts passed on the final build. Run `python tests/<name>.py` for chrome, dictionary, sessions, vault, models, completions and budget. The vault suite exercised Windows DPAPI through Native Messaging and removed the temporary registration. The model tests used loopback and simulations. Chrome Prompt API reported unavailable. Legacy text assertions select Russian in the disposable profile. Two waits now use Playwright locator assertions because repeating string evaluation hit extension CSP. No CSP relaxation.

## Two-profile delivery experiment

[Portability](../docs/research/findings.md#p9-portability) calls for competing and independent edits. Reuse the [isolated Chrome setup](../docs/research/alternatives.md#unattended-extension-tests--19-december-2026) with one unpacked path, separate profiles and [local Sync storage](../docs/research/sources.md#p9). Queue actual per-key writes and replay them in controlled orders. Verify stale preview rejection and explicit acceptance under either winner. This models delivery only and makes no assumption about Google server ordering.

Run `npm.cmd run build` then `python tests/sync_profiles.py`. Two runs passed on Chrome 159.0.8154.108 with matching extension IDs. Independent changes to warnings and duration survived, delayed delivery invalidated an open preview, and both simulated winners for competing duration edits converged after manual approval. Sync snapshots contained only selected keys. The original `python tests/portability.py` and `ruff check tests` also passed. Account authentication, remote transport and server arbitration remain unverified.
