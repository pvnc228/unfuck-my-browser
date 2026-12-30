# UMB limitations and known issues

30 December 2026 · Windows Chrome 1.0.0 · pvnc228

## Scope and evidence

Testing and acceptance evidence for this release covers Windows x64 Chrome 159 (installed/headless and a visible Chrome popup-width check) with fictional profiles, synthetic pages, loopback receivers and temporary isolated Native Messaging registration. Other browsers, operating systems, real cloud/built-in model inference, physical display scaling, screen readers and real OS IME behavior are not broadly verified. Local features work offline; optional model and Windows companion features depend on external software/accounts and permissions. Packages are unsigned and distributed through GitHub Releases only; Chrome Web Store submission is deferred.

## Privacy, storage and host validation

- **Chrome session files.** In an upgrade test on Chrome 159, old site lists and rules remained readable in new tab files after three restarts. A new rule saved in 1.0.0 stayed out of those files. Lock the vault before switching away from Settings. See [Chrome session files in the privacy notice](privacy.md).
- **Exact-host validation:** hostnames use a strict DNS-style grammar (letters, combining marks, digits, dots and hyphens with valid labels; uppercase/IDN hosts canonicalize). Wildcards, quotes, percent-encoded hosts, underscores, paths, ports, userinfo and hyphen-edge labels are rejected consistently in Chrome and Node and across site allowlists, exact-host rules and rule packs. **Upgrade caveat:** settings saved by older builds with hosts outside this grammar (for example `example.org_extra` or a leading/trailing hyphen label) are not auto-migrated; they can be displayed but must be corrected before saving model settings or importing/exporting packs.
- **Vault and backups:** the encrypted vault protects local sessions, dictionary and provider settings, but master password/Windows DPAPI do not protect against malware or someone with access to the unlocked browser/profile, screen or exported backups. Keep the recovery key and backup password private and separate. A recovery key alone cannot recreate deleted records or decrypt a lost encrypted `.umb` backup; losing the backup password, master password/Windows access and recovery key makes data unrecoverable.
- **Windows storage.** Use PowerShell 7. Windows PowerShell 5.1 is unsupported. Installation, repeat installation, removal and Chrome-to-host DPAPI communication passed with a temporary registration. The permission prompt, Windows lock and resume, and a second Windows user were not tested.
- **Idle/lock lifecycle:** browser idle/lock integration, OS lock/sleep/resume, window-focus invalidation and interactive permission prompts were not all verified physically; synthetic events and isolated profiles cover much, but not every browser/OS lifecycle path. Chrome may delay alarms or worker startup.
- **Removal and identity:** extension reload/update clears temporary tab exceptions and session storage that contains the unlocked vault key; Windows mode may automatically unlock on a new browser session. Removing the extension clears local storage and IndexedDB. Changing extraction directory changes extension ID/storage; back up and migrate deliberately.
- **Chrome Sync:** signed-in Chrome Sync and cross-device behavior were not exercised; Chrome may keep sync data local/available only on some devices. Synced settings exclude credentials, session URLs and personal words. Settings JSON is readable plaintext and excludes vault data.

## Tabs, discard and cleanup

- Discarded tabs reload when opened; pages can lose in-memory UI state, draft text not saved by the site, scroll position or media playback. UMB does not save unsent form text.
- UMB skips active, pinned, audible, loading, already-discarded, auto-discard-disabled, frozen, private/incognito and non-HTTP(S) tabs and pages with detected edits, interactive forms, inputs/textareas/selects, contenteditable, recognized textbox/combobox ARIA roles, media, frames or closed shadow roots. Detection is heuristic: custom widgets without recognized roles or page changes can cause false negatives, and no guard can prove a page is stateless.
- Check-then-discard is not atomic in Chrome; a tab can change between recheck and discard, and there is no browser API to make it atomic. UMB rechecks settings, exceptions, vault lock, URL/activity and probe replies immediately before each discard and reports only confirmed results.
- The popup cleanup inspection has a roughly two-second scan budget; unconfirmed probes are omitted, and post-loop/IPC overhead can overshoot the budget slightly (about 10–15 ms). Opening the popup never discards; the button is shown only when eligible tabs are found. The suggestion is available when no vault is configured or the vault is unlocked, and hidden when a configured vault is locked or the count is zero.
- Tab/host exceptions are session-only and clear on browser restart or extension reload. Exceptions are not synced or backed up.

