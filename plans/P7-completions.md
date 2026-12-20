# P7 · Inline completions

## P7.R — 20 December 2026

[Freshness](../docs/research/findings.md#p7-stale-response), [keyboard](../docs/research/sources.md#p7), [cache review](../docs/research/alternatives.md#ghost) and [conversation ambiguity](../docs/research/alternatives.md#wa) rule out prefix reuse. Inspection of P2 typing.ts shows its Tab path replaces a word including a separator. Use a separate append at a collapsed end caret, outside-form shadow tip and native insertText. Cancel on edit, field loss, navigation, composition, selection or policy invalidation. The popup temporarily owns window focus, so bind manual replies to the unchanged active field and recheck on return. Check these assumptions in disposable Chrome.

[Transfer](../docs/research/findings.md#p6-egress) and [preparation](../docs/research/alternatives.md#p6-cold) support manual popup approval for all providers and explicit fixed/adaptive pause opt-in for available Chrome only. No automatic network calls. Reuse encrypted model settings and invalidation. Default to draft only. Opt in to a unique local visible log and nearby heading, falling back to draft on ambiguity. Treat excerpts as untrusted. Rust selects exact-host rules and masks each section. No site adapters, budget or new permissions.

## Work and acceptance

- The integration owner handles worker, Rust/WASM, UI, tests and documentation. The editor owner handles only extension/typing.ts until handoff. Independent review is read-only.
- Verify prompt isolation, masking and legacy settings, real popup to loopback to Tab, rejection on context changes, Esc, navigation, stale responses, undo and no form pollution. Exercise automatic timing with a simulated Chrome model. Run build, Rust, Node and Chrome regressions.

## Using completions

Unlock the vault, choose a provider and allow the site under model settings. Leave context at draft only unless you want surrounding text included. Each site rule starts with one host followed by a space and its instruction. For example, `example.org Use short sentences` applies only to that host. Global rules precede matching site rules. Keep sensitive instructions out of rules. Model output may reflect them.

Place the caret at the end of an ordinary field. Open the extension and choose “Дополнить текст · Tab”. Review the destination and the complete masked prompt, then send or cancel. After a successful reply the popup closes. Read the suggestion before pressing Tab. Escape dismisses it. The original “Показать текст поля” action still asks the model about the field without adding completion rules.

For an already available Chrome model, choose fixed or adaptive timing to allow local inference without a popup. Fixed waits 800 ms. Adaptive targets three times the last typing interval, bounded to 450–1600 ms. These are provisional values. Other providers always require manual review. No model settings or rules are included in the recovery backup.

## Results

UMB 0.8.0. The implementation uses a collapsed caret at the end of a plain text field or single-text-node editable. Context comes from the nearest section or form. Chat mode considers the last three direct children of one visible log. Page mode looks for a unique nearby heading and can use it without a log. Ambiguous sources fall back to the draft. Draft and context limits are 4096 and 2048 UTF-16 units. Replies over 512 units are rejected. Only trusted nonblank insertions start a pause. A space leaves the existing correction path in control.

Reproduce with `npm.cmd run build`, `cargo fmt --all --check`, `cargo clippy --all-targets --all-features --locked -- -D warnings`, `npm.cmd test`, `ruff check tests` and `python tests/completions.py`. Run the [P6 regression commands](P6-models.md#results) sequentially. The Windows vault suite temporarily registers the native host.

- [x] Build, formatting, Clippy, Ruff, 19 Rust and 21 Node tests passed.
- [x] Independent review covered policy, context, timing and Tab. A late successful creation after cancellation could leak a session. The handler now destroys it immediately. A simulated late creation exercises this branch.
- [x] The editor keeps the response outside the form. It rechecks the field, URL, draft, context identity, caret and policy lifetime. A wrapped textarea can scroll itself immediately after input. Ignore that scroll only before capturing the request.
- [x] [Chrome 159 evidence](../docs/research/alternatives.md#p7-inline) covers the popup and actual loopback body, masked sections, unrelated host exclusion, log replacement, standalone heading, form serialization, Tab, native undo and keyboard navigation. The simulated model covers fixed and adaptive triggers, out-of-order results, Escape, cancellation, focus, selection, wrapping at CSS zoom, scroll and policy invalidation.
- [x] All six Chrome suites passed sequentially on 159.0.8154.108, including real Windows DPAPI communication and temporary host removal.

Limits include DOM heuristics, incomplete secret detection, untrusted model output and lack of coverage for rich or virtualized editors. No live cloud request, new model download, or live on-device generation for P7. The loopback test uses a pre-granted disposable copy. The automatic test injects a simulated Prompt API into the disposable isolated world. The next stage is P8.R.
