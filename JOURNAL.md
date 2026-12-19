# Unfuck My Browser (UMB) — 15 December 2026

Pavel chose an open-source extension for existing Chrome installations. The main goal is to make everyday actions easier without switching browsers.

Candidates included Tab completion with rules and conversation context, recommendations for what to watch, a lightweight agent with a limited SDK and algorithmic tab discarding. First-version priorities are set. Specific features remain under discussion.

GitHub review without execution
- https://github.com/openbrowse-ai/openbrowse — MIT, agent, custom models, skills and tabs per README.
- https://github.com/chirag127/ghosttyper-bs-ext — MIT, extension/js/content.js sends text before the caret and handles Tab.
- https://github.com/mehul-v0/Whatsapp-Autocomplete-AI — js/content.js reads recent messages. License unconfirmed.
- https://github.com/ThariqS/ai-newtab — MIT, personalized new tab based on history.

## Pavel’s stage decisions

1. MVP — A (smart typing) + C (browser management).
2. E — extensible platform.
3. D — general-purpose agent.
4. B — personalization and recommendations.

Open questions include which C actions enter the MVP, the exact scope of A and the architecture.


## Interview — tab management

C centers on automatic discarding and exceptions. Pavel is interested in session management with reliable crash recovery. Duplicates may be intentional. Automatic closure has no approval. Duplicate warnings default to on with a prominent switch. Automatic grouping is interesting, though Chrome’s group UX raises concerns. Content search looks excessive for MVP, monitoring has low priority and the command palette and workspaces remain undecided.

Proposal for discussion — retain several local versions of windows and tabs as they change, preserve the previous session separately at startup and restore on demand. Reviewed Chrome storage, sessions and service worker lifecycle documentation. Crash behavior remains untested. Pavel’s decision follows.

## Pavel’s decision — session management within C

- A, MVP — automatic snapshot history and crash recovery.
- B — manually save named tab sets.
- C — switch workspaces with autosave.
- D — automatically group tabs by project.

This sequence stands alone. Mapping B–D to project stages remains open. The MVP also includes deduplication, enabled by default with a prominent quick toggle. Reopening behavior needs clarification.

## Automatic discarding — Pavel’s decision

Use inactivity time. Users freely set minutes or seconds. One first-run idea is to select a RAM-based default of 5–10 minutes on lower-end systems and 30 on typical systems. Chrome documents system.memory.getInfo() with system.memory permission for physical capacity. Proposed one-time local detection with manual override. Thresholds and consent remain unapproved. Documentation review only.

## Smart typing — Pavel’s decision

The MVP includes items 1–6 from question 5.
1. Text completion accepted with Tab.
2. Typo correction.
3. Keyboard layout correction without an LLM.
4. Recent conversation context.
5. Global user rules.
6. Domain-specific rules.

After MVP, consider live translation, rewriting selections and adapting to user style. Order remains open, as does confirmation for typos and layout fixes.

## Typing correction — Pavel’s decision

The MVP includes two modes from question 6. A applies aggressive autocorrection after a space, Pavel’s preference for typing at the speed of thought. B shows a correction for Tab acceptance. Later move toward D, independent feature settings. Hybrid C lacks separate approval. Default mode and late correction handling remain open.

## Processing levels and languages — Pavel’s decision

Include all three levels. Local algorithms fix layouts and simple typos, dictionaries and fuzzy matching improve spelling, and an optional LLM handles complex contextual corrections and text completion. Local correction, layout fixes and tab management work without a model or API key. Start with Russian, English, German, French, Spanish and Italian, then expand. Layout pairs and dictionary delivery remain open.

## Personal dictionary — Pavel’s decision on question 8

MVP includes A, manual exceptions, B, learning from reversed corrections, and C, frequency of unknown words. D, separate dictionaries by context, is deferred. Domain rules for LLMs remain in scope. Can repetition alone justify an automatic exception?

## Remembering words — Pavel’s decision on question 9

Store word confidence as a floating-point number in [0, 1]. Allow automatic personal dictionary additions. A toggle switches between automatic learning and prior confirmation. In confirmation mode a word becomes an exception only after approval. Parameters, threshold and confirmation UI remain undecided.

