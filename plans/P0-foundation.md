# P0 — extension foundation and first Rust call in Chrome

19 December 2026 · P0 complete. [Build and results](#results). [Roadmap](../ROADMAP.md) · [Pavel’s decisions](../JOURNAL.md), questions 24–29 and 37–39.

## User outcome

In a separate Chrome profile on Windows, load unpacked UMB, open the popup and run a local core check. See a result or a clear error. Open settings from the popup and repeat after stopping the worker. No network, key, account, site access or installed Windows component is required.

**P0 scope.** Build, minimal popup and settings, messaging, one Rust call through WASM and reproducible checks. Exclude page reading, tab collection, dictionaries, correction, persistent storage, models, encryption, Native Companion, sync and publication. This technical diagnostic leaves the final MVP design open.


<a id="p0-research"></a>
## P0.R — research before implementation

**Inputs.** Check the branch and changes, reread the [first R0 experiment](../docs/research/findings.md#p0-start) and inventory Windows, Chrome, Rust/Cargo, WASM targets, glue generator, TypeScript and test tools. Separate installed tools from prerequisites and record reproducible versions.

| Question | Comparison or check | Required outcome |
|---|---|---|
| How should we build? | Compare direct TypeScript compilation and local modules with bundling. Check paths, types, wasm-bindgen CLI/library compatibility and dependency pinning. [WASM](../docs/research/sources.md#p0) · [Build](../docs/research/sources.md#p11) | Selected approach, versions, setup, build and test commands, output directory and specific reasons for any bundler. |
| Where should the core load? | Check the wasm-bindgen example in an MV3 module worker, loading methods, CSP and reinitialization. An HTML example alone is insufficient. [Lifecycle and CSP](../docs/research/sources.md#p0) | Package loading, minimum policy, readiness and failure signals, remaining Chrome checks. |
| What does the first call prove? | Choose a small deterministic Rust operation on synthetic text. Specify two distinct inputs, expected replies, an invalid message, sender checks, popup closure and timeout. [First call](../docs/research/findings.md#p0-start) · [Trust](../docs/research/sources.md#scope) | Protocol examples and a test distinguishing real Rust from a UI constant. |
| How do we verify permissions and offline operation? | Check Chrome popup, settings and worker declarations, each permission, final manifest and traffic observation. [Least privilege](../docs/research/sources.md#scope) | List allowed capabilities. Aim for zero API and host permissions. Justify exceptions before inclusion. |
| How do we reproduce failure? | Check worker termination and restart detection, two clients and missing WASM. [Browser tests](../docs/research/sources.md#p10) · [Probe limitations](../docs/research/alternatives.md#probe) | Separate regular Chrome and automated procedures, restart signal, profile isolation and cleanup. |

**P0.R deliverable.** For each row, document the choice, rationale, specific R0 link, tested version, limitation and acceptance method here. Add new evidence and experiments to [sources](../docs/research/sources.md#p0) or [findings](../docs/research/findings.md#p0-start). Link from the journal without repeating the research.

- [x] P0.R complete. Each question has a verifiable decision or explicit blocker. P0.1 can start. Implementation-dependent hypotheses are linked to tests below.

## Architecture and responsibilities

The [R0](../docs/research/findings.md#p0-start) hypothesis uses one WASM instance per worker lifetime. Two interfaces share the core at the cost of messaging and cold reloads. Large dictionary placement remains a P2 question.

| Area | Responsibilities and boundaries |
|---|---|
| crates/umb-core/ | Pure Rust operation and tests without DOM, Chrome or Windows APIs. |
| crates/umb-wasm/ | Export the operation and convert JS/WASM boundary data. The core computes the result. |
| extension/ | Manifest V3, popup, settings, TypeScript, message validation, worker lifecycle and packaged WASM loading. |
| scripts/ and root | Repeatable build, package checks, instructions and version pinning. |
| tests/ | End-to-end scenarios, synthetic data and isolated profiles. |

Implementation was sequential. Independent read-only review covered extension/, scripts/build.mjs, crates/ and dist/.

## Implementation after P0.R

### P0.1 — build and package contents

- [x] Document Windows setup from a clean checkout. Create a two-library Rust workspace, minimal TypeScript build and manifest. Omit an empty Native Companion.
- [x] Document one build command from the root. Produce an unpacked extension in a separate directory. Remove stale artifacts and stop on any error.
- [x] Verify manifest resources exist, executables are local and sources and temporary profiles stay outside the package. Check final permissions and CSP against P0.R.

Evidence — [MV3 requirements](../docs/research/sources.md#p0) and [dependency pinning](../docs/research/sources.md#p11). Checks A and G. Byte-for-byte release archive reproducibility remains in P11.

### P0.2 — Rust and the WASM boundary

- [x] Implement the P0.R operation in umb-core. Specify results for two strings, empty input and Cyrillic with emoji. Decide empty input validity before testing.
- [x] Export through umb-wasm. Compare core and compiled module on identical examples. Include generated JS and WASM in the P0.1 build.
- [x] Verify that changed input changes the answer as expected. Never substitute TypeScript computation on loading failure.

Evidence — [first end-to-end experiment](../docs/research/findings.md#p0-start) and [text boundaries](../docs/research/sources.md#p2). Checks B and F.

### P0.3 — worker and messages

- [x] Register listeners before asynchronous loading. Validate sender, type and shape before calling the core. Reject client-supplied paths and request destinations.
- [x] Match requests and replies by ID. Share one initialization across simultaneous first calls in a worker. Allow the next call to retry after failure.
- [x] Prevent indefinite waits and stale results after client closure, disconnection or restart. The next explicit check must work without clearing data.

Evidence — [lifecycle](../docs/research/sources.md#p0) and [access boundaries](../docs/research/sources.md#scope). Checks C–F.

### P0.4 — two interfaces

- [x] Include a check button, visible result and settings navigation in the popup. Allow retesting from settings. Omit controls for unavailable features.
- [x] Distinguish idle, pending, success and error. Allow retry. Use fixed samples without reading the active page.
- [x] Navigate both interfaces by keyboard, check visible focus and readable errors and close the popup during a request.

Evidence — [P0 scenario](../docs/research/findings.md#p0-start), [keyboard](../docs/research/sources.md#p7), journal questions 28 and 31. Checks C, E and F.

<a id="acceptance"></a>
## P0.5 — acceptance

[Results A–G](#results) and commands follow below.

| ID | Procedure | Pass condition |
|---|---|---|
| A | Build on Windows from a clean checkout and repeat after deleting the output. | Both builds follow the instructions and include all local resources and WASM. |
| B | Run Rust unit tests and call compiled WASM separately from JS. | Matching inputs produce consistent results. Boundary errors are distinguishable from success. |
| C | Load the package in a fresh installed Chrome profile, block networking, open the popup, run the check, open settings and repeat. | Expected replies without keys, host, account or site access. Both screens support keyboard navigation. |
| D | Stop the worker, verify termination and check from open settings. Separately send two different requests concurrently from two extension pages on cold startup. | Confirm a new start and both results with matching IDs. Verify single loading through observation or a test counter. |
| E | Send an invalid message, close the popup before the response and reopen. Separately simulate disconnection and a late stale response. | Reject invalid calls before the core. No hangs or mismatched results. New request succeeds. |
| F | Remove WASM from a separate package copy and reload. Restore and repeat. Simulate a transient load failure in the same worker. | Visible missing-module error, real result after recovery and successful retry after a transient fault. |
| G | Inspect final manifest, CSP, assets and UMB network activity during C with traffic observation enabled. | No remote code, ordinary unsafe-eval, page injection, extra permissions or external requests. Distinguish local WASM loading from network traffic. |

Report Chrome for Testing automation, simulations and manual installed Chrome runs separately. D requires actual worker termination. Closing the popup proves nothing about it. Offline success alone cannot exclude attempted transfers in G. [R0 methodology](../docs/research/sources.md#p10).

## Completion and handoff

- [x] P0.1–P0.4 complete. Project documentation provides reproducible setup, build, unit and browser test commands.
- [x] Results attached for A–G. Leave unverified criteria open. Critical permission or transfer changes require independent review under [project rules](../AGENTS.md).
- [x] Journal links to results, limitations and P1.R. Local commit contents checked separately. Publication excluded.

**Outside P0** — final dictionary placement, editing mechanism, store packaging and GPLv3 only/or-later. Defer these decisions.

### P0.R decisions · 19 December 2026, before implementation

1. Windows 10.0.26300, Rust/Cargo 1.97.1 MSVC, Node 24.19.0, npm 11.17.0. Added wasm32-unknown-unknown and selected local wasm-bindgen-cli 0.2.130 to match the library. TypeScript 7.1.2 and @types/chrome 0.3.10 via npm. [ES modules](../docs/research/sources.md#p0) let tsc preserve static .js paths. Bundling could combine dependencies, but there are no runtime npm imports or asset transformations. npm ci and npm run build produce dist with content checks and [lockfiles](../docs/research/sources.md#p11). A/B test compatibility.
2. [Cold startup](../docs/research/findings.md#p0-start) — static --target web glue import, shared Promise and reset on failure. [MV3](../docs/research/sources.md#p0) — default-src 'self', script-src 'self' 'wasm-unsafe-eval', object-src 'none'. Zero permissions, action.default_popup and options_page. C/D/F/G verify loading and recovery.
3. [Messaging boundary](../docs/research/sources.md#scope) — only our popup and settings, exactly `{type:"count",id:UUID,text:string}`, up to 128 UTF-16 code units. Return the [scalar count](../docs/research/sources.md#p0-run) in {id,count}. UMB → 3, `Привет 👋` → 8, empty string → 0. Reject numeric text before the core. Core failure returns {id,error:"core"}, invalid requests get {error:"invalid"}. Five-second timeout, one active check per UI and no display of mismatched IDs. Checks B/E.
4. [Method](../docs/research/sources.md#p10) and [R0 limitations](../docs/research/alternatives.md#probe) — Python Playwright 1.64.1, separate temporary profiles. Load via chrome://extensions in Chrome 159 and flags in Chrome for Testing 156. Check real popup, keyboard, NetLog and network blocking. Verify target disappearance and new startup time. Test counters and failure separately in Node. Remove only temporary copies and profiles. Record exact commands and versions in A–G.

<a id="results"></a>
## Build and results A–G · 19 December 2026 · UMB 0.1.0

Windows x64, MSVC Build Tools with Windows SDK, rustup and Node as specified in P0.R. Run PowerShell from the repository root. Installing dependencies requires network access.

~~~powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked --root .tools
npm.cmd ci
npm.cmd run build
npm.cmd test
cargo fmt --check
cargo clippy --all-targets --all-features --locked -- -D warnings
~~~

For a manual run, open chrome://extensions in a separate profile, enable Developer mode and load dist as an unpacked extension. Open Unfuck My Browser from Extensions. Select Check (Проверить), then Settings (Настройки) and Check again. Expect 3 and 8. To test cold startup, stop the extension worker in chrome://serviceworker-internals and repeat from settings.

Automation uses Python 3.13 and [headless Chrome](../docs/research/alternatives.md#p2-headless). The second command tests installed Chrome via the debugging pipe. The third accepts the full Chrome for Testing chrome.exe path and loads the extension with launch flags. Both runs use temporary profiles and disposable dist copies. Neither requires a folder picker or desktop interaction.

~~~powershell
python -m pip install playwright==1.64.1
python tests/chrome.py
python tests/chrome.py "C:\path\to\chrome-win64\chrome.exe"
~~~

- **A.** Exported a clean index via git checkout-index --all to a new directory. UMB_BINDGEN pointed to the installed .tools/bin/wasm-bindgen.exe. npm ci and two builds passed. Each build deletes old dist and extension/generated before generation. Formatting and Clippy passed. Cargo warned about future incompatibility in buf_redux 0.8.4 and multipart 0.18.0 during CLI installation. Neither appears in UMB’s Cargo.lock.
- **B.** One Rust and three Node tests passed. Rust and real WASM used the same five examples, including empty input, Cyrillic, emoji and a combining mark. Corrupt bytes produced CompileError. Retrying with a valid module succeeded.
- **C.** Installed Chrome 159.0.8154.108 via chrome://extensions and Chrome for Testing 156.0.8078.4 via flags. Both runs were automated. action.openPopup opened the real popup. Tab and Enter, visible focus, result 3, navigation to settings and result 8 all passed. Offline context, blocked DNS and unreachable local proxy. Windows networking stayed enabled. No separate manual run.
- **D.** Stopped the worker twice via CDP in each browser and confirmed disappearance and increased performance.timeOrigin. Open settings returned 8. Two pages after the second stop received 8 and 3 with matching IDs. A Node fetch counter confirmed one load for the parallel pair. [Why we check time and reuse the generated cache](../docs/research/sources.md#p0-run).
- **E.** Both browsers rejected an invalid type. Closed the pending popup while the debugger paused the worker. A new popup returned 3. Node covered rejection before fetch, disconnection, wrong ID, timeout and late response.
- **F.** Removed WASM from a copy and reloaded in both browsers. A visible error suggested retrying. Restoring the file and reloading returned 8. Node simulated one fetch failure and successful retry in the same handler.
- **G.** Checked files, manifest and CSP. No API or site permissions, content scripts or remote code. Playwright and CDP observed local WASM loading during C and no external UMB requests. NetLog alone missed the local load. Findings apply to this scenario. Independent static review found no access boundary issues. Removed a redundant Promise cache after review and reran tests.
