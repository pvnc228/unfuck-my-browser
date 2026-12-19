# P3 · Session history and recovery

## P3.R

- [x] Can startup prove a window is missing? [API review](../docs/research/sources.md#p3), [startup comparison](../docs/research/alternatives.md#tsm) and [Chrome probe](../docs/research/alternatives.md#p3-run) show no reliable completion signal. Compare ordered URL and pin sequences as a multiset of windows in Rust. Match exact windows first. Block unmatched overlapping windows for manual inspection. Preview, then recheck and open one missing window per confirmation. Never close tabs. Check late windows, partial matches, repeats and a second crash.
- [x] What survives interruption? Following [R0](../docs/research/findings.md#p3-reconcile), keep five recent distinct consecutive states plus a protected recovery target across startup and retries. Five is a provisional test bound. Use an [IndexedDB transaction](../docs/research/sources.md#p3-store) for complete state replacement and storage.session for the launch marker. Verify rollback and process restart. Save only nonempty stable observations. Explicitly release the protected target when done.
- [x] What can be stored? [Roadmap](../ROADMAP.md) restricts P3 to synthetic tests. Wire the manager and options controls only in a disposable build copy. Accept an exact finite fixture alphabet, including on read. Exclude incognito and all other addresses. No new permissions. P4 owns user storage and unlock. Named sets and workspaces are later decisions.

## Acceptance

- [x] A. Automatic history, retention, interrupted publication, session boundary and exclusion tests.
- [x] B. Real Chrome native restore on and off, pins, repeated URLs, late arrivals, stale and repeated requests, crash during recovery.
- [x] C. Regression build, Rust, WASM, Node, Chrome and independent review. Primary developer owns edits. Reviewer reads the diff only.

## Results

19 December 2026. Run npm.cmd run build after [P0 setup](P0-foundation.md), then npm.cmd test, python tests/chrome.py and python tests/sessions.py. The regular 0.4.0 package contains the pure WASM comparison only. The build moves the session modules to target/p3. The last command adds them to a temporary copy, opens options and uses only https://umb.invalid/a through /f for saved tabs. Chrome's resolver and proxy are isolated. No user activation switch or extra permission.

- A. After 250 ms without a tab event, two matching populated reads can publish a nonempty version. The worker serializes writes and recovery. An explicit IndexedDB abort after put preserved the original. Five recent versions and a separate protected original survived churn. An out-of-set URL was excluded. Private flags and a query suffix were injected at the API boundary. No live incognito profile. A crash before publication can lose the latest changes. Empty states intentionally leave the last nonempty snapshot available.
- B. Installed Chrome 159.0.8154.108 recovered both windows natively after a clean restart with restoration enabled. Three forced browser exits exercised restart without the flag, a second crash between windows and interruption after actual creation before pinning. The harness explicitly clears remaining fixture tabs when testing missing windows. It checks stale previews, concurrent commands, exact counts, UI recovery and a persisted pending action. A first late-arrival check raced blank tabs. Added another observation after 250 ms. A pre-pin crash check based on tab count timed out on restart. The final harness waits for the intercepted create result and reads the pending record before terminating the browser. Three consecutive final runs passed.
- C. Six Rust and ten Node tests passed, including generated WASM. Formatting, Clippy with warnings denied, Ruff, build and P0–P2 Chrome checks passed. Independent static review found premature completion after API success. Recovery now verifies actual tab IDs within the new window, addresses, order, pins and the entire observed window multiset before clearing the pending action. Recheck found no additional blocker.

Chrome can create a matching window between the final read and creation or after verification. A competing create injected into that gap produced an extra window and blocked further actions until explicit acknowledgement. UMB never deletes the extra window. An interactive crash prompt, power loss and arbitrary user URLs remain untested. P4.R must address protected writes and recovery before enabling personal history.
