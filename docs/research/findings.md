# R0 · What to verify when designing UMB

19 December 2026. Each section links to evidence. Proposals and future checks do not imply Pavel’s approval or completed tests. [Run results](alternatives.md#probe).

<a id="scope"></a>
## Decisions that may need revisiting

**Store packaging.** [Single Purpose](sources.md#scope) requires a narrow purpose and calls for separate installation of clearly independent features. Typing and tab management may qualify. A shared popup alone cannot resolve this risk. Before public packaging, discuss how users relate the workflows with Pavel and check the actual feature set against current policy. No store decision exists. Keep the agreed MVP together unless a split is approved.

**Discard timing.** [alarms](sources.md#p1) cannot guarantee precision. Seconds can specify minimum inactivity. Exact triggering within a particular second remains a separate unresolved requirement.

**Data before unlock.** [Protection](sources.md#p4) allows snapshot writes, but encrypted rules and exceptions cannot simply be read at startup. Proposal when permission is unknown — withhold requests and defer potentially unsafe discards. Test cold startup with a protected exception. Avoid plaintext domain copies. Keep basic correction available subject to mandatory exclusions.

<a id="p0-start"></a>
## P0 · First end-to-end experiment

[MV3 and WASM](sources.md#p0) · [access boundaries](sources.md#scope). Test popup → message → worker → local WASM → response with a synthetic string, without network, key, host or page access. Open settings and repeat after stopping the worker. Register handlers synchronously and share initialization across concurrent requests. Sharing an instance costs cold starts and messaging. Test two parallel requests with distinct IDs, missing WASM, retry after restart and operation without unsafe-eval. This placement is provisional. Measure before placing large dictionaries.

<a id="p1-discard"></a>
## P1 · Protecting tabs

[Field semantics](sources.md#p1) · [reference queue](alternatives.md#discard). On wake, recalculate elapsed time and reread state immediately before discard. Skip active tabs, audio, unfinished input and exceptions. Silence from a page cannot rule out a draft. Conservative skipping saves less memory. Compare forms, inaccessible pages, muted video, recently stopped audio, wake from sleep and activation while queued. Never record field contents. Check API results and subsequent activation.

Identical URLs warrant a warning. Different drafts, different fragments and matching addresses in two windows must never trigger automatic closure. [system.memory](sources.md#p1) reports capacity without establishing thresholds. Separate permission and automatic tuning remain unapproved.

<a id="p2-edit"></a>
## P2 · Editing and layouts

[Events and Unicode](sources.md#p2) · [Chrome 159](alternatives.md#probe). setRangeText did not support undo in input or textarea. execCommand with insertText preserved history in three simple fields, but the API is deprecated. Verify selection and original text before replacement. Skip composition. Test Tab acceptance, aggressive replacement after space, one Ctrl+Z and caret restoration in input, textarea, controlled fields and nested contenteditable. Include IME, paste, emoji, e with a combining accent and backward selection. Keep the insertion method open until tested.

Compare the original token with its mapping under an explicit keyboard pair. Punctuation, names and mixed scripts cause false replacements. Test both RU/EN directions and negative cases in all six languages. This pair is for testing. Supported layouts remain open. Evaluate [dictionaries](alternatives.md#dict) separately for licensing, loading, memory and accuracy. The [Italian experiment](alternatives.md#italian) showed the cost of eager generation. Compare on-demand rules in Rust while preserving valid combinations and measuring lookup latency.

<a id="p3-reconcile"></a>
## P3 · Crash and restart

[Windows and sessions](sources.md#p3) · [reference startup sequence](alternatives.md#tsm). Preserve the last complete version separately from the one being built. Compare windows, order, pins and URL multiplicity without relying on IDs across launches. Ask when ambiguous. This costs storage and may require a prompt. In a separate profile create two windows sharing a URL, interrupt a write and test native recovery on and off, late windows, repeated commands and a second crash midway. Preserve the previous snapshot and avoid duplicate restoration. Use synthetic tabs until P4. Require independent review before enabling user data.

<a id="p4-lock"></a>
## P4 · Two protection modes

[Primary sources](sources.md#p4). In master password mode, test public-key-only writes, inability to read before unlock and corruption detection. Encryption alone does not authenticate the writer. Test public key substitution, snapshot replay and altered metadata. Provenance verification remains open. Compare recovering an existing vault with a key against importing a separately password-protected backup in a clean profile. Exclude ordinary JSON.

On Windows test actual Chrome ↔ registered host ↔ current-user DPAPI, foreign origins, wrong lengths, missing application and denial after changing users. Only this mode requires host installation. Test automatic locking under idle, sleep, worker shutdown and pending requests in both modes. Timeout remains open. Require threat modeling, an established library and independent review before implementation.

<a id="p5-learning"></a>
## P5 · Personal dictionary

[Frequency and errors](sources.md#p5). Separate explicit exceptions, repeated unknown words and reversing a specific replacement. Ctrl+Z after another action does not count as reversing correction. A value in [0,1] needs calibration before interpretation as probability. On held-out synthetic examples for each language compare wrongly changed correct words and corrected typos against learning disabled. Repeat a name and a deliberate typo equally often. Test manual mode without approval, automatic mode, deletion and locking. Threshold remains open.

<a id="p6-egress"></a>
## P6 · Text transfer

[Contracts](sources.md#p6) · [excessive reading](alternatives.md#suggest). Check profile, address, page and field indicators before reading the value. Apply site rules, select permitted context, scan the final request for secrets and get the user’s decision on masked text. Recheck on page or mode changes. Reject destinations supplied by page messages. Expect false positives. Complete detection remains unproven.

Instrument value reads for incognito, terminals, passwords, PIN, OTP, payments, wallets and recovery. Separately test email, phone, code and localhost rules from question 32. For a synthetic secret in chat history, inspect the actual body at a local receiver, cancellation, redirects and absence of plaintext in logs. Proposed Offline mode makes zero model calls. Preview access changes before inverting lists. Initial mode and confirmation options remain open. Skipping setup leaves AI off.

<a id="p7-stale-response"></a>
## P7 · Suggestion freshness

[Keyboard](sources.md#p7) · [cache](alternatives.md#ghost) · [conversation selection](alternatives.md#wa). Before display and acceptance verify document, field, revision, selection and context. Drop responses on blur, model changes or site denial. Some useful responses will be lost. Delay the first response, deliver the second first, switch chats with identical drafts, test Esc, Shift+Tab, normal Tab without a suggestion and no duplicate insertion. For ambiguous B–C context, retain only the permitted draft as a proposed fallback. Check wrapping, zoom, scrolling and absence of suggestions in submitted forms.

<a id="p8-budget"></a>
## P8 · Cost and pace

[Incomplete usage](sources.md#p8). Track requests, estimates and known costs separately. For hard budgets, consider atomically reserving an upper estimate before sending and pausing cloud calls when price or bounds are unknown. This may reject affordable calls. Test two tabs competing for the last balance, interruption before usage, retry, pricing changes and minute, day, week and month boundaries. Decide precedence between manual and API prices.

Compare fixed pauses, manual triggers and typing-interval delays on identical sequences. Measure requests, accepted and ignored displays and p95 wait. Exclude undisplayed stale responses from ignored counts. Choose defaults after testing.

<a id="p9-portability"></a>
## P9 · Portability and onboarding

[Sync and language](sources.md#p9) · [backup](#p4-lock). Allow only enumerated nonsecret fields in JSON and sync. Test quota overflow, two-profile conflicts, disabled sync, future versions and corruption before modifying live data. Compare simultaneous edits to identical and distinct settings. Conflict policy remains open. Agree separately on protected transfer for dictionaries, rules, prompts and sessions.

Test six locales, manual switching and return to automatic, long strings, keyboard controls, skipping each step and an offline demo field. Compare results with journal question 31, including Tab, disabled AI and the disabled button.

<a id="p10-run"></a>
## P10 · Measurements

[Method](sources.md#p10) · [probe limitations](alternatives.md#probe). Compare a clean profile and UMB on identical synthetic pages with, for example, 1, 10 and 50 tabs. Record versions, repetitions, process memory, idle CPU and median/p95 input-to-display latency separately for cold and warm starts. Observe worker termination without an open inspector. Repeat offline and with a local receiver. Scan logs and files for test markers. Tab counts are experimental choices. Acceptance thresholds remain open.

<a id="p11-release"></a>
## P11 · Build

[Delivery](sources.md#p11) · [store risk](#scope). Build the extension and host in two clean directories with identical Rust, wasm-bindgen, Node and lockfiles. Compare hashes and investigate differences in contents, order and timestamps. Match code and dictionary licenses against archives and sources. Verify host installation, updates, removal, operation without it and transferred data. GPLv3 only/or-later remains open. Publication requires separate instructions.

<a id="later"></a>
## After the MVP

[Agent privileges](sources.md#later). Keep debugger and history out of baseline permissions. Test offline startup without them. Never retain history for recommendations. When designing workspaces, verify that intentional copies in separate windows survive. SDK, agent and recommendation design are outside current scope.
