# R0 · UMB reference library

Reviewed on 19 December 2026. Living guides reflect that date. Target environment is Chrome MV3 on Windows. No minimum version is guaranteed. [Findings and tests](findings.md) · [Code and runs](alternatives.md).

<a id="scope"></a>
## Shared constraints

- Google, [Quality Guidelines → Single Purpose](https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines) and [Use of Permissions](https://developer.chrome.com/docs/webstore/program-policies/permissions). Unrelated standalone features and speculative permissions risk rejection. Compare the purpose, consent screen and actual manifest before choosing packaging.
- Google, [User Data FAQ, questions 13 onward](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) and [Declare permissions, optional permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions). History access must support a visible feature. Test permission denial separately from disabling a UMB setting.
- Google, [Content scripts, Work in isolated worlds](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) and [Messaging, Security considerations](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). Variables are isolated but the DOM is shared. Untrusted messages must never select privileged operations through arbitrary URLs.

<a id="p0"></a>
## P0 · Startup

- Google, [Service worker lifecycle, Idle and shutdown](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle). Workers typically stop after 30 seconds idle. Globals disappear. Register [listeners](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events) before asynchronous initialization.
- Google, [CSP, Extension Pages Policy](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy) and [Remote hosted code, What is RHC](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code). Package JS and WASM locally and allow wasm-unsafe-eval in the extension page policy. Remote WASM also counts as executable code.
- wasm-bindgen, [Without a Bundler, --target web](https://rustwasm.github.io/docs/wasm-bindgen/examples/without-a-bundler.html). The generator produces an ES module with explicit asynchronous loading. A page example does not prove worker support. Test the actual CLI and TypeScript versions.

<a id="p0-run"></a>
### P0.R · 19.12.2026

[Static worker imports](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/basics), [action and popup](https://developer.chrome.com/docs/extensions/reference/api/action), [options_page](https://developer.chrome.com/docs/extensions/develop/ui/options-page) and [asynchronous sendResponse](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). These screens and internal messages need no manifest permissions. The module worker statically imports JS. A listener returning true starts loading the local binary asynchronously. CSP restricts other resources to the extension origin. Test the generated glue in Chrome, including disconnection and a missing file.

[Rust str](https://doc.rust-lang.org/std/primitive.str.html#method.chars) can count Unicode scalar values without allocating a string. 👋 is one scalar and two UTF-16 code units. This diagnostic count cannot locate the caret. For the [termination test](#p10), observe target disappearance via CDP Target.getTargets and an increase in performance.timeOrigin. Combine network blocking in a temporary profile with Chrome NetLog and a local WASM request check. DNS blocking alone misses connection attempts.

Experiment on 19 December 2026 with Chrome 159 and Chrome for Testing 156. ServiceWorker.stopWorker can leave the same target ID on restart. Check target absence before the request and a new start time afterwards. NetLog alone missed local events. Enable Network.requestWillBeSent on pages and the worker and verify the packaged WASM request. In wasm-bindgen 0.2.130, `__wbg_init` caches the Promise and clears it on failure. The worker needs no second cache. [Procedure and limitations](../../plans/P0-foundation.md#results).

<a id="p1"></a>
## P1 · Tabs

- Google, [system.memory, MemoryInfo.capacity](https://developer.chrome.com/docs/extensions/reference/api/system/memory). The system.memory permission exposes physical memory in bytes. Capacity alone cannot determine a safe discard interval.

- Google, [alarms.create, Device sleep](https://developer.chrome.com/docs/extensions/reference/api/alarms/) and [Chrome 120 change history](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle#chrome-120). Older 30-second guidance reflects a previous limit. Current documentation lists a one-second minimum and permits arbitrary delays. Missed cycles do not replay individually after sleep. The exact version that changed the minimum remains unknown.
- Google, [tabs, Tab and discard](https://developer.chrome.com/docs/extensions/reference/api/tabs/). lastAccessed (Chrome 121+) tracks activation and audible indicates recent audio. Discarded tabs reload. Neither field reveals form state.
- rNeomy, [regression #248](https://github.com/rNeomy/auto-tab-discard/issues/248). A reported Firefox freeze during bulk discards suggests a stress test. Measure Chrome separately.

<a id="p2"></a>
## P2 · Editing

- W3C, [Input Events Level 2, Events during IME composition](https://www.w3.org/TR/input-events-2/), working draft. MDN, [beforeinput, Note](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforeinput_event). Some changes cannot be canceled during beforeinput. Recheck the actual value after composition.
- MDN, [setRangeText, selectionMode](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/setRangeText) and [KeyboardEvent.code, physical key](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code). Set the selection explicitly after insertion. Physical keys reveal neither the layout nor the origin of pasted text.
- Unicode Consortium, [UAX 29, §§3–4](https://www.unicode.org/reports/tr29/). Grapheme and word boundaries differ. Test JS/Rust offset conversions with combining marks, emoji and apostrophes. [Six dictionaries and licenses](alternatives.md#dict).

<a id="p3"></a>
## P3 · Recovery

Google, [windows, populate](https://developer.chrome.com/docs/extensions/reference/api/windows) for tabs by window, [sessions, MAX_SESSION_RESULTS, getRecentlyClosed and restore](https://developer.chrome.com/docs/extensions/reference/api/sessions/) and [lifecycle, Profile startup](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle). The bounded list of closed items cannot reconstruct open windows. onStartup gives no documented restoration completion signal. [Startup order example](alternatives.md#tsm).

<a id="p4"></a>
## P4 · Keys and trust

- Google, [Native Messaging, host location / protocol](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). Windows requires registering the manifest path, an exact allowed_origins entry, a UTF-8 byte length before JSON and protocol-only stdout. Host replies are limited to 1 MB.
- Microsoft, [CryptProtectData, Remarks and dwFlags](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata). Defaults depend on user and machine. LOCAL_MACHINE extends access to other machine users. DPAPI does not isolate processes under the same user.
- libsodium, [Sealed boxes, Purpose](https://libsodium.gitbook.io/doc/public-key_cryptography/sealed_boxes). A public key suffices for writing and the sender is anonymous. This demonstrates feasibility. Implementation choice and snapshot trust remain open.
- OWASP, [Password Storage Cheat Sheet, Argon2id](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Memory and time control guessing cost. Password guidance specifies neither a vault format nor WASM parameters. Measure and review.

<a id="p5"></a>
## P5 · Dictionary quality

Peter Norvig, [How to Write a Spelling Corrector, Probability theory / Evaluation](https://www.norvig.com/spell-correct.html). Candidate frequency and error probability are distinct signals. An English example cannot calibrate confidence for six languages. [nspell, personal](alternatives.md#dict) demonstrates exceptions without learning.

<a id="p6"></a>
## P6 · Data channels

- Google, [Network requests, host permissions](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests). Check separate API origin permission for worker requests. Access to the typing site does not cover it.
- OpenAI, [Chat Completions, messages and stream_options](https://platform.openai.com/docs/api-reference/chat/create). Anthropic, [Messages, system and usage](https://platform.claude.com/docs/en/api/messages/create). Google, [Gemini generateContent, contents and usageMetadata](https://ai.google.dev/api/generate-content). Roles, system instructions and token reports differ. Test separate fixtures. Third-party compatibility remains unverified.
- Ollama, [POST /api/chat, stream and response](https://docs.ollama.com/api/chat), ggml-org, [llama-server, OpenAI-compatible endpoints](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md). Local servers also receive text. Check the address, redirects, extension Origin and connection refusal for specific builds.
- Google, [Prompt API, Detect capabilities / Download](https://developer.chrome.com/docs/ai/prompt-api). Check availability for the requested languages before session creation. The model may require a download. Availability in all six languages remains unconfirmed.
- [Context selection review](alternatives.md#suggest) and [trust boundary](#scope). Neither source guarantees complete secret detection. Run local negative tests before reading and before sending.

<a id="p7"></a>
## P7 · Suggestions

W3C WAI, [WCAG 2.2, 2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html). Keyboard users must be able to leave the editor. [GhostTyper](alternatives.md#ghost) illustrates key handling. [Input events](#p2) explain why keydown alone is insufficient.

<a id="p8"></a>
## P8 · Costs

[P6 contracts](#p6), particularly OpenAI stream_options.include_usage, Anthropic usage.cache_read_input_tokens, Gemini usageMetadata, Ollama prompt_eval_count and eval_count. Interrupted streams can lose final totals. Token counts alone give no price. No shared live pricing API or universal latency threshold was established.

<a id="p9"></a>
## P9 · UI and portability

Google, [i18n, getUILanguage and getMessage](https://developer.chrome.com/docs/extensions/reference/api/i18n), [storage, sync, setAccessLevel and quotas](https://developer.chrome.com/docs/extensions/reference/api/storage/). Chrome’s language is independent of UMB’s selection. Sync allows 102400 bytes total and 8192 per item including the key and JSON. Semantic conflicts need an explicit policy. [Keyboard check](#p7).

<a id="p10"></a>
## P10 · Testing

Google, [Test service worker termination, Puppeteer worker.close](https://developer.chrome.com/docs/extensions/how-to/test/test-serviceworker-termination-with-puppeteer) and [End-to-end testing](https://developer.chrome.com/docs/extensions/how-to/test/end-to-end-testing). Playwright, [Chrome extensions, persistent context](https://playwright.dev/docs/chrome-extensions). Branded Chrome restricts flag-based extension loading. Supplement unpacked tests in Chrome for Testing with chrome://extensions in a separate regular Chrome profile.

<a id="p11"></a>
## P11 · Delivery

Rust Project, [Cargo Book, cargo build --locked](https://doc.rust-lang.org/cargo/commands/cargo-build.html). The lockfile fixes dependency resolution while tool versions and archive timestamps can vary. GitHub Choose a License, [GPLv3, §§4–6 and 14](https://choosealicense.com/licenses/gpl-3.0/). Match binaries to source, retain notices and explicitly decide whether later license versions apply. Recheck [store policies](#scope) before submission.

<a id="later"></a>
## After the MVP

Google, [debugger, attach and targets](https://developer.chrome.com/docs/extensions/reference/api/debugger), [partial action scenario](alternatives.md#nano), [history by domain](alternatives.md#home). Tab control and history access require separate privileges. Keep both optional for this MVP.

<a id="p1-probe"></a>
### P1.R · 19 December 2026

[Static content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) run in an isolated world on matching documents. Start at document_start so edits before the first alarm count. [visibilitychange](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) includes switching tabs and minimizing windows. Measure the continuous hidden interval in the document and independently require an inactive tab. Neither signal proves absence of unsaved application state. [Storage areas](https://developer.chrome.com/docs/extensions/reference/api/storage) distinguish session memory (cleared on restart, reload, update or disable) from persistent local preferences. [Per-tab badge](https://developer.chrome.com/docs/extensions/reference/api/action#method-setBadgeText) can warn without injecting UI or requesting notifications. Verify on installed Chrome with synthetic pages. Documentation alone cannot establish event coverage or discard success.

Google [chrome.dom.openOrClosedShadowRoot](https://developer.chrome.com/docs/extensions/reference/api/dom#method-openOrClosedShadowRoot), reviewed 19 December 2026. A light DOM selector cannot rule out a closed shadow editor. The API identifies shadow hosts even for closed roots. Skip the document on finding one, without inspecting the subtree. Test a closed root with a synthetic textarea and a plain page as control. This can exclude unrelated components.

<a id="p3-store"></a>
### P3 storage, 19 December 2026

[IndexedDB transaction lifecycle](https://www.w3.org/TR/IndexedDB-3/#transaction-lifecycle) specifies atomic commit and rollback. Wait for transaction completion before opening a window. [Chrome storage.session](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session) resets on restart and extension reload. Conservatively treat both as a new launch. Neither mechanism coordinates Chrome window creation with disk writes. See the [startup probe](alternatives.md#p3-run).

<a id="p4-platform"></a>
### P4.R · Platform primitives, 19 December 2026

[Web Crypto](https://www.w3.org/TR/WebCryptoAPI/) defines RSA-OAEP, AES-GCM with additional authenticated data, HMAC, PBKDF2 and structured cloning of CryptoKey. Use Chrome's implementation and fresh random 96-bit GCM IVs. [OWASP PBKDF2 guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2) gives 600,000 iterations for SHA-256. This CPU-only alternative to Argon2id avoids another WASM dependency and has weaker resistance to parallel guessing. Require long independent passphrases. [Chrome session storage](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session) is memory backed and restricted to trusted contexts by default. [Idle](https://developer.chrome.com/docs/extensions/reference/api/idle) reports locked and idle states and allows querying the current state. Neither guarantees notification during suspension. Check on access too.

<a id="p8-cache"></a>
### P8 · Cache reads

Checked 20 December 2026. [OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching) and [Gemini](https://ai.google.dev/api/generate-content) include cache hits in the prompt total. [Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) reports ordinary input and hits separately. The [OpenRouter probe](alternatives.md#p8-probe) also returned input_cache_read of 0.00000001 USD per token. No live billing check.

<a id="p9-locks"></a>
### P9 · Concurrent writes, 20 December 2026

[Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) serialize cooperating same-origin contexts until the callback promise settles. Use one exclusive lock across popup and options for preference writes and revalidation. Chrome Sync on other devices does not share the lock. A change delivered after the final read can still win or be overwritten. Test two competing confirmations and actual extension pages.

<a id="p11-check"></a>
## P11 · Candidate review on 20 December 2026

Google's [upload preparation](https://developer.chrome.com/docs/webstore/prepare) requires a root manifest. [Listing images](https://developer.chrome.com/docs/webstore/images) specify a padded 128 px icon, a 440 × 280 tile and a screenshot at 1280 × 800 or 640 × 400. [Program policies](https://developer.chrome.com/docs/webstore/program-policies/policies) require an accessible privacy policy, disclosures and a narrow purpose. Independent tab and typing workflows remain a review risk. No dashboard or approval checked.

[GPLv3 §§6 and 14](https://choosealicense.com/licenses/gpl-3.0/) inform delivery of corresponding source alongside binaries and the author's version choice. Local cargo metadata --locked --offline on Rust 1.97.1 found 27 registry packages including Spellbook (MPL-2.0), foldhash (Zlib) and unicode-ident (additional Unicode terms). Inspect actual files as well as SPDX expressions. The [six dictionaries](alternatives.md#dict) include version-specific GPL terms. Preserve their own notices and unmodified data separately from UMB's grant.

<a id="p11-actions"></a>
## P11 · GitHub delivery on 20 December 2026

[GitHub CLI release creation](https://cli.github.com/manual/gh_release_create) supports uploading assets with an existing tag, --verify-tag, --prerelease and --latest=false. Confirmed flags with gh release create --help. [GitHub Actions security guidance](https://docs.github.com/en/actions/reference/security/secure-use) supports pinning actions and minimizing token privileges. Checked repository Actions access, upstream action commit IDs and the wasm-bindgen 0.2.130 Windows archive digest through the GitHub API. Verify the run, tag, public assets and downloaded files separately.