## Providers — question 10

Pavel selected an OpenAI-compatible API, native Anthropic and Google Gemini APIs and local models (llama.cpp, Ollama). Include Chrome’s built-in model when available for the device and language. One active model serves MVP AI features. Defer CLI agents and per-task model selection. Subscription authentication looks complex and remains outside MVP without implementation commitments.

Reviewed Anthropic Messages, Gemini API and Chrome Prompt API documentation without execution. Next decide how to authorize sending text and conversation context to a cloud provider.

## Site access — question 11

Pavel selected Offline, Blacklist and Whitelist modes with a shared site list and mode switch. Exclude a separate Local AI mode but retain local providers. Proposed interpretation — Offline disables model calls and site filtering applies to the selected model. Preventing accidental access when inverting the list and the initial mode remain open.

## Interface — question 12

Pavel accepted three MVP touchpoints — popup, settings page and inline suggestions on sites. A floating field button remains under discussion. Compared variants in docs/mockups/input-button.svg in Chrome. The mockup’s button action is illustrative.

### Button decision — B + C

The optional input button defaults to off. When enabled it appears only in the focused field. Click behavior remains open.

## Completion triggers — question 13

Pavel selected A, fixed pause, B, manual invocation, and C, adaptive delay based on typing speed. Defer D, predictive generation while typing, until after MVP. Default mode, shortcuts and delay parameters remain open.

## Completion context — question 14

Pavel selected levels A–C — draft, recent conversation messages, relevant page information and nearby text. No site support list or guarantees yet. Defer a general extractor with specialized adapters until experience accumulates after MVP. Extraction of B–C remains open. Next decide how to handle ambiguous relationships between page text and fields.

## AI spending — question 15

Pavel selected 1, daily, weekly and monthly request counts, 3, cost estimates with manual pricing, 4, per-minute and daily limits, 5, a monetary budget that stops cloud requests, and 7, adaptive delay increases after frequent ignored suggestions. Items 2 and 6 were excluded as standalone features. Calculations may need internal usage and response data. Unknown cost under an active budget remains open.

## Pricing sources — question 16

Pavel selected A, manual prices per million input and output tokens, and B, provider pricing API where available. Exclude third-party databases and bundled catalogs. Manual precedence is proposed. Handling unknown prices under an active budget remains open.

## API key storage — question 17

Pavel chose B + D for MVP. Include master password encryption and OS secret storage. Data protection takes priority. A local key component does not bring CLI agents into MVP. Chrome Native Messaging documentation requires separate application registration for this OS storage path. Alternative modes versus combined protection and supported platforms remain undecided.

## Data protection — question 18

Pavel confirmed two alternative MVP modes — extension with a master password or OS storage through a separate local component. Both use option B to encrypt API keys, personal dictionary, session history including URLs, user prompts, site rules and domain allowlists and denylists. Saving new snapshots before master password unlock remains open.

## Snapshots before unlock — question 19

Pavel selected C for master password mode. After initial setup the extension saves new encrypted snapshots with a public key even while the vault is locked. Decryption and restoration require the master password. Basic dictionaries and algorithmic correction work before unlock. Unlock duration remains undecided.

## Automatic locking — question 20

Pavel approved all four methods. By default lock the vault when Chrome fully exits or the computer locks. The configurable idle timer defaults to off. Manual locking is always available in the popup. Support automatic OS unlock in system mode. Recovery after losing the master password remains open.

## Recovery — question 21

Pavel selected B, a recovery key for the existing vault, and C, an encrypted backup export with a separate password. A full reset lacks separate approval. A project server remains under discussion. Proposal — no project servers or mandatory accounts, direct provider requests and an optional OS storage component.

## Project model — question 22

Pavel chose a free, open-source extension. He has no plans to operate an online service. No project server or account is required. The optional local OS storage component stays in scope. External providers may charge their own fees. License undecided.

## License — question 23

Pavel supported GPLv3 to keep distributed derivatives open. Author credit is sufficient. Proposal — retain the copyright notice and request credit and an original project link in README without extra mandatory conditions. Public author name and only/or-later remain undecided. No license files yet.

## Platforms — question 24