## Sessions and recovery

- Snapshots save HTTP(S) URLs (including queries/fragments) and pinned state, not form text, cookies, local/session storage or non-HTTP tabs. Private windows are skipped.
- UMB keeps five recent snapshots plus one protected snapshot. Older snapshots roll off automatically.
- Restoring creates one window at a time and compares against current windows. Chrome may already have restored some windows/tabs, creating duplicates if you open windows without reviewing the comparison. An interrupted restore leaves an explicit pending state; check open windows and finish/compare again.
- Encrypted backup restore is available only when no vault is configured, creates fresh vault credentials, and excludes model/provider settings, API keys, site rules, presets, preferences, spending counters and the recovery key. Backups over roughly 32 MB are rejected; export may fail if too large.

## Typing, dictionaries and context ranking

- Local dictionaries can leave misspellings unchanged, suggest valid words for other words, or miss names/slang/technical terms. Two-edit suggestions require Tab even in automatic mode. Sensitive-field detection and masking can miss secrets. Keyboard layout correction covers English↔Russian only.
- With learning enabled, undo feedback is heuristic; accepted exceptions apply even when learning is off. Dictionary capacity is 512 entries; new candidates can displace old non-accepted entries. Deleting words is manual. Learning touches protected storage and is covered by vault locking.
- Manual candidate lists are off by default, limited to five options, pointer interaction is disabled by design, and lists never auto-edit. Candidate display/ordering is not a grammar checker and does not cover all languages equally; French/Italian/Spanish pools are thinner. Real rich editors, site key handlers and some IME/keyboard combinations remain unverified; host-page ARIA attributes are mutated transiently with fallback for conflicting attributes.
- For Italian `la paëlla`, the menu can show `palla` before `paella`. Both remain selectable. Different word pairs can also share a hash and affect the order of suggestions.
- Context reranking requires enabled manual candidates, no baseline first choice, at least two options, and a valid immediately preceding complete word in the same field/sentence. It abstains on sentence boundaries, URLs/emails/domains/paths, digits, mixed/other scripts, excluded fields, and after paste/drop/IME/bulk/undo for a conservative window. First table load is lazy and non-blocking; if late, missing, invalid or corrupt, the original order is used without a second popup. There is no table downloader or tier selector; only the bundled table is shipped.
- Real screen readers, physical display scaling, OS IMEs, complex rich editors (Gmail/Docs/Slack and similar), signed-in editors, cross-platform layouts and some keyboard shortcuts were not fully verified. Worker JS heap is not exposed by Chrome service-worker `performance.memory`; Node/WASM and measured scenarios cover memory only. Long-tail candidate pools can show latency outliers above p95 gates.

## AI completions, rule packs and agent

