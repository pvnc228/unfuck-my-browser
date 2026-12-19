# P2 · Local typing

## P2.R

- [x] Can six dictionaries fit and avoid eager Italian expansion? [Native comparison](../docs/research/alternatives.md#p2-probe) and [license inventory](../docs/research/alternatives.md#dict) support lazy construction of one shared Spellbook set per worker. Package exact aff, dic and license files. Use a provisional 96 MiB WASM high-water check (roughly twice the native sample for parsing and allocator overhead). Measure separately from JS and Chrome. No permanent performance target.
- [x] Can the browser undo edits? [Selection experiment](../docs/research/alternatives.md#p2-probe) and [editing constraints](../docs/research/findings.md#p2-edit) support insertText with exact snapshot validation and undo caret repair. Restrict rich edits to one text node. Drop stale results. Use the approved Tab default after space, optional automatic replacement and off. Test real Chrome with both modes.
- [x] Which corrections? [Layout risks](../docs/research/findings.md#p2-edit) favor explicit US QWERTY and Russian ЙЦУКЕН in both directions. Preserve known words across languages, skip ambiguous edits, punctuation and mixed scripts. Test six languages with valid and misspelled words. No inferred OS layout.
- [x] Apply [field exclusions](../docs/research/findings.md#p6-egress) from journal question 32 before reading text. Only a bounded token goes to the extension worker. No remote service, learning, history or new permissions. Verify synthetic exclusions, stale selection, composition and paste. UI localization remains P9.

## Acceptance

A. Check all packaged dictionaries, latency, memory, layout and fuzzy decisions in real WASM.
B. Verify both modes, disabled state, native undo and caret in Chrome, including controlled and nested fields.
C. Verify privacy and stale input guards, worker recovery, packaging and P0/P1 regressions. Independent reviewer reads the diff only. Primary developer owns all edits.

## Results

Build 0.3.0 with npm.cmd ci and npm.cmd run build after [P0 setup](P0-foundation.md). Load dist unpacked, then reload any existing web page. In a normal top-level HTTP(S) text field, type ghbdtn and a space. Tab accepts привет, Escape dismisses, Ctrl+Z reverses the edit. The options page also offers automatic correction or off. No new permissions. Only the mode persists. The content script temporarily retains the local text node or control snapshot to reject stale replies and repair undo. The worker receives only one word per request.

- [x] A. npm.cmd test passed four Rust and nine Node tests. The release WASM loaded all six dictionaries in 191 ms including file reads in one Node 24 run. Linear memory reached 30,277,632 bytes after the test batch (28.9 MiB). The mixed lookup batch took 30 ms. This excludes browser and JS overhead. A single Italian verb with AT flags accepted l'abbacchio, exercising the prefix and suffix together. The build copies the original dictionary files and licenses. Recheck all distribution terms at P11.
- [x] B. python tests/chrome.py passed in installed Chrome 159.0.8154.108 with a temporary profile and synthetic intercepted HTTPS pages. Tab, native Ctrl+Z, restored caret and subsequent typing passed in input, textarea, a controlled input that rewrites its value and bold text inside contenteditable following emoji and a combining accent. Automatic mode corrected all six languages, handled both length changes and a maxlength veto, and recovered after worker termination. Verified reverse layout, ordinary Tab, Escape, backward selection, bulk insertion, synthetic composition events and disabled mode after reload.
- [x] C. Independent review identified a stale reply when a script changes the surrounding text without moving the caret. Compare the entire original control or text node before displaying or accepting a correction. Chrome regression cases cover both modes. A Chrome test based on a second review reproduced a joined word after sibling insertion in a rich editor. Recheck the leading boundary as well as the node snapshot. Chrome preserved excluded fields and wallet UI. A Node content script simulation counted zero value reads and messages for excluded inputs, wallet and recovery, paste and incognito, with a localhost positive control. Chrome also passed P0 and P1 checks. cargo fmt --check and cargo clippy --all-targets --all-features --locked -- -D warnings passed.

## Limits

Corrections require a typed space, 4–32 letters in one supported script and a stable caret. A word recognized by any dictionary wins. Try shared letter keys on the EN/RU layouts, then adjacent swaps and repeated letters, then single-letter edits for lowercase words of 5–14 letters. Suppress ties within a tier. For example, привт could yield привет, приват, привит or приют. These provisional limits bound work and false positives. Unknown names can still change. There is no context ranking, punctuation mapping, personal learning or automatic OS layout switching.

Chrome's insertText command is deprecated. Restrict rich replacements to one text node. Framework rerenders, custom keyboard handling, shadow roots and embedded frames have no general compatibility guarantee. No physical IME, system clipboard, real incognito profile, live third-party editor or manual run. Metadata and UI heuristics can miss sensitive pages or veto ordinary fields. No production memory or accuracy claim. Next is P3.R with synthetic sessions only.
