# P8 · Cost controls and adaptive pause

## P8.R

- [x] Reconcile [Pavel's decisions](../JOURNAL.md) on lines 98–102 with [R0 budget](../docs/research/findings.md#p8-budget), [usage contracts](../docs/research/sources.md#p8) and [code review and public GET](../docs/research/alternatives.md#p8-probe). No independent token dashboard, response analytics, third-party price lookup or new permissions.
- [x] Count every admitted generation attempt across providers before dispatch, including retries and failed attempts. Exclude preview and warmup. Use rolling 60 seconds, UTC day, Monday week and calendar month. Blank limits disable control. Keep totals and short-lived timestamps encrypted with model settings under the existing single worker queue. Reject clock reversal. Never hold the queue over fetch.
- [x] Monthly USD estimate across cloud providers. Use manual rates per million and a user-confirmed maximum input token count (full model context recommended). Offer explicit OpenRouter import into empty fields only. Clear quotes on provider, base or model changes. Reserve maximum input plus 1024 output at admission, rounding up to microdollars. Without bounds or rates block budgeted calls. Keep unresolved reservations through errors, worker loss and lock. Unbounded missing costs prevent subsequent budgeted sends that month. Settle complete usage with original prices. This controls estimates within the configured contract, never the provider invoice.
- [x] Extend [P7 timing](P7-completions.md#results) in adaptive mode only. Two consecutive visible dismissals by Escape or continued typing double delay, four triple it. Successful Tab resets. Keep feedback in document memory. Timing is provisional.

## Acceptance and ownership

Primary owns all edits and sequential Chrome runs. Independent Terra review is read-only. Verify Rust arithmetic and delay, WASM and provider fixtures, competing admissions, retries, UTC boundaries, incomplete totals and repricing. Exercise limits, persistence and adaptive timing in disposable Chrome. Repeat P7 regression commands and inspect the local commit. No live paid requests or publication.

## Using P8

Unlock the vault and open model settings. The totals are a snapshot on open or save. Enter optional minute and daily limits across all providers. Set a monthly cloud budget in USD and enter both rates in USD per million tokens, including zero for free tiers. Enter the full input window. For OpenRouter choose the compatible API with base `https://openrouter.ai/api/v1` and an exact model ID. Use the import button to fill empty fields, review the values and save. No automatic refresh. Check for tiered fees, routing changes and special cache pricing. A missing usage report can consume the whole reservation. An unpriced call without a budget can leave that month's spend unknown. Limits apply within this profile and depend on its clock.

## Results

- [x] UMB 0.9.0. No permission additions. [P8 evidence](../docs/research/alternatives.md#p8-results) covers the public pricing probe, two Chrome tabs sharing one remaining reservation, settlement and browser restart.
- [x] Independent review identified rejection of explicit zero prices. Reproduced the failing test, corrected validation, lookup and zero reservations, then verified paid and free rows.
- [x] Run `npm.cmd run build`, `cargo fmt --all --check`, `cargo clippy --all-targets --all-features --locked -- -D warnings`, `npm.cmd test` and `ruff check tests`. All passed, including 21 Rust and 27 Node tests. Fixtures cover UTC rollovers, missing or inconsistent usage, delayed settlement, repricing, free rates and retry.
- [x] Chrome 159 passed the chrome, dictionary, sessions, vault, models, completions and budget scripts under tests/ with Python. Real Windows DPAPI communication and loopback delivery passed. Native host removed. Simulated inference covered automatic daily denial, adaptive delay and Tab reset. No live model invocation or paid traffic in P8. Next is P9.R.

## Cache read rate

Use [provider accounting](../docs/research/sources.md#p8-cache) and [reserve before dispatch](../docs/research/findings.md#p8-budget). Optional cached input pricing defaults to the regular rate. Zero means free. Reserve at the higher rate, split the reported total once and round the combined cost once. Keep the reservation for inconsistent counts or separately priced cache writes. Verify all three formats, import, persistence and settlement.

Verified with 22 Rust and 28 Node tests, formatting, Clippy, Ruff, build and python tests/budget.py in Chrome 159. The synthetic response reported two cached prompt tokens and three output tokens. Rates of USD 0.50 for reads and 2 for output per million settled to USD 0.000007. The manual rate survived restart. OpenRouter metadata import used a fixture.
