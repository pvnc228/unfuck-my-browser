# P10 — Measurements and security review

## P10.R

- [x] Establish comparison and verification rules before product edits. Base ac729cc, Windows, installed Chrome, release build. [R0 measurements](../docs/research/findings.md#p10-run), [Chrome testing](../docs/research/sources.md#p10), [probe constraints](../docs/research/alternatives.md#probe) and journal question 27 support matched disposable profiles and synthetic input. Reuse tests/chrome.py for worker restart and NetLog, editing and completion suites for real editing and loopback. DNS denial alone cannot prove absence of transfers.
- Compare clean and loaded profiles at 1, 10 and 50 identical tabs. Sample Chrome process tree working sets and CPU seconds per wall second after settling. Separate first input and subsequent edits, report median and nearest-rank p95 to a frame after the expected value. Compare builds under equal conditions. Repeat runs and retain raw aggregate data. A first input includes initialization. Frame timing approximates display.
- Investigation thresholds chosen for this machine before measurement. Warm typing overhead above one 60 Hz frame (16.7 ms at p95), warm local correction above 100 ms (six frames), first correction above 1 s, sustained additional idle work above 1% of one core or more than 5 MiB additional working set per extra idle tab warrant investigation. These are engineering triggers, subject to repeated measurement and shared-page noise. Require correct outputs, no new permissions, no test secret in persisted plaintext or unintended transfers, and passing regression suites. Optimize a measured cost and rerun. No store or release work.

## Ownership and acceptance

The integration owner handled browser measurement, extension changes, final Rust review and documentation. A separate contributor focused on Rust performance and tests. Two read-only reviews covered data protection and measurement design.

- [x] Measure baseline and optimized builds.
- [x] Review security boundaries and resolve confirmed defects.
- [x] Run regression matrix and document limits.

### Dispatch review

[Transfer](../docs/research/findings.md#p6-egress), [freshness](../docs/research/findings.md#p7-stale-response) and [host checks](../docs/research/alternatives.md#p6-boundary) require an approved draft and destination at dispatch. The encrypted budget write introduces a wait after approval. Pause that write in a disposable worker, edit the draft and require zero receiver calls. Recheck the bound field, source and grant after reservation, cancel on watcher loss and undo unused reservations within the serialized queue.

### Reproduction

Use Node 24, Python 3.13 with Playwright 1.64.1 and psutil 7.1.0, installed Chrome and the P0 release toolchain. Build ac729cc separately with `npm.cmd run build` and preserve its dist as target/p10-base. Rebuild the candidate. Keep both packages unchanged during measurement.

```powershell
node tests/lookup.mjs target/p10-base
python tests/performance.py --package target/p10-base
python tests/performance.py --package target/p10-base --cold --trials 5
python tests/performance.py
python tests/performance.py --cold --trials 5
```

[Local dictionary decisions](../docs/research/findings.md#p2-edit) and the [dictionary probe](../docs/research/alternatives.md#dict) motivate testing all six packaged dictionaries in WASM. Compare identical known answers and generated edits, preserve precedence and ambiguous results. Reuse a single candidate string per correction, keeping it off persistent storage. Alternate baseline and candidate order over ten timed batches after two warmups.

Each normal trial alternates clean and extension order between trials, grows from one to fifty tabs and keeps the original editor active for sampling. The loaded arm enables automatic local correction. No model or vault is configured. Record first x and then first Space in first_ms. The separate --cold run starts with Space on a prefilled typo in a fresh profile. Event timestamp to the first animation callback seeing the expected text excludes browser launch, focus and physical display. Each warm pair is median and nearest-rank p95 over 25 keypresses. Chrome process IDs come from CDP. Sum Windows working sets, including shared pages, and CPU time across a stable process set for three seconds after three seconds of settling. Short samples cannot establish sustained utilization or peak private memory. Other processes can affect timing.

## Security review

Two independent reviews traced manual send and completion across the popup, worker, encrypted ledger and content script. The first also examined vault and native caller checks, session recovery and selective sync. No additional confirmed defects in that review scope. The audit covers application controls and their tests. It does not certify external services, dictionary supply chains or cryptographic primitives.

On ac729cc the synthetic receiver got an obsolete masked POST when the draft changed during the encrypted reservation. The worker now rechecks permission, active source, field identity, exact text and scoped context after the write. It tests cancellation before and after the last field read. There is no further asynchronous wait before starting fetch. Checks in separate Chrome processes cannot form an atomic snapshot. A change can still race the final IPC response.

A rejected dispatch restores the previous accounting state in the same serialized queue. Lock, worker loss or write failure can leave a conservative hold. Once dispatch starts, unresolved usage remains reserved under [P8](P8-budget.md#p8r). Disconnecting a manual completion watcher now aborts its fetch. The receiver can already have the body.

Reproduce with tests/models.py (pause model encryption and separately pause the final tab query, verify zero POSTs and zero attempts), tests/budget.py (simulate grant loss after a priced reservation and retry with exactly one request's budget) and tests/completions.py (hold the loopback response until an input event disconnects the watcher). The literal marker scan checks captured console messages and UTF-8/UTF-16LE bytes in closed profile files. It cannot detect encoded or compressed copies. No real credentials or paid requests.

## Results

20 December 2026, Chrome 159.0.8154.108 on Windows, UMB 0.11.0. [All 56 records](../docs/research/P10-chrome.jsonl) include matched clean controls for each series. The table gives medians of three trials. Times are milliseconds, with each pair showing the median and p95 within trials. Clean Space inserts a space. UMB Space also changes hlelo to hello.

| Build | Tabs | Typing | Space | Summed MiB | Idle CPU, % of one core |
| --- | ---: | ---: | ---: | ---: | ---: |
| ac729cc | 1 | 2.6 / 2.9 | 2.6 / 2.8 | 562.0 | 0.93 |
| ac729cc | 10 | 1.7 / 4.0 | 2.4 / 2.7 | 1102.5 | 1.44 |
| ac729cc | 50 | 0.9 / 3.2 | 2.4 / 6.6 | 3475.4 | 2.68 |
| Clean alongside 0.11.0 | 1 | 2.0 / 33.7 | 2.4 / 2.9 | 427.8 | 0.81 |
| Clean alongside 0.11.0 | 10 | 1.5 / 3.7 | 2.2 / 2.9 | 939.7 | 1.29 |
| Clean alongside 0.11.0 | 50 | 0.7 / 3.8 | 2.3 / 4.6 | 3152.4 | 2.71 |
| 0.11.0 | 1 | 2.2 / 4.4 | 2.6 / 6.9 | 557.4 | 0.88 |
| 0.11.0 | 10 | 1.2 / 2.9 | 2.1 / 5.7 | 1103.2 | 1.35 |
| 0.11.0 | 50 | 1.2 / 3.7 | 4.7 / 7.1 | 3480.6 | 2.54 |

Compared with its clean control, 0.11.0 added 129.6 MiB at one tab and 328.2 MiB at 50, about 4.05 MiB per additional tab across that interval. Idle differences ranged from −0.17 to +0.07 percentage points. No median warm overhead exceeded the investigation thresholds. Very small negative deltas and the high clean one-tab p95 illustrate noise. The first-key Space median and sample p95 over five new profiles went from 271.0 / 283.9 to 300.8 / 399.8 ms. Corresponding clean controls were 19.8 / 41.2 and 32.6 / 67.5 ms. The candidate had slower first corrections in this series. The small samples, simultaneous regression work and variable controls do not establish a causal change or a general browser speedup.

The candidate generator now slices UTF-8 at character boundaries and reuses a single string for swaps, duplicate removal and insertion. Identical adjacent letters skip a redundant lookup of the already rejected original. A review caught an intermediate two-letter deletion. A regression with both helo and hello in the dictionary requires helllo to produce hello. The packaged builds agreed on all 64 generated variants.

A one-off native allocation probe counted 12,205 versus 11,484 allocation or reallocation calls (5.9% fewer). The local target/p10-alloc.rs used rustc -O, both typing modules, the same debug spellbook artifact and a counting wrapper over System, resetting after warmup for each of the eight words in tests/lookup.mjs. This includes dictionary internals and does not measure WASM heap size. Three paired WASM runs of 800 corrections gave median batch times of 159.60 → 145.19, 106.37 → 106.50 and 114.98 → 116.56 ms. The allocation reduction is measurable. Wall-clock gains were inconsistent.

Build, `cargo fmt --all --check`, `cargo clippy --all-targets --all-features --locked -- -D warnings`, `ruff check tests` and `npm.cmd test` passed. The final tree passed 17 core, nine native and 33 Node tests. WASM linear memory was 30,277,632 bytes in the six-dictionary test. The browser permission list did not change.

Run `python tests/<name>.py` for chrome, dictionary, sessions, vault, models, completions, budget, portability and sync_profiles. All nine passed, including offline NetLog checks, tab and editor scenarios, forced worker stops, crash recovery, actual current-user DPAPI messaging and removal of the temporary host registration. The synthetic key scan passed. See the [unattached idle experiment](../docs/research/alternatives.md#p10-idle) for `node tests/idle.mjs`. Model tests used loopback and simulations. Prompt API reported unavailable. Cross-device Google transport, real cloud billing, physical lock and interactive grant dialogs remain unverified. Next is P11.R. No publication.
