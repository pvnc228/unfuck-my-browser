# P1 · Tab management

## P1.R · Completed before implementation, 19 December 2026

Reviewed the journal decisions on discarding, protection and skipped onboarding, the P0 worker and build allowlist, [R0 safety and identity](../docs/research/findings.md#p1-discard), [API limits](../docs/research/sources.md#p1), [queue review](../docs/research/alternatives.md#discard) and [new evidence](../docs/research/sources.md#p1-probe).

- A. Default on, 30 minutes as a provisional fixed value. Allow positive whole seconds or minutes. Use alarms for a delayed sweep, never as proof of elapsed time. Check hidden duration and last activation in Rust through P0 WASM. Test boundaries and clock anomalies, worker restart and actual reload. No RAM profiling.
- B. No API proves a page saved. Observe edits from document start in an isolated top-level HTTP(S) script. Return only timing or a veto, never text. Veto edited documents even after field removal, editors, embedded frames and media. Missing, late or malformed replies veto. Exclude active, pinned, audible, discarded, loading, protected, private and non-web tabs. Recheck after asynchronous work and verify the discard. Test real synthetic tabs and simulate races and wake delays. Arbitrary JS-only state and changes after the last check remain risks.
- C. Use storage.local for switches and duration only. Offer tab and exact hostname exceptions in storage.session until restart or extension reload. No durable site rules before P4. Check scope, removal, worker survival and stored keys.
- D. Warn by default with a per-tab badge and popup count for identical complete web URLs across regular windows. Keep query and fragment. Offer a prominent switch. Never close, redirect or automatically focus a duplicate. Test changes, two windows and disabling.
- E. Permissions are tabs for URL comparison, alarms, storage and static HTTP(S) script access for the safety veto. No scripting, notifications, network service or session snapshots. Verify manifest, independent permission review, P0 regression suite and installed Chrome in a temporary profile. Follow [P0 test method](P0-foundation.md#results). One implementation owner. Independent review is read-only.

<a id="results"></a>
## Results · 19 December 2026

UMB 0.2.0. From the repository root with the [P0 tools](P0-foundation.md#results), run the following in PowerShell.

```powershell
npm.cmd run build
npm.cmd test
cargo fmt --check
cargo clippy --all-targets --all-features --locked -- -D warnings
python tests/chrome.py
```

Load dist as an unpacked extension. Reload existing web pages to start monitoring. Use the popup to toggle warnings or automatic discarding and exempt the current tab or hostname. Settings accepts whole seconds or minutes and lists removable exceptions. A badge counts all matching tabs including the current one. No action closes a tab.

- [x] A. Three Rust and seven Node tests passed including P0. The installed Chrome 159.0.8154.108 run checked the 30-minute default, selected two seconds, observed a real alarm discard and reactivation with load completion. Checks repeat at the smaller of the configured duration and 30 seconds. An alarm is a lower-bound check. A delayed wake was simulated, with no physical sleep test.
- [x] B. A temporary Chrome profile with intercepted synthetic HTTPS responses preserved a removed edited field's document, untouched input, closed shadow editor, iframe, muted video element and pin. The control page discarded. Activation during probing, missing receiver, audible state, invalid responses, refusal, overlapping sweeps and 100 candidates used simulated Chrome APIs with real WASM. No live audio playback or bulk benchmark. Even unused controls, media and shadow hosts veto the whole document. No field content is read. Unsupported state, including missing frozen status, skips discarding. Edits without observable events or standard controls can escape detection. Chrome has no atomic check-and-discard operation.
- [x] C. Chrome verified both exception keys, worker termination, a different hostname discarding while the rule held, removal followed by discard, and an inactive individually exempt tab. Persistent storage contained only preferences. Exact host matches across ports and protocols, excluding subdomains. Browser restart semantics follow [storage documentation](../docs/research/sources.md#p1-probe). No restart persistence is intended.
- [x] D. Two Chrome windows, two identical addresses, badge and popup count of two, disabling and restoring warnings, and changing a fragment to clear the badge all passed. Rust tests separate queries. Reopening an identical URL simply updates the count.
- [x] E. The build checks the exact permission set and packaged files. Independent review identified a stale settings window and an optional frozen flag. The final tab, rules and settings reads now run together. An observed storage change during the check cancels the candidate. A regression test covers that race. The reviewer's popup focus concern did not reproduce with the second web window active. The test verifies the exact tab key. The harness explicitly closes the popup after a focus-only close timed out once. P0 keyboard, offline, worker replacement, invalid request and WASM recovery checks passed. No manual run or separate Chrome for Testing run for P1.

Next is P2.R. Durable site rules remain dependent on P4.
