# R0 · Alternatives and hypothesis testing

19 December 2026. Reviewed public HEAD snapshots from git clone --depth 1. Links pin full SHAs. Key permissions appear here, with complete lists linked. Data flows come from code inspection. Risks are implications for UMB. License checks cover the cited file only. Reuse rights for code and dependencies remain unverified. No third-party implementation was incorporated.

<a id="open"></a>
## OpenBrowse · 9c1bec9d

[MIT](https://github.com/openbrowse-ai/openbrowse/blob/9c1bec9d9278969c1fc15f244711fa7e0a415b7a/LICENSE) · [Permissions](https://github.com/openbrowse-ai/openbrowse/blob/9c1bec9d9278969c1fc15f244711fa7e0a415b7a/apps/extension/wxt.config.ts#L123). All sites, debugger, history, sessions, offscreen, unlimitedStorage. The [local provider](https://github.com/openbrowse-ai/openbrowse/blob/9c1bec9d9278969c1fc15f244711fa7e0a415b7a/apps/extension/src/registry/providers/__bridge__/local-model-sw-adapter.ts) sends worker requests to an offscreen document over a port with a separate cancellation message. [CDP capture](https://github.com/openbrowse-ai/openbrowse/blob/9c1bec9d9278969c1fc15f244711fa7e0a415b7a/apps/extension/src/lib/agent/cdp-capture.ts) supports agent tasks. Consider cancellation by ID for UMB. Test port loss and avoid debugger permission for typing. A configuration comment reports local storage loss under space pressure. We did not reproduce it.

Source review only. The WXT configuration requires a separate build with dependencies. R0 did not run third-party build scripts.

<a id="ghost"></a>
## GhostTyper · bdc6d09f

[MIT](https://github.com/chirag127/ghosttyper-bs-ext/blob/bdc6d09f8531be750a2fd9a747eb50d5df5ca240/LICENSE) · [Permissions](https://github.com/chirag127/ghosttyper-bs-ext/blob/bdc6d09f8531be750a2fd9a747eb50d5df5ca240/extension/manifest.json). storage, activeTab, scripting, all sites. [Rendering](https://github.com/chirag127/ghosttyper-bs-ext/blob/bdc6d09f8531be750a2fd9a747eb50d5df5ca240/extension/js/content.js#L200) splits text at the caret, handles Tab and an arrow key and adds a span for contenteditable. The [worker](https://github.com/chirag127/ghosttyper-bs-ext/blob/bdc6d09f8531be750a2fd9a747eb50d5df5ca240/extension/js/background.js#L85) checks a 64-entry prefix cache before reading settings and calls the [provider](https://github.com/chirag127/ghosttyper-bs-ext/blob/bdc6d09f8531be750a2fd9a747eb50d5df5ca240/extension/js/ai-providers.js#L75) on misses. Switching providers resets error counters. The same text could reuse a suggestion in another context. Test identical strings across sites and check saved DOM for helper text.

Observed background.js. Real response acceptance and cache hits remain untested.

<a id="suggest"></a>
## SuggestPilot · 91fc3d38

[MIT](https://github.com/Shantanugupta43/SuggestPilot/blob/91fc3d380dbeee178de5896c0a52b15f108f3296/LICENSE) · [Permissions](https://github.com/Shantanugupta43/SuggestPilot/blob/91fc3d380dbeee178de5896c0a52b15f108f3296/manifest.json). tabs, history, storage, activeTab, HTTP(S). The [collector](https://github.com/Shantanugupta43/SuggestPilot/blob/91fc3d380dbeee178de5896c0a52b15f108f3296/src/services/context-collector.js#L125) accesses history. The [worker](https://github.com/Shantanugupta43/SuggestPilot/blob/91fc3d380dbeee178de5896c0a52b15f108f3296/src/background/service-worker.js#L100) receives full context before this handler’s isSensitiveInput check. [Groq](https://github.com/Shantanugupta43/SuggestPilot/blob/91fc3d380dbeee178de5896c0a52b15f108f3296/src/services/groq-service.js#L15) may use local candidates or build a request. Excessive reading remains possible even without transmission. Count field reads before context assembly.

Observed service-worker.js. Actual request contents were not measured.

<a id="autocomplete"></a>
## Autocomplete AI · f8749905

[MIT according to LICENSE](https://github.com/coderpr0grammer/autocomplete-ai/blob/f8749905825cbd886c94afa027679753afeea490/LICENSE) · [Permissions](https://github.com/coderpr0grammer/autocomplete-ai/blob/f8749905825cbd886c94afa027679753afeea490/manifest.json). activeTab and storage, content script on all URLs. [Handlers](https://github.com/coderpr0grammer/autocomplete-ai/blob/f8749905825cbd886c94afa027679753afeea490/content.js#L108) retrieve shared information from sync and match field labels. The [request](https://github.com/coderpr0grammer/autocomplete-ai/blob/f8749905825cbd886c94afa027679753afeea490/content.js#L168) reads endpoint and key from process.env directly in extension code loaded as a content script. Check available labels. Never embed keys in builds.

Typing produced two instances of `ReferenceError: process is not defined` in getSuggestions. Tested a raw checkout. Other builds remain unverified.

<a id="home"></a>
## AI Homepage · dfb81920

[MIT](https://github.com/ThariqS/ai-newtab/blob/dfb819206aaa806e42578efaa9d42be518d48c71/LICENSE) · [Permissions](https://github.com/ThariqS/ai-newtab/blob/dfb819206aaa806e42578efaa9d42be518d48c71/apps/extension/wxt.config.ts#L9). history, tabs, scripting, webRequest and all sites. [Reads](https://github.com/ThariqS/ai-newtab/blob/dfb819206aaa806e42578efaa9d42be518d48c71/apps/extension/lib/history.ts#L12) up to 10,000 entries grouped by domain. The [orchestrator](https://github.com/ThariqS/ai-newtab/blob/dfb819206aaa806e42578efaa9d42be518d48c71/packages/agent-core/orchestrator.ts#L320) filters denied sites and adjusts the count before summarization. Test aggregate leakage. Reading has already occurred at that point. The MVP does not require this access.

Source review only. The WXT configuration requires a separate build with dependencies. R0 did not run third-party build scripts.

<a id="side"></a>
## OpenSidekick · 6f11eeea

[MIT](https://github.com/esterhuizen/opensidekick/blob/6f11eeea677864a0ef6c0852de77c26a3ad337e9/LICENSE) · [Permissions](https://github.com/esterhuizen/opensidekick/blob/6f11eeea677864a0ef6c0852de77c26a3ad337e9/manifest.json). sidePanel, scripting, debugger, tabs and all sites. [Tools](https://github.com/esterhuizen/opensidekick/blob/6f11eeea677864a0ef6c0852de77c26a3ad337e9/src/background/tools.js#L604) can issue credentialed requests. [Settings](https://github.com/esterhuizen/opensidekick/blob/6f11eeea677864a0ef6c0852de77c26a3ad337e9/src/common/constants.js) include Ollama on localhost. [Providers](https://github.com/esterhuizen/opensidekick/blob/6f11eeea677864a0ef6c0852de77c26a3ad337e9/src/background/providers.js#L55) list models and test generation separately. Distinguish server availability from successful completion. Never forward arbitrary DOM addresses to background fetch.

Observed service-worker.js. No local server or tab control was exercised.

<a id="nano"></a>
## Nanobrowser · 09ffdf47

[Apache-2.0](https://github.com/nanobrowser/nanobrowser/blob/09ffdf47e53b1f2b35ccc815fbc83c56f266965f/LICENSE) · [Permissions](https://github.com/nanobrowser/nanobrowser/blob/09ffdf47e53b1f2b35ccc815fbc83c56f266965f/src/ui/manifest-permissions.ts#L9). debugger, tabs, scripting, webNavigation, [all sites](https://github.com/nanobrowser/nanobrowser/blob/09ffdf47e53b1f2b35ccc815fbc83c56f266965f/wxt.config.ts#L28). Some permissions are optional in regular builds. A [CDP command](https://github.com/nanobrowser/nanobrowser/blob/09ffdf47e53b1f2b35ccc815fbc83c56f266965f/src/browser-control/host/cdp-session.ts#L41) targets tabId and sessionId. Disconnection may leave the outcome unknown. A [test](https://github.com/nanobrowser/nanobrowser/blob/09ffdf47e53b1f2b35ccc815fbc83c56f266965f/src/background/scenarios/page-changes-midway.ts#L237) covers partially entered text. Recheck the editor after failure and avoid duplicate insertion.

Source review only. The WXT configuration requires a separate build with dependencies. R0 did not run third-party build scripts.

<a id="wa"></a>
## WhatsApp Autocomplete AI · 0f8d4c23

[MIT in README, no standalone LICENSE](https://github.com/mehul-v0/Whatsapp-Autocomplete-AI/blob/0f8d4c236c38bd6bdff726cc4b285e9a9227cb8d/README.md#license) · [Permissions](https://github.com/mehul-v0/Whatsapp-Autocomplete-AI/blob/0f8d4c236c38bd6bdff726cc4b285e9a9227cb8d/manifest.json). storage, activeTab, web.whatsapp.com. [Message collection](https://github.com/mehul-v0/Whatsapp-Autocomplete-AI/blob/0f8d4c236c38bd6bdff726cc4b285e9a9227cb8d/js/content.js#L85) tries selectors up to document-wide role=row, takes recent entries and checks the English “You” in one branch. The [service](https://github.com/mehul-v0/Whatsapp-Autocomplete-AI/blob/0f8d4c236c38bd6bdff726cc4b285e9a9227cb8d/js/services/aiService.js#L77) sends a Chat Completions request. Localized UI or split panels can make provenance ambiguous. Test switching conversations before replies and withholding unnecessary context.

Observed background.js. The test domain fell outside matches, so conversation code stayed inactive. No real account was used.

<a id="discard"></a>
## Auto Tab Discard · 5ea6579a

[MPL-2.0](https://github.com/rNeomy/auto-tab-discard/blob/5ea6579a6aa16b8ed7246052d4ca4cc179716bc0/LICENSE) · [Permissions](https://github.com/rNeomy/auto-tab-discard/blob/5ea6579a6aa16b8ed7246052d4ca4cc179716bc0/v3/manifest.json). idle, alarms, scripting, storage, all sites, optional tabGroups. The [queue](https://github.com/rNeomy/auto-tab-discard/blob/5ea6579a6aa16b8ed7246052d4ca4cc179716bc0/v3/worker/core/discard.mjs#L7) excludes active and discarded tabs, temporarily marks IDs and calls tabs.discard while suppressing Promise errors. Recheck signals immediately before acting and verify the discard afterwards. [Why limit the queue](sources.md#p1).

Observed core.mjs. Idle threshold and actual discarding remain untested.

<a id="tsm"></a>
## Tab Session Manager · 113b272d

[MPL-2.0](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/LICENSE) · [Permissions](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/manifest.json). tabs, unlimitedStorage, downloads, identity, offscreen, alarms. [Startup](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/background/background.js#L58) initializes exit saving, selects an opening scenario and enables autosave. The save handler calls saveSession. Separate the previous UMB snapshot from the first empty window and test concurrent Chrome recovery.

Observed background.js target. Unbundled npm imports leave handler registration unconfirmed. Crash and recovery were not reproduced.

<a id="dict"></a>
## nspell and Hunspell data · 9f57ccde

[MIT](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/license) · [Source](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/lib/index.js). JS library with no Chrome permissions. Loads aff/dic pairs into memory. [Personal entries](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/lib/personal.js) are parsed line by line and can include prohibitions. Useful as a baseline. Ranking quality and Rust/WASM loading cost remain unknown.

Ran Node 24.19.0 with is-buffer 2.0.5. The table lists package.json license declarations. Links point to version-specific license files. Check combined terms, source data and notices before distribution.

| npm package | Declared license | Test word | Result |
|---|---|---|---|
| [dictionary-ru@3.0.0](https://unpkg.com/dictionary-ru@3.0.0/license) | BSD-3-Clause | привет | true / false / true |
| [dictionary-en@4.0.0](https://unpkg.com/dictionary-en@4.0.0/license) | MIT AND BSD | hello | true / false / true |
| [dictionary-de@3.0.0](https://unpkg.com/dictionary-de@3.0.0/license) | GPL-2.0 OR GPL-3.0 | Haus | true / false / true |
| [dictionary-es@4.0.0](https://unpkg.com/dictionary-es@4.0.0/license) | GPL-3.0 OR LGPL-3.0 OR MPL-1.1 | casa | true / false / true |
| [dictionary-fr@3.0.0](https://unpkg.com/dictionary-fr@3.0.0/license) | MPL-2.0 | bonjour | true / false / true |
| [dictionary-it@2.0.0](https://unpkg.com/dictionary-it@2.0.0/license) | GPL-3.0 | ciao | loading did not finish |

In an empty directory beside the nspell clone, install the exact package versions with npm install --ignore-scripts. For each language construct an instance from both package files and call the following operations in order.

```js
const fs = require('node:fs')
const read = ext => fs.readFileSync('node_modules/dictionary-' + lang + '/index.' + ext)
const s = require('./nspell')(read('aff'), read('dic'))
console.log(s.correct(word), s.correct('umbzzq'), s.add('umbzzq').correct('umbzzq'))
```

Take lang and word from the table. The first sequential process was stopped manually after five results and about 140 cumulative CPU seconds. A separate Italian constructor run timed out after 20 seconds.

<a id="italian"></a>
### Why the Italian dictionary loads slowly

19 December 2026, same nspell SHA and Node 24.19.0. The [parser](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/lib/util/dictionary.js) passes words and flags to [add](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/lib/util/add.js). During loading, [apply](https://github.com/wooorm/nspell/blob/9f57ccdedb53f4e0b498db55474443dbbfc4bd8a/lib/util/apply.js) generates forms and recurses on compatible rule pairs of different types. All keys remain in data. Line 51 of [index.dic](https://unpkg.com/dictionary-it@2.0.0/index.dic), abbacchiare/ALKhlTXI, alone produces 8,673 keys. Restricting flags to A and T yields 1,178 keys, individually 38 and 31 including the stem. Without combinations, 68 remain. See [index.aff](https://unpkg.com/dictionary-it@2.0.0/index.aff), SFX A Y 81 and PFX T Y 148.

Two runs used the first 1,000 physical lines after the header, including comments. Original rules produced 1,616,952 keys in 1.35–1.93 s. For diagnosis only, replacing Y with N in PFX headers in memory yielded 78,507 keys in 48–49 ms. A separate full dic run without flags yielded 95,406 keys in 82 ms. Eager combination generation dominates. Full completion time and peak memory remain unmeasured. Disabling rules changes spelling results.

Reuse read from the example above with lang = 'it'. Time construction separately from key enumeration.

```js
const aff = read('aff').toString()
const lines = read('dic').toString().split('\n')
const dic = [1000, ...lines.slice(1, 1001)].join('\n') + '\n'
for (const rules of [aff, aff.replace(/^PFX (.) Y (\d+)$/gm, 'PFX $1 N $2')]) {
  const start = performance.now()
  const dict = require('./nspell')(rules, dic)
  console.log(performance.now() - start, Object.keys(dict.data).length)
}
```

<a id="probe"></a>
## Reproducing browser probes

Windows, Python 3.13, Playwright 1.64.1, headless. No accounts or keys. Each run used a temporary user_data_dir. Flags --disable-background-networking and --host-resolver-rules=MAP * ~NOTFOUND restrict networking without auditing outgoing traffic.

1. For the seven projects with manifest.json above, pass its directory to --disable-extensions-except and --load-extension. Use launch_persistent_context with channel=chromium, Chrome for Testing 156.0.8078.4. Use context.route to serve only `<textarea></textarea><button>ok</button>` at https://example.test/ and abort other intercepted requests.
2. Record page console errors, type synthetic sample using press_sequentially, wait 1450 ms and press Tab. Inspect document.activeElement.tagName and context.service_workers. All seven runs focused BUTTON. Only Autocomplete AI produced page console errors. Target presence alone cannot establish worker functionality. A control without suggestions cannot verify acceptance.

<a id="undo"></a>
### Undoing corrections with Ctrl+Z

1. Separately, in installed Chrome 159.0.8154.108, channel=chrome, without extensions, use set_content with `<input id="a"><button id="b">ok</button>`. Type abc using press_sequentially. Count input events and run `a.setRangeText("XYZ",1,2,"end")`. Observed aXYZc, selectionStart 4 and zero events. Control+z left aXYZc intact. Tab focused button b. Repeating in textarea gave the same undo result.
2. In fresh input, textarea and simple contenteditable div elements, type abc and select b via setSelectionRange(1,2) or getSelection().setBaseAndExtent with matching text node offsets. Run document.execCommand('insertText', false, 'XYZ'), then Control+z. All three produced aXYZc → abc with insertText and historyUndo events. [MDN, Document.execCommand, Note](https://developer.mozilla.org/en-US/docs/Web/API/Document/execCommand) describes history preservation and deprecation. IME, controlled fields and complex editors remain untested.

<a id="p2-probe"></a>
### P2.R · 19 December 2026

In an isolated Cargo release binary (Rust 1.97.1) with [Spellbook 0.4.2](https://docs.rs/crate/spellbook/0.4.2/source/README.md) (MPL-2.0, alpha), read the [six pinned packages](#dict) as UTF-8. For en, ru, de, es, it, fr in order, keep each Dictionary::new(aff, dic) alive, check the table word and append zzx for the negative. All six returned true then false. Construction including reads took 16, 54, 23, 21, 25 and 27 ms. Sampling PeakWorkingSet64 every 5 ms observed 43,405,312 bytes. Unlike [eager expansion](#italian), full Italian loaded promptly. This is one native process sample, neither a WASM bound nor a measure of suggestion quality. Recheck real packaged dictionaries, combined affixes and WASM allocation in integration.

Extended the [undo probe](#undo) in installed Chrome 159.0.8154.108 with Playwright. Type “helo ” after an initial bold a in a contenteditable div, or into an empty textarea or input whose oninput assigns its value back. Select the five new characters and insert “hello ” via execCommand. One Ctrl+Z restored original text in all three but selected the original range (1–6 or 0–5). Chrome used NBSP at the rich text boundary. Collapse only a matching undo selection. This fixture does not establish compatibility with arbitrary frameworks.

<a id="p2-headless"></a>
### Unattended extension tests · 19 December 2026

The original installed Chrome path opened a Windows folder picker and attempted to confirm it through pywin32. In a separate temporary profile on installed Chrome 159.0.8154.108, launch headless with Playwright's debugging pipe and --enable-unsafe-extension-debugging. Send Extensions.loadUnpacked with the absolute path of a disposable dist copy on the browser CDP session. The response contained an extension ID and the worker started. No native picker opened. The first run timed out waiting for the popup to disappear after opening options. Explicit window.close followed by bringing the options page to the front preserved the popup checks and passed the full P0–P2 suite. This checks explicit closure, not automatic focus-loss dismissal. Keep the debugging switch confined to the isolated test process. No change to production permissions or the regular profile. Reproduce with python tests/chrome.py after building.

<a id="p3-run"></a>
## P3 · Startup probe, 19 December 2026

Installed Chrome 159.0.8154.108, headless Playwright, temporary persistent profile, disposable unpacked extension as in [P2](#p2-headless). Route https://umb.invalid/{a,b,c} locally. Create windows [a,b] and [a,c] via windows.create, pin each first tab and allow Chrome two seconds to save. Relaunch the same profile with --restore-last-session, --hide-crash-restore-bubble and no about:blank argument. Query windows.getAll with populate from options. After context.close both windows and pins returned. After terminating the isolated browser PID from SystemInfo.getProcessInfo the same switches produced only a new tab plus our options page. A subsequent launch without the switches after killing the clean-restore run showed both pins grouped in one window. Flags alone do not prove recovery. No interactive crash prompt tested. Browser.crash stalled the first automation client, so use process termination with a disconnect deadline. See tests/sessions.py for the regression scenarios.

A populated read can become obsolete immediately. Require a reviewed plan, recheck before opening one window and stop on changes. Preserve an unresolved operation across restarts. A local transaction can publish a complete snapshot or abort without exposing partial records. Test by aborting after a successful put and before commit. This does not establish disk durability under power failure.

<a id="p4-design"></a>
## P4 · Preimplementation review, 19 December 2026

The P3 transaction can commit ciphertext, a locked queue and its integrity tag together. A root-only check of the public key would discover substitution too late for locked writes. Keep a separate nonextractable local HMAC CryptoKey in IndexedDB and check the whole envelope before every use, including writes. Bind the public key to the root too. This detects partial edits and replay of individual records. It cannot stop replacement of all profile state including the local trust anchor or coherent rollback. Preserve the last snapshot at a launch boundary even across locked queue rotation. Keep prior pending operations inside encrypted history. Test substitution, replay, multiple launches, bounded retention, aborted transactions and recovery after termination. See [platform review](sources.md#p4-platform).

<a id="p5-probe"></a>
## P5 · Frequency and intent

19 December 2026, Node 24.19.0, P4 fe2d80d. Initialize dist/generated/umb_wasm.js from its sibling WASM and load en, ru, de, es, it, fr as in tests/typing.test.mjs. Lexicon.known returned false for helllo, спосибо, Fensetr, maañna, ciaao and bnojour. Correct returned hello, спасибо, Fenster, mañana, ciao and bonjour. Qorvani and Кварлун were unknown without a replacement. A signal based only on ten occurrences is identical for a fictional name and a typo. In Node, (Math.min(n,4)+3*Math.min(u,2))/10 gave 0.4 for ten occurrences, 0.7 with one undo and 0.8 for two occurrences with two undos. A threshold of 0.8 requires two distinct reversals. These are policy examples, without statistical calibration. Use separate examples for acceptance. See [native undo](#undo).

<a id="p6-boundary"></a>
## P6 · Request boundary, 19 December 2026

[Provider contracts](sources.md#p6) describe different envelopes. [Chrome networking](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) distinguishes extension requests from content-script fetch and warns against relaying arbitrary URLs. [Optional origins](https://developer.chrome.com/docs/extensions/reference/api/permissions#method-request) require a user gesture. Match patterns do not constrain the API path. Constrain it in code, check the grant before each call and use [redirect error](https://developer.mozilla.org/en-US/docs/Web/API/Request/redirect) to prevent a second destination. [Prompt API limitations](https://developer.chrome.com/docs/ai/prompt-api#permissions_policy) exclude workers. Use a trusted extension document for available models. No silent download or fallback.

Inspection of P5 found the pre-read gate in typing.ts tied to typing mode and document focus. A popup takes focus. Keep active-element, visibility and metadata checks for an explicit popup read, independent of local correction mode. The vault queue serializes writes but a lock invalidates tickets immediately. Seal model credentials and policy together. Test negative reads, changed document and settings, captured bytes and redirects with synthetic input. These are design predictions pending browser checks.

For the bounded draft scanner, [regex-lite 0.1.9](https://docs.rs/regex-lite/0.1.9/regex_lite/) documents O(m × n) search and limited Unicode support. Checked the downloaded crate header. Use a single static ASCII marker search and redact the entire suffix including multiline material. Test false positives and Unicode prefixes in Rust. This trades precision for avoiding partial token and PEM disclosure.

For output limits, [Ollama Chat](https://docs.ollama.com/api/chat) accepts generation options including [num_predict](https://docs.ollama.com/modelfile#valid-parameters-and-values). [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) supports max_completion_tokens. Use these fields on the corresponding services, preserve max_tokens for compatible third-party servers and test the envelopes. A requested generation cap is not billing enforcement.

<a id="p6-popup"></a>
## P6 · Opening the correct popup, 19 December 2026

[Chrome action.openPopup](https://developer.chrome.com/docs/extensions/reference/api/action#method-openPopup) opens the calling extension's popup. [Playwright service_workers](https://playwright.dev/python/docs/api/class-browsercontext#browser-context-service-workers) covers the browser context. Its first entry is not an extension identity. [Chrome worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) also permits worker shutdown during idle periods.

Installed Chrome 159.0.8154.108 with a clean profile, minimal launch arguments and component extensions enabled. Load unpacked UMB immediately and after a four-second delay in separate runs. Check each worker URL against the loaded extension ID. Immediate load put UMB first and openPopup succeeded, including after 45 seconds idle. Delayed load put it fifth. The first worker had a different runtime ID and undefined chrome.action. Reading openPopup threw TypeError. Calling the same method from the UMB options document immediately opened the expected popup in the same focused window. Use the already verified options document for P6 tests and attach to the exact extension URL. The original failing run did not retain the worker ID or exception detail, so its precise cause cannot be proven retroactively.

Live follow-up on Chrome 159.0.8154.108 with a byte-matching copy of dist and its original manifest. Launch a disposable persistent profile with Playwright defaults removed, remote debugging pipe, headless=new, enable-gpu, enable-unsafe-extension-debugging, no-first-run and no-default-browser-check. Keep component updates enabled. Route https://umb.invalid/test locally to a textarea. Use LanguageModel.create from options with English text inputs and outputs to install the model when downloadable, destroy the preparation session and check availability again. This opt-in experiment downloaded approximately 4 GB. Never add it to the routine offline suite.

After the download the first worker belonged to another extension and UMB was second. The indexed call failed with the same TypeError. Calling openPopup from options immediately produced the exact UMB popup target. In the popup, preview replaced the fictional token suffix with [REDACTED]. Sending returned OK under the Chrome response label. After a restart, creating and destroying an English session in options before opening the popup produced BLUE and GREEN on consecutive requests for those words. No Prompt API mock or cloud provider was used. This confirms live dispatch, not model accuracy. In another run the model repeated the redaction marker instead of answering an arithmetic question.

Cold-start limitation in this headless profile: after restarting with the component already available and without creating a preparation session, BLUE reached preview after 3.7–3.9 seconds but hit the UI deadline about 60.1 seconds after preview click. Waiting six extra seconds before opening did not help. Chrome logged session start and destruction without a generated response. A same-popup retry also timed out before Send became available. This is separate from selecting the wrong worker. The cause of the cold inference stall and behavior in a visible Chrome window remain unverified. No automatic warm-up, retry, or timeout policy change.

<a id="p6-cold"></a>
## P6 · Built-in model preparation, 19 December 2026

[Popup setup](#p6-popup), [Prompt API](sources.md#p6), Chrome 159.0.8154.108, same disposable profile, extension 5d46df5, six distinct browser processes. Installed the component separately. The synthetic textarea requested the word BLUE in English. After focus we waited eight seconds in both arms, including any preparation. The prepared arm called create and destroy once on an empty session in options. No model prompt preceded confirmation. Durations in seconds from preview click, excluding launch and time on the page.

| Order | Empty session creation | Preview ready | Result at |
| --- | ---: | ---: | --- |
| Cold | none | 3.90 | deadline 60.06 |
| Prepared | 3.89 | 0.12 | BLUE 0.44 |
| Prepared | 4.66 | 0.12 | BLUE 32.00 |
| Cold | none | 3.88 | deadline 60.07 |
| Cold | none | 4.20 | deadline 60.05 |
| Prepared | 3.78 | 0.11 | BLUE. 0.54 |

Three replies versus zero warrant testing lazy preparation. Small samples and one slow reply rule out a latency guarantee. A separate disposable copy appended a focus listener in the isolated top-frame script on https://umb.invalid. It checked availability, created and immediately destroyed an empty English session. The real popup then replied in 0.55 s. Creating and destroying in the popup itself before preview still timed out in one run. These experiments do not establish Chrome's internal failure mechanism.

Use the isolated script only for empty preparation when the API is present and already available. No injected page code or additional permissions. Keep fresh inference in the trusted popup and reuse Chrome's loaded model, never a conversation across origins. Restrict preparation with the existing metadata gate, worker site policy and unlocked vault, abort on access changes and bound repeated work. Test an early popup while preparation is running and cold processes with the options tab closed. Nonsecure pages, browser policy and model availability can prevent preparation.

The first same-path reinstall was invalid. CDP Debugger.getScriptSource showed the old models.js without the preparation handler despite the updated file on disk. A new extension path and ID loaded the expected code. Tests must use a fresh path for each build. With the new code, preparation completed but calling the model immediately could still stall. In one traced run JS prompt took 57 s. Chrome logged context completion and the reply in the final second. [Chromium source](https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/ai/ai_language_model.cc) associates the execution message with ContextClient completion, so this log does not locate the underlying stall. A 150 s deadline, measuring empty context usage and appending an empty string did not rescue early submission. Focus remained on the original field in the instrumented early run.

In disposable copies, the same early request waited for empty creation and destruction plus the remainder of an interval from the start of creation. An eight-second interval yielded two of three replies. Twelve seconds yielded three of three, at 12.46, 12.46 and 12.50 seconds including preparation. Apply this provisional interval only after slow creation (over one second, between observed subsecond warm and 3.7–4.7 s cold times). Retain the normal popup deadline and cancel controls. The interval overlaps typing. Recheck the packaged build. This is a local workaround, not a Chrome readiness guarantee.

<a id="p7-inline"></a>
## P7 · Native append and stale responses in Chrome 159

20 December 2026. Build with npm.cmd run build and run [tests/completions.py](../../tests/completions.py) in a disposable Windows Chrome profile. A pre-granted loopback receiver saw precisely the popup preview, with the fictional token masked and another domain’s rules absent. Replacing the log with a clone prevented the first send despite an identical draft. A heading alone worked without a log. The proposed suffix stayed out of FormData until plain Tab. Ctrl+Z restored the draft and the next Tab moved focus.

The simulated model returned a slow first result after a newer one. Only the newer suffix was inserted. A separate delayed creation after Escape was destroyed. Chrome scrolled the textarea to reveal a wrapped caret, which initially cancelled the debounce. Ignore the field’s own scroll before capture and retain cancellation after capture. The fixture checks horizontal fit at 125 percent CSS zoom, page scrolling, field changes, selection, context mutation, settings changes and lock. CSS zoom does not establish browser zoom coverage. No inference quality or site compatibility claims follow from these fixtures.

<a id="p8-probe"></a>
## P8.R · 20 December 2026

At a63eb46, models.ts serializes popup sends and automatic generation through vault.ts. Preparation and previews do not submit input. Fetch runs outside the queue. Saving model settings invalidates all ports, so accounting writes must preserve the policy signal. providers.ts caps generated output at 1024 but offers no tokenizer or guaranteed input ceiling for arbitrary HTTPS services. The same prompt can have different billing across models. A character heuristic cannot establish an upper bound.

[OpenRouter's model schema](https://openrouter.ai/docs/guides/overview/models) supplies context_length and decimal USD per token. Reproduce in Node with `fetch('https://openrouter.ai/api/v1/models',{redirect:'error'}).then(async r=>console.log(r.status,(await r.json()).data[0].pricing))`. Public GET returned 200, 960063 characters, sample prompt 0.0000001 and completion 0.0000004. This verifies metadata availability only. Routing, extra fees and future prices can change. Use only for that selected API, on explicit request, without credentials or draft. No general pricing contract for custom compatible endpoints was identified.

<a id="p8-results"></a>
### P8 verification

On 20 December 2026 the built routerPrices function in dist/providers.js parsed paid and free rows from the live 479-model list in Node. One TLS connection reset before the successful retry. The sample rates were USD 0.10 and 0.40 per million, and zero for both directions on the free row. Both rows reported context length 1048576. The current 1 MiB decoder cap can reject a larger catalog. Manual pricing remains available.

In Chrome 159.0.8154.108, run python tests/budget.py. The disposable package pre-grants two hosts, mocks the public GET and substitutes a synthetic worker response for model.invalid. Two popup documents address separate active draft tabs in turn. Hold the first response with USD 0.003048 reserved. The second send is denied with one observed fetch. A 2-input, 3-output report at rates 1 and 2 settles to USD 0.000008. Both request limits deny a retry. The next admitted request has no usage and retains USD 0.003048 across restart. The UI kept a manual price over imported metadata and cleared the quote on a model change. No provider invoice or interactive grant was tested.

<a id="p10-idle"></a>
## P10 · Worker lifetime, 20 December 2026

On Windows with Chrome 159.0.8154.108 the worker remained visible for 75 seconds in a Playwright 1.64.1 persistent context even with automatic discarding off. This observation alone does not identify a cause. [The direct pipe experiment](../../tests/idle.mjs) starts a separate headless browser, loads the unpacked build over its private pipe, attaches only to the options page and checks that the worker target reports attached=false. Disable automatic discarding to remove its 30-second alarm. Poll browser targets every half second, then send a new WASM count request after disappearance. Two runs observed disappearance after 30.1 and 44.4 seconds. A different worker target answered correctly each time. This isolates idle shutdown from the forced stops in [the main suite](../../tests/chrome.py). Default alarms can change lifetime.

[Chrome samples](P10-chrome.jsonl) use separate disposable profiles and synthetic input. See [P10](../../plans/P10-measurements.md#results) for measurement definitions and limits.
