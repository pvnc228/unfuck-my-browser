# Unfuck My Browser

*You already have a browser. Let's unfuck it.*

UMB is a free, open-source Chrome extension for Windows x64 that keeps tab overload under control, helps you recover windows after a crash, and corrects spelling without sending your typing to a server. No UMB account or project server is required. The Windows storage companion and AI features are optional.

[Privacy notice](docs/privacy.md) · [Install, update and remove](docs/install.md) · [Backup and recovery](docs/backup.md) · [Limitations and known issues](docs/limitations.md) · [1.0.0 release notes](docs/release.md) · [Issues](https://github.com/pvnc228/unfuck-my-browser/issues)

## Get started

UMB 1.0.0 packages are unsigned and distributed through GitHub Releases only; Chrome Web Store distribution is deferred.

1. Download the release archive for the version you are installing and verify it against its `SHA256SUMS.txt`. Extract the extension archive into a permanent, empty local folder.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and choose the folder containing `manifest.json`.
3. Pin UMB, open **Settings**, and review the privacy notice. Use a separate Chrome profile for evaluation.
4. In **Quick start**, type `Hello` and press **Tab** to accept `Hello world`, or type `ghbdtn` with the English keyboard layout to see `привет`. The demo and local typing features run offline.

Idle-tab discard and duplicate warnings start enabled; the initial idle delay is 30 minutes. AI is off by default. For session history and personal dictionary storage, set up a vault first and keep its recovery key separately. Read [installation and updates](docs/install.md) and [backup and recovery](docs/backup.md) before replacing or removing UMB.

![UMB settings showing the offline Hello world suggestion in Chrome](docs/settings.png)

## Help and credits

Open **Help** from the popup or the Settings sidebar. The FAQ and **Credits and licences** work offline. Select a document to read the project notice, contributor list or a dependency licence. **Report a bug** opens a blank public GitHub issue in a new tab. Include the UMB version and steps to reproduce the problem. Keep private links, messages and keys out of the report.

## What it does

### Tabs and cleanup

UMB warns about duplicate tabs across windows. After 30 minutes of inactivity (configurable), it can unload an idle tab while keeping it in the tab strip; clicking the tab reloads it. Tabs with edits or detected interactive content, active, pinned, audible, loading, discarded or private-content tabs, and non-HTTP(S) pages are skipped. The guard skips forms and custom textbox/combobox ARIA roles (case-insensitive token roles), while other custom widgets without recognizable roles remain a heuristic limit. Exceptions are temporary and clear when Chrome restarts or UMB reloads.

**New in 1.0.0 — live cleanup suggestion.** When you open the popup, UMB inspects live tab metadata and the existing page guard, then shows the number of idle tabs eligible for safe discard and one **Discard idle tabs** button. The suggestion is hidden when the count is zero or the configured vault is locked. Opening the popup never discards anything; one click runs the same safety checks and reports confirmed and skipped counts. It does not change the automatic-discard setting, does not retain history, and makes no model call. The scan has a roughly two-second budget and omits tabs it cannot confirm.

### Sessions and protection

Set up a vault to save HTTP(S) windows, URLs (including queries and fragments) and pinned tabs in encrypted storage. UMB keeps the five latest snapshots and one protected snapshot; private windows are skipped. Snapshots do not save unsent form text. After a crash, open **Sessions**, choose a snapshot, click **Compare**, and review which windows Chrome already restored before opening missing ones with **Open next window**. Finish with **Remove snapshot protection** or **I checked the windows** when a restore was interrupted.

Choose a master password of at least 12 characters or the optional [Windows storage companion](docs/install.md#optional-windows-storage). Save the recovery key outside Chrome before confirming. Locking pauses automatic cleanup and dictionary learning; encrypted session capture can continue while locked. Locking does not erase stored records. See [Backup and recovery](docs/backup.md) for upgrade checklists, encrypted backups and recovery-key steps.

### Local typing assistance

Spelling and keyboard-layout correction work offline in editable fields on HTTP and HTTPS pages. Choose English, Russian, German, French, Spanish or Italian dictionaries independently of the six interface languages. After a space, UMB can suggest a correction for **Tab**, correct automatically, or stay off. Press **Tab** to accept, **Esc** to dismiss and **Ctrl+Z** to undo. Two-edit suggestions always wait for **Tab**, even in automatic mode. Keyboard layout correction works between English and Russian.

Press **Ctrl+Shift+Period** just after the space following a word to request an accented spelling such as `schön` for `schon`; press **Tab** to accept. The shortcut uses the physical period key on a US keyboard, checks enabled dictionaries locally, and stays silent when multiple accent variants match or a word is already valid. With learning enabled, immediately undoing an edit makes future replacements of that spelling require confirmation until you remove the entry or add it as an exception. The personal dictionary holds up to 512 entries in encrypted vault storage when protection is configured.

**New in 1.0.0 — optional candidate lists and local context ranking.** Turn on **Offer replacement options** in typing settings (off by default) to see up to five manual candidates after a space. The initial order keeps the baseline-first hybrid; use arrows to choose, **Tab** to insert, **Esc** to hide and **Ctrl+Z** to undo. A single candidate uses the existing tip. Candidate lists never make automatic edits and are disabled for known words. When an immediately preceding complete word is available in the same field and sentence, UMB may reorder equal-distance candidates using the bundled local table of hashed Tatoeba adjacent-word pair counts. Only that previous word is passed inside the extension to its local worker; field text is not sent to a model or server, saved or synced. URLs, domains, paths, numeric chunks, sentence boundaries and unsafe paste/IME/bulk input withhold context. There is no table downloader or tier selector: only the bundled table is used. See [Context table and notices](docs/context-table.md) and [Limitations](docs/limitations.md) for examples of ranking errors. In Italian, typing `la paëlla` can put `palla` ahead of `paella`. You can still select `paella` from the list.

Dictionary choices now live with typing settings and include **EN + RU only** and **All languages** shortcuts beside the individual dictionaries. A keyboard hint explains arrows/Tab/Escape/undo for candidate lists, conflict handling is explained, and open settings pages stay synchronized.

### Optional AI completions

AI is off until you unlock the vault, configure a provider and allow a site. Supported choices include Chrome's built-in model where available, a local Ollama or llama.cpp server, or an OpenAI-compatible, Anthropic or Gemini API endpoint. Choose **Only listed sites** with exact hostnames or **All sites except those listed**, review the privacy notice, and grant the provider's optional origin permission when prompted. Providers may charge for requests.

At the end of a draft, press **Ctrl+Shift+Space** to preview the destination and prompt. Use **PgUp/PgDn** to review a long preview and press **Ctrl+Shift+Space** again to send once, or **Esc** to cancel. **Tab** inserts the highlighted suggestion, **Esc** dismisses it and **Ctrl+Z** undoes an insertion. The popup can preview and complete when a site intercepts the shortcut. Cancellation cannot recall a request already received by a provider. In the popup, keyboard focus moves to **Send** when a preview becomes ready, returns to the invoking **Preview**/**Complete** control after Cancel or a blocked/unavailable result, and is not stolen when the vault locks.

For API requests, manual mode is the default. To allow automatic sending, choose **Only listed sites**, select **After 800 ms** or **Adaptive**, check the automatic-sending option and confirm when saving. Each pause can send unfinished text, context and applicable site rules without a preview and may cost money. Masked prompts still require confirmation. Changing model settings clears automatic-send consent; save **Manual** or lock the vault to stop automatic requests. Use the **Requests and spending** fields to set per-minute, daily and monthly limits and cloud prices; a budget reserves the full context window plus 1,024 response tokens. Unknown costs block new cloud requests while a budget is enabled.

**Site presets and context.** Edit, disable or restore the built-in instructions for YouTube, Telegram Web, Reddit, GitHub and Gmail under **Site presets**; your own rule for the exact hostname takes priority, and global rules still apply. Presets describe the writing task and grant no permission to send page text. Choose **Completion context** separately: **Field text only**, up to three recent chat messages, page messages/thread heading, or **Site context** (video title and channel on `www.youtube.com`, reply preview on `web.telegram.org`, parent comment on `www.reddit.com`, discussion title on `github.com`; Gmail uses only the draft). On other hosts **Site context** uses only the draft. Editor support is experimental and skips unrecognized or rich multi-node editors; check the preview before enabling automatic requests.

### New in 1.0.0 — local site rule packs

With the vault unlocked, model settings include a data-only **Site rule pack** JSON import/export. A pack uses `umb.site-rules` version 1: a name/description and exact-host instruction lines, at most 16 KiB. Hostnames use a strict DNS-style grammar (letters, combining marks, digits, dots and hyphens; uppercase/IDN hosts are canonicalized). Wildcards, quotes, percent-encoded hosts, underscores, paths, ports and leading/trailing-hyphen labels are rejected consistently in Chrome and Node. Existing saved settings containing hosts outside this grammar are not auto-migrated; correct them before saving. Import validates the whole file, shows every new rule, rules already present, any built-in preset line a new exact-host rule would replace, and the resulting **Site rules** text. **Apply to site rules** only fills the text area; **Save model** is still required. Editing the rules, presets or preset switch invalidates the preview. **Download site rules** exports only your custom exact-host rules as `umb-site-rules.json`. Packs are data only: they cannot carry code, selectors, scripts, mode, allowlist, trigger, context, provider, key, budget or permissions changes, and they make no network call.

### New in 1.0.0 — one-step agent

After unlocking the vault, configuring a provider and admitting the active tab's host, open the collapsed **Agent · one step** section in the popup. Enter a request of up to 1024 characters, choose **Preview request**, then **Send**; the preview shows the destination, model and masked request. If the model returns a supported plan, review its exact local targets and press **Run** to execute one action: open an HTTP(S) tab, close the active tab, close up to five matching non-pinned tabs, switch to a single matching tab, or report no supported action. Matching uses local tab titles and hosts; they are never sent to the model.

Only your typed request and fixed planner instructions leave the device. Page text, selection, tab lists, URLs, titles, history and site rules are not included. The same site access, provider permission, vault lock and budget rules apply; provider permission is rechecked after budget reservation and before dispatch, releasing the hold/attempt count on denial or error. Requests, plans and local tab details stay in memory and are not saved; closing tabs cannot be undone. Pinned tabs are not closed, incognito and non-HTTP(S) pages are refused, and closing the popup, locking, saving settings, changing a target or revoking permission discards the plan. See [Limitations](docs/limitations.md) for known verification gaps.

## Settings, backup and portability

Chrome stores preferences locally. Under **Transfer settings** you can export or import a small versioned JSON file (version 2; legacy version 1 files are accepted with candidate lists off) or compare and apply selected fields through Chrome Sync. The portable fields are `automatic`, `warnings`, `seconds`, `mode`, `language`, `dictionaries` and `candidates`; defaults are not synced until changed, and syncing excludes credentials, session URLs and personal words. Settings JSON is readable plaintext and contains preferences only.

The encrypted vault stores sessions, personal dictionary data and protected provider settings (API key, site allowlist, exact-host rules, presets, domains and usage/spending counters). **Download encrypted backup** under the unlocked vault creates a separate-password-protected `umb-backup.umb` file containing sessions and the personal dictionary, not model settings, site rules, keys or the recovery key. Keep backups and recovery keys separately; see [Backup and recovery](docs/backup.md). Chrome can retain copies of site lists and writing rules from older versions after an update, even across restarts. See the [privacy notice](docs/privacy.md).

## Privacy and permissions

UMB runs locally in Chrome. Content scripts on HTTP and HTTPS pages watch edits to offer typing help and inspect page structure to avoid discarding busy tabs; sensitive-field detection and masking can miss secrets, so check the preview before sending anything to a model. The extension uses `tabs`, `storage`, `alarms` and `idle` permissions; provider origins and `nativeMessaging` are optional and requested only when you choose those features. There is no UMB account, analytics service or project server, and no data is sold or used for advertising. Read the full [privacy notice](docs/privacy.md).

## Tech stack and source

- **TypeScript, HTML and CSS** implement the Chrome Manifest V3 extension. Content scripts handle typing and guard checks; a background service worker manages tabs, sessions, vault access and model requests.
- **Rust and WebAssembly** run shared logic inside Chrome. The extension calls Rust through wasm-bindgen and uses Spellbook for local spelling checks.
- **Rust on Windows** implements the optional Native Messaging host, which uses Windows DPAPI to protect vault key material.
- **Local Tatoeba-derived data** supplies the bundled context reranking table (`extension/rerank.bin`, 1,891,123 bytes, SHA-256 `ff0463ee7e2f52ac2c538a87fa4744fd4b1691d87d7f7e2ee2b3b0db50c00e39`). [ATTRIBUTION.md](ATTRIBUTION.md) credits 9,836 public Tatoeba usernames; attribution accounting covers 4,437,976 contributing rows (4,355,173 credited CC BY, 50,354 verified CC0, 32,449 missing-author rows retained and disclosed, 0 unverified). See [NOTICE.txt](NOTICE.txt), [extension/rerank.NOTICE.txt](extension/rerank.NOTICE.txt), [docs/context-table.md](docs/context-table.md) and [docs/context-table-inputs.json](docs/context-table-inputs.json).

Build instructions, pinned tool versions, LF source handling and archive checks are in [installation](docs/install.md#build-from-source). Release builds are unsigned and distributed through GitHub Releases only. Local builds use Rust 1.97.1, wasm-bindgen 0.2.130, Node 24.19.0, npm 11.17.0 and Python 3.13.3.

## Updates, feedback and licence

For a published update, back up the vault, close open UMB screens, replace the extracted files in the same folder, click **Reload** in `chrome://extensions` and refresh affected pages. Check that the extension ID and your data are intact. The Windows companion update and removal steps are in [installation](docs/install.md#optional-windows-storage). Do not change folders or switch between unpacked and store installs without accounting for the identity and storage change.

Report bugs and privacy concerns through the project's [Issues tracker](https://github.com/pvnc228/unfuck-my-browser/issues) without posting private data, keys or personal URLs.

Copyright © 2026 pvnc228. Original UMB code is licensed under [GPL-3.0-or-later](LICENSE). Third-party components and data retain their own terms; see [NOTICE.txt](NOTICE.txt), [ATTRIBUTION.md](ATTRIBUTION.md) and the files shipped in release archives.