Pavel limited MVP to Chromium extensions and a local component on Windows. WSL is available for auxiliary tasks. No Linux or macOS support claims for MVP. Chrome is the primary test browser. Guarantees for other Chromium browsers remain open.

## Technology — question 25

Pavel chose Rust for Native Companion on Windows. He wants practical Rust experience and sees the project as a portfolio addition to his Python and C# background. Other proposed technologies lack separate confirmation. The extension and local component responsibilities remain open.

## Rust scope — question 26

Pavel selected C. Put as much application logic as possible in Rust while keeping UI separate. Run Rust via WASM inside the extension. Use TypeScript for UI and browser integration. The Rust Native Companion for Windows remains optional. Reviewed Chrome MV3 CSP and worker lifecycle documentation. No builds or measurements yet. Multi-tab engine and dictionary placement remains open.

## Performance — question 27

Pavel selected A. Implement MVP functionality first, then refine and optimize. The developer chooses metrics and justified thresholds. Preliminary figures from discussion are provisional. After functional MVP, measure typing and local correction latency, memory growth with tab count and idle load in Chrome on Windows. Optimize based on measurements. Correctness and data protection checks remain part of implementation.

## Visual style — question 28

Pavel selected A + C for MVP. Use familiar Chrome controls and compact developer-tool styling. Defer D, a distinct visual identity, until after MVP. UI languages have yet to be approved separately from the six correction languages.

## UI localization — question 29

Pavel wants matching UI and correction languages. Target Russian, English, German, French, Spanish and Italian for MVP. Auto uses the Chrome UI language when translated. Provide a manual override and a way back to Auto. English is the proposed fallback.

## Onboarding — question 30

Pavel approved A + B + C. Basic local features work immediately. First launch offers an optional page for language, dictionaries, mode, provider if needed and data protection. Allow skipping at any step. Protected features require vault setup. Include a live field for testing completion, correction and layout. Avoiding excessive context switching remains open.

## Installation defaults — question 31

Pavel approved defaults for skipped onboarding. Enable local correction and layout fixes with Tab acceptance. Disable aggressive correction. Enable automatic discarding and deduplication. Personal dictionary and session saving require protection setup. AI stays off until model selection. Floating button off.

After MVP, offer an interactive comparison of both correction modes and a first-run choice. The basic demo field from question 30 remains in MVP.

## Privacy restrictions — question 32

Pavel approved default MVP restrictions. Disable input processing in incognito, web terminals and password, PIN, one-time code, banking and payment fields. Detect cryptocurrency wallets and recovery pages locally from addresses or UI signals before reading values. Disable input processing on detected pages. Skip autocorrection for email and phone fields. Skip both correction and completion in code editors. Developer localhost pages follow settings. Ordinary fields follow general settings.
Before sending text to an external provider, scan locally for potential secrets such as API keys, tokens and private keys. Both misses and false positives are possible. Response to matches remains undecided.

## Sensitive data response — question 33

Pavel selected B + D for MVP. Mask detected secrets in external model requests and ask the user how to proceed. This applies to permitted ordinary fields. Question 32 exclusions remain in effect. Confirmation frequency and options remain open.

## Portability — question 34

Pavel selected A, E and F — manual JSON settings import/export, Chrome Sync for nonsecret settings and separate transfer of dictionaries, rules, prompts and sessions. WebDAV and folder sync are outside MVP. Chrome documents roughly 100 KB total and 8 KB per item in storage.sync. Clarify the boundary with question 21, which approved an encrypted recovery backup. A full copy was not selected here. Plaintext JSON export of secrets is unauthorized.

## Distribution — question 35

Pavel selected A + B + E for the first public release. GitHub Releases for extension and Native Companion builds, Chrome Web Store for the extension and documented reproducible source builds for both. Exclude Edge Add-ons and WinGet from the first release. Work locally pending explicit publication approval.

## Name — question 36

Pavel selected Unfuck My Browser, abbreviated UMB. Name availability and registration remain unchecked.

## Location and names — question 37