- AI is off by default. Built-in Chrome model availability, language support and downloads are controlled by Chrome; acceptance used simulated built-in models rather than real Prompt API inference/download. Real cloud/local providers were tested with loopback receivers and mocks, not live paid accounts. OpenRouter price lookup may be stale or miss surcharges, so verify rates and context window. Unknown costs block cloud requests while a budget is enabled; interrupted requests can still incur charges and hold budget until settlement or the month end.
- Automatic API requests are opt-in only on listed sites after renewed confirmation; pauses can send unfinished text/context/rules without preview, including local servers. Masking/secret detection can miss secrets and page-controlled text can include misleading instructions. Manual mode and preview are recommended for sensitive content; page structure/context extraction is experimental for the listed five hosts and falls back to draft elsewhere. Gmail uses draft only. Real signed-in editors, real Prompt API, real incognito/window-focus paths and real optional-permission UI beyond isolated checks were not fully exercised.
- Site rule packs are data-only exact-host instructions, max 16 KiB file / 8,192 UTF-16 units combined, no code/selectors/scripts or permission/model mode changes. Hosts must satisfy the strict DNS-style grammar above; legacy invalid hosts require correction. Apply only edits the textarea; Save model remains required. Packs do not guarantee prompt safety from untrusted instruction text.
- The one-step agent is restricted to four tab actions plus none, one action per Run, max five tabs closed, pinned tabs not closed, incognito/non-HTTP(S) refused, HTTP(S) URLs only without credentials, one plan per popup, and no page/selection/tab/history/site-rule content in the prompt. Requests/plans are memory-only with no persistent audit log or undo; closing tabs is irreversible without browser history. Model quality/failure behavior is unverified on real models; malformed/unsupported replies fail closed without retry. Query matching is substring-based on local title/host and prefers refusal on ambiguity. A tiny check-then-act window remains before the single tab call; provider permission is rechecked after budget reservation and before dispatch, releasing the hold/attempt count on denial or error. Real built-in Prompt API/download, live providers, real incognito and window-focus invalidation were not fully verified; built-in planner language coverage depends on Chrome (documented Prompt API language coverage may omit some interface languages).

## Platform, source and release verification

- Supported scope is Chromium/Chrome on Windows x64; other operating systems/browsers are unverified. Chrome Web Store submission is deferred. Packages are unsigned; verify `SHA256SUMS.txt` from a trusted source. There is no UMB account, telemetry or update server.
- Clean-machine/cross-machine reproducibility is not claimed; verify downloaded archives against `SHA256SUMS.txt` and test updates in a separate profile with backups before relying on them.
- Real native OS file picker/import interactions were simulated/covered by browser fixtures only. Applying imported settings requires explicit selection/review; Chrome Sync may be unavailable or full.

## Data sources and attribution

The repository and release archives include `GPL-3.0-or-later` for original UMB work (`LICENSE`, `NOTICE.txt`), dependency notices for the locked registry package set, Spellbook 0.4.2 (MPL 2.0), six dictionary package licences, and FrequencyWords attribution for common spelling candidates (`NOTICE.txt`). The release also includes a Tatoeba-derived table under CC BY 2.0 France with a verified CC0 1.0 subset, covered by `NOTICE.txt`, `ATTRIBUTION.md`, `extension/rerank.NOTICE.txt`, `docs/context-table.md` and `docs/context-table-inputs.json`.

The [context table guide](context-table.md) explains how to rebuild the table and verify input hashes. Tatoeba replaces its weekly exports, so you may need an archived copy of the exact snapshot.

### Contributor credits

- [Tatoeba](https://tatoeba.org/) supplies text under [CC BY 2.0 France](https://creativecommons.org/licenses/by/2.0/fr/) with a separate CC0 subset. The contributor index lists 9,836 public usernames supplied by the export. These labels do not establish legal identity or ownership.
- We retain 32,449 contributing rows without a supplied username under the default text licence. We count verified CC0 rows separately. The notices describe our attribution practice and do not guarantee rights for every use.
- Tatoeba fixture data in `tests/fixtures/typing-context-real/` (source archive only) has separate notices/attribution (580 credited usernames and 18 CC0 IDs recorded there); source-only test fixtures are not part of the extension package. Wikimedia/FrequencyWords and other fixture sources retain their own notices; see `tests/fixtures/*/NOTICE.md` and `PROVENANCE.md`. Raw Tatoeba exports are not redistributed; rebuilding the packaged table requires reacquiring the pinned snapshot and verifying hashes with `scripts/context_table.py` as documented in `docs/context-table.md`.

## Feedback

Report reproducible bugs, privacy concerns or documentation mismatches through the [Issues tracker](https://github.com/pvnc228/unfuck-my-browser/issues) with sanitized steps and fictional data only. Do not include passwords, recovery keys, API keys, backup files, private URLs or personal information. See [privacy](privacy.md), [installation](install.md) and [backup](backup.md).
