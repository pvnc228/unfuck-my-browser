# Unfuck My Browser 1.0.0

UMB 1.0.0 consolidates the local tab, session, spelling and optional model features that followed 0.13.0 Open Beta. It stays free and open source under GPL-3.0-or-later, works locally without a UMB account, project server or model, and keeps the optional Windows storage companion and AI features opt-in.

## What’s new since 0.13.0 Open Beta

### Help and feedback

Open **Help** in the popup or Settings to read the FAQ, check your version and browse **Credits and licences** offline. **Report a bug** takes you to a blank GitHub issue. Remove sensitive details before posting.

### Optional spelling candidate lists with local context ranking

- Turn on **Offer replacement options** in typing settings (off by default) to see up to five manual candidates after a space. Arrows choose, **Tab** inserts, **Esc** hides and **Ctrl+Z** undoes. A single candidate uses the normal tip. Lists never make automatic edits and do not appear for known words.
- When a valid immediately preceding word exists, equal-distance candidates can be reordered locally using the bundled hashed Tatoeba word-pair table. Only that previous word travels inside the extension to the local worker; it is not saved, synced or sent to a model. URLs, domains, paths, numeric chunks, sentence boundaries and unsafe paste/IME/bulk input withhold context. The bundled table is verified by size and SHA-256; there is no table downloader or tier selector.
- See [contributor credits](../ATTRIBUTION.md), [table generation](context-table.md), [input metadata](context-table-inputs.json) and [ranking limitations](limitations.md).

### Typing settings — everyday polish

- Dictionary choices now live with typing settings and include **EN + RU only** and **All languages** shortcuts beside the individual dictionaries. A keyboard reminder explains arrows/Tab/Escape/undo for candidate lists, conflict handling is explained, and open settings pages stay synchronized. Defaults and ranking order are unchanged.

### Local site rule packs

- Model settings can import and export data-only `umb.site-rules` version 1 JSON. Packs contain exact-host instruction lines only (up to 16 KiB), with no selectors, code, scripts, permissions, mode, trigger, context, provider, key or budget fields.
- Hostnames use a strict DNS-style grammar shared by Chrome and Node: uppercase/IDN hosts normalize, while wildcards, quotes, percent-encoded hosts, underscores, paths/ports/userinfo and hyphen-edge labels are rejected. Settings saved by older builds with hosts outside this grammar need correction before saving/exporting.
- Import validates the whole file, previews new rules, rules already present and any built-in site preset lines that would be replaced, and shows the resulting **Site rules**. **Apply to site rules** only edits the text area; **Save model** is still required. Editing rules/presets invalidates the preview. **Download site rules** exports only custom exact-host rules as `umb-site-rules.json`.

### One-step agent in the popup

- Unlock the vault, configure a provider and admit the active tab's host, then open **Agent · one step** in the popup. Enter a request of up to 1024 characters, choose **Preview request**, review the destination/model/masked prompt, press **Send**, review the exact local plan and press **Run** to execute one action. **Cancel** discards the preview or plan.
- Supported actions are opening an HTTP(S) tab, closing the active tab, closing up to five matching non-pinned tabs, switching to exactly one matching tab, or reporting no supported action. Matching uses local titles/hosts and is never sent to the model. Closing tabs is not undoable; pinned tabs are not closed and incognito/non-HTTP(S) pages are refused.
- Only the typed request plus fixed planner instructions leave the device; page text, selection, tab lists, addresses, titles, history and site rules are not sent. Requests/plans stay in memory and are not saved. The same site access, provider permission, vault lock and budget rules apply; provider permission is rechecked after budget reservation and before dispatch, releasing the hold/attempt count on denial or error. Real built-in Prompt API/download and live-provider behavior remain unverified; see [limitations](limitations.md).

### Live idle-tab cleanup suggestion

- Opening the popup when the vault is unlocked or not configured inspects current live tabs and the existing guard, then shows the number of clean idle tabs eligible for discard and one **Discard idle tabs** button. Opening the popup never discards anything; one click uses the existing safety checks and reports confirmed/skipped counts. The suggestion is hidden when no tabs qualify or a configured vault is locked.
- No browsing history, recommendation state, model call or new storage is added; usable with automatic discard off, and clicking does not change that preference. Pages reload when opened. The scan is bounded to roughly two seconds and omits unconfirmed tabs. The guard skips forms and custom textbox/combobox ARIA roles (including case-insensitive token roles); other custom widgets remain a heuristic limit.

### Stability, privacy and accessibility improvements

