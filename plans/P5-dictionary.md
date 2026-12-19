# P5 · Personal dictionary

## P5.R

19 December 2026. Journal decisions 8 and 9 require manual exceptions, frequency, reversal evidence, floating confidence and selectable approval. No per-site vocabulary, model, sync or plaintext export.

- [Learning](../docs/research/findings.md#p5-learning), [error model](../docs/research/sources.md#p5), [personal entries](../docs/research/alternatives.md#dict) and the [P5 probe](../docs/research/alternatives.md#p5-probe) support a separate exact-case exception list that suppresses both layout and spelling replacements before delivery. Use P2 eligible single words only. Manual approval sets 1.0. Use the probe score for candidates and promote automatically on an undo at 0.8 or higher only in automatic mode. Confirmation always needs explicit approval. Show counts, score, removal and refresh in options. Cap at 512 entries, recycle oldest pending first, preserve exceptions. Threshold and capacity are provisional.
- [Editing](../docs/research/findings.md#p2-edit) and [undo tests](../docs/research/alternatives.md#undo) require a trusted native undo restoring the same selection, node and snapshot immediately after our replacement. Ignore intervening edits and stale feedback. Verify Tab and automatic correction in installed Chrome.
- [Protection](../docs/research/findings.md#p4-lock) and [P4 design](../docs/research/alternatives.md#p4-design) require opt-in. Default learning off, manual exceptions available after setup. Reuse the serialized signed vault and root sealing with a separate label. No personal reads or writes while locked. Include vocabulary in encrypted recovery with P4 import compatibility. Verify ciphertext, restart, backup and lock in disposable profiles.

## Acceptance

- [x] Research and policy recorded before implementation.
- [x] Rust rules, WASM, six-language comparison with learning disabled and equal repetition.
- [x] Options, typing, undo, lock, recovery, deletion and regression runs.
- [x] Independent read-only review of the diff and rerun after corrections. Primary owns all edits, reviewer owns no files.

## Usage

Set up or unlock protection in options. Open the personal dictionary below the backup controls. Enter a word and add it, or enable confirmation and refresh the list after typing. Approve a candidate to suppress replacements, or delete it to forget its evidence. Switching learning off stops new observations and leaves exceptions active. Locking disables both. A new encrypted backup contains the learning mode, candidates and exceptions along with sessions. Import into an empty vault only. Older backups start with an empty dictionary and learning off. P4 cannot import the new format.

Only P2 single words of 4–32 letters with optional initial capital qualify. Matching is case-sensitive. Learning records eligible unknown words even when spelling finds no repair. It stores counts without site or sentence context. A word typed in an ordinary field can still be sensitive. P2 field exclusions remain heuristic. Anyone able to use unlocked options can see candidates. No new permissions or network calls.

## Results

19 December 2026, UMB 0.6.0. Reproduce with npm.cmd run build, cargo fmt --all --check, cargo clippy --all-targets --all-features --locked -- -D warnings, npm.cmd test and ruff check tests/dictionary.py tests/vault.py tests/sessions.py. Run python tests/dictionary.py, python tests/sessions.py, python tests/vault.py and python tests/chrome.py separately. See [P4 prerequisites](P4-vault.md#results) for the temporary Windows host.

- The six-language WASM comparison uses six pairs of equally frequent transpositions held out from the probe. One per pair is an intentional alias reversed twice. On the next occurrence, disabled and unapproved confirmation modes still proposed six unwanted repairs and corrected all six typos. Automatic mode proposed zero unwanted repairs and corrected all six typos. Explicit approval suppressed all six aliases in each mode. These synthetic checks establish policy behavior only. Two mistaken reversals can teach a typo.
- Chrome verified native Tab and automatic replacements, immediate Ctrl+Z, intervening edits and cursor movement, confirmation, removal, manual override, an unknown without a suggestion, worker restart, lock and unlock. The fictional marker was absent from serialized IndexedDB and local, session and sync storage checks. The check does not cover process memory.
- Independent review prompted two regression tests. ArrowLeft followed by Ctrl+Z had counted as immediate reversal in Chrome. Invalidation now preserves native undo while dropping the feedback. Delaying the session read until after unlock admitted a locked observation in an instrumented run. Changes of access generation now invalidate that request. Both delayed fetch and delayed session read passed. The tests injected these delays and cannot measure their natural frequency.
- Feedback requires a trusted Ctrl+Z restoring the original selection and snapshot. Other undo paths can be missed. The worker retains at most one feedback word and token per document for up to 64 documents. Lock, restart or dictionary management clears feedback. A restart can lose a pending reversal. Storage failures fall back to packaged correction. The encrypted dictionary is rewritten per observation. Large-profile latency and real-world accuracy remain unmeasured.
- Build, formatting, Clippy, Ruff, 16 Rust and 16 Node tests passed. Installed Chrome 159.0.8154.108 passed all four suites in sequence, including P0–P3, three forced exits in the sessions suite, recovery key, password and current-user DPAPI, encrypted v2 download and import, and a synthetic v1 import. One concurrent sessions run failed to launch Chrome after a forced exit. The separate rerun passed. Verified temporary HKCU host registration absent after cleanup. P4 physical lock and permission dialog limitations still apply.