The project and active journal live in the unfuck-my-browser repository root. Pavel approved Unfuck My Browser (UMB), repository unfuck-my-browser, Rust core umb-core, Windows component umb-native, WebAssembly umb-wasm and GPL v3. Mockups were copied to docs/mockups with matching checksums. README.md contains a draft introduction. At this point Git had yet to be initialized and nothing had been published.

## Development workflow — question 38

Pavel accepted a monorepo and staged development with acceptance criteria, user scenario checks, independent review of critical components and local commits for completed agreed stages. The current tools are Codex and OpenCode with DeepSeek. Shared AGENTS.md instructions are provider-independent. No permanent role assignments.

Created local main, AGENTS.md, ROADMAP.md and the agreed directories. Checked paths and Git status. No remotes or commits. Empty directories exist only locally. No Cargo.toml, LICENSE or product code yet. No build or test runs. Next define the first end-to-end MVP scenario and plan its acceptance criteria.

## Implementation order — question 39

Pavel approved P0–P11 with P3 and P4 swapped. Session management and recovery precede encryption, master password and Native Companion. ROADMAP.md limits testing to synthetic tabs until protection is connected. Other stages are unchanged. Next plan P0.

## R0 research comes first

Pavel requires educational and technical references for the project and each feature, practical techniques and analysis of existing implementations from the initial interview before detailed design and P0. Next follow plans/R0-research.md. Added the plan to ROADMAP.md and AGENTS.md. R0 remains pending. P0–P11 order unchanged.

## Applying R0 in later work

Pavel requires agents to use and cite research for independent and intermediate decisions. Added the rule to AGENTS.md and specific citation requirements and an example to plans/R0-research.md. Research remains pending.

## 19 December 2026 — R0 complete

Collected [P0–P11 sources](docs/research/sources.md), [11 alternatives with SHAs, licenses and data flows](docs/research/alternatives.md), [recommendations and tests](docs/research/findings.md). These inform planning. No new scope decisions from Pavel.

[Method](docs/research/sources.md#p10) — separate temporary profiles and synthetic input. [Experiments](docs/research/alternatives.md#probe) in Chrome 159 showed an undo limitation after setRangeText. Tested seven extension source directories in Chrome for Testing 156 and reproduced the process error in Autocomplete AI. Reviewed three WXT projects by source. [nspell](docs/research/alternatives.md#dict) passed a short probe with five dictionaries. Italian failed to load within 20 seconds in a separate run. Cause open. Verified code links against local clones and checked internal anchors. No real model, session crash, Native Messaging, IME or store acceptance tests. No UMB build files, product runs or tests yet.

[Pending discussion](docs/research/findings.md#scope), retain a unified MVP. Clarify Single Purpose store risk, second-based timing and rules while the vault is locked. Next prepare a detailed P0 plan with [cold WASM startup](docs/research/findings.md#p0-start) and no models. Pre-R0 project files were outside the index. The local research commit includes only three new docs/research files.

## 19 December 2026 — R0 follow-up to Pavel’s questions

For P2, see [Ctrl+Z undo](docs/research/alternatives.md#undo) and [why the Italian dictionary loads slowly](docs/research/alternatives.md#italian). Test real editors and an engine without eager form generation. [Store risk](docs/research/findings.md#scope) concerns publication. Packaging unchanged. P0 has yet to start.

## 19 December 2026 — P0 complete

[P0.R decisions and acceptance A–G](plans/P0-foundation.md#results). Run npm.cmd run build to produce UMB 0.1.0 in dist. Popup and settings invoke Rust/WASM through an MV3 worker without permissions or page access. Two builds with clean output, Rust, Node, formatting and Clippy passed. Automated runs in separate installed Chrome 159 and Chrome for Testing 156 profiles passed worker termination, concurrent requests and WASM recovery. No manual run. [Observation limitations](docs/research/sources.md#p0-run).

Next prepare the P1 plan and P1.R. Determine when tab discarding is safe and how to handle unknown input state. P1 product work has yet to start.

## 19 December 2026 — publication language

Pavel requested English for all published documentation and commit messages and authorized rewriting the three initial commits on main. The project instructions now record this rule. The translation preserves technical links, acceptance results and test data. Checked internal links and anchors and compared non-documentation files and link targets in all three trees. P1.R remains next.