- **Chrome session files.** UMB now disables form-state saving for protected fields. Chrome can still retain site lists and writing rules from older versions across restarts. See the [privacy notice](privacy.md).
- **Exact-host consistency:** wildcard, quote, percent-encoded, underscore, whitespace and other non-DNS hostnames are rejected consistently in Chrome and Node and across rule packs, site allowlists and exact-host rules; uppercase/IDN hosts normalize. Existing invalid saved settings must be corrected as noted above.
- **Agent permission and sender boundaries:** provider permission is rechecked after budget reservation before dispatch; denial/error releases reservation/attempt counts and sends nothing. Recommendations accept only the real action-popup sender, rejecting `popup.html` loaded as an ordinary tab.
- **Recovery and focus:** transient snapshot-capture failures clear the stale warning on unchanged or changed successful recovery, including delayed failure-write ordering. Model preview focus moves to **Send** when ready, returns to the invoking **Preview**/**Complete** control after Cancel/blocked/unavailable states, and is not stolen by vault lock.
- **Visible popup width:** visible Chrome 159 measured a stable 350 px popup with expanded agent content; the earlier headless-only 380 px expansion was not reproduced and no CSS change was made.
- **Packaging and guard:** `.gitattributes` keeps shipped text at LF; source archive selection includes `.gitattributes`; the idle guard honors forms and ARIA textbox/combobox roles. The deterministic `dist` byte ceiling is enforced in `npm test` through a shared budget module.

### Earlier 0.13.0 Open Beta highlights carried forward

The 0.13.0 Open Beta introduced local spelling improvements (two-edit suggestions, the accent shortcut `Ctrl+Shift+Period`, undo-driven learning), inline text completions with preview, manual/automatic API consent and budgets, editable site presets and site context, a six-language Slash/U! interface, a redesigned popup and settings layout, and the vault/session/dictionary protection flow. It also made automatic API requests opt-in on upgrade from 0.12.0; automatic-send consent remains off by default and is cleared by model-setting changes.

## Try the 1.0.0 features

- **Candidate lists:** open Settings → typing, enable **Offer replacement options**, type a word with a mistake, press Space and use arrows/**Tab**/**Esc**/**Ctrl+Z**. Both the setting and the local context table stay offline.
- **Rule packs:** unlock the vault, open model settings, choose a valid `umb.site-rules` JSON file under **Site rule pack**, review the preview and click **Apply to site rules**, then **Save model**. Use **Download site rules** to export your custom rules only.
- **Cleanup suggestion:** open the pinned UMB popup, review the idle-tab count and click **Discard idle tabs** if you want to unload them now. Leave automatic discard off if you prefer manual control.
- **One-step agent:** unlock the vault, configure a provider and allow the active site, open **Agent · one step**, enter a request such as “Open example.org”, preview, send, review the plan and press Run. Start with manual mode and fictional tabs; closing tabs cannot be undone.
- **Optional Windows storage.** Extract the matching host package and follow the [PowerShell 7 instructions](install.md#optional-windows-storage). We tested installation, reinstallation, DPAPI communication and removal with Native Messaging permission already granted.
- **Backup and recovery:** export an encrypted `.umb` backup with a separate password and keep the recovery key separately before updates or removal. Restore is offered only in a profile with no configured vault; see [backup and recovery](backup.md).

## Install and update

- **Archives:** `umb-1.0.0-extension.zip`, `umb-1.0.0-windows-x64.zip`, `umb-1.0.0-source.zip` and `SHA256SUMS.txt`. Packages are unsigned GitHub-distributed archives; Chrome Web Store distribution is deferred. Verify each archive with `SHA256SUMS.txt` using a trusted copy of the checksum list.
- **Install:** extract the extension archive into a permanent empty folder, enable **Developer mode** in `chrome://extensions`, choose **Load unpacked** and select the folder containing `manifest.json`. Review the [privacy notice](privacy.md) and try the offline demo in Quick start. The Windows companion is optional and requires PowerShell 7; see [installation](install.md#optional-windows-storage).
- **Update from 0.13.0:** export an encrypted vault backup with a separate backup password, keep the recovery key and optionally export settings JSON. Close open UMB screens, replace files in the **same folder**, reload UMB in `chrome://extensions`, refresh affected pages, confirm the extension ID is unchanged and verify your dictionary and sessions. Reloading clears temporary tab exceptions. Windows companion users repeat the host install command with the same extension ID and directory. Test in a separate profile first and keep backups.
- **Backup and removal:** locked vault data is not a backup. Read [backup and recovery](backup.md) before updating or removing UMB; encrypted backups exclude model settings, site rules, keys, preferences and recovery keys.

## Documentation and known limitations

- [Installation, updates and source build](install.md) · [Backup and recovery](backup.md) · [Privacy notice](privacy.md) · [Limitations and known issues](limitations.md) · [Context table and notices](context-table.md) · [Context table input metadata](context-table-inputs.json)
- [Project README](../README.md) · [GPL-3.0-or-later licence](../LICENSE) · [Third-party notices](../NOTICE.txt) · [Tatoeba attribution](../ATTRIBUTION.md)
- Review the [known limitations](limitations.md) before upgrading, especially older Chrome session data, site rules with invalid hostnames, idle-tab checks and spelling suggestions. The guide also lists untested environments and data licences.

## Feedback

Report bugs and privacy concerns through the [project Issues tracker](https://github.com/pvnc228/unfuck-my-browser/issues) without posting private data, keys, backups or personal URLs.
