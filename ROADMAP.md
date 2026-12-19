# Unfuck My Browser — roadmap

Start with [R0 research](plans/R0-research.md). Before detailed design and P0, gather project-wide and feature-specific evidence and examine existing implementations and practices. R0 completed on 19 December 2026. [Findings and open questions](docs/research/findings.md). Next is the P0 plan. MVP implementation has yet to start. See JOURNAL.md for decisions and open questions.

## 1. MVP for Chromium on Windows

- Typing. Local spelling and keyboard layout correction, personal dictionary, Tab completions, context and rules. Target six languages for input and UI.
- Tabs. Timed discarding with exceptions, duplicate management, window snapshots and crash recovery.
- Models. One active provider, local and cloud options, built-in model where available. Control site access, requests and spending.
- Protection. Master password or OS storage, automatic locking, recovery, sensitive field filtering and masking with confirmation.
- UI. Popup, settings, inline suggestions, optional onboarding with a demo field. Data portability and sync for nonsecret settings.
- After the functional MVP, measure, optimize and assess release readiness. Publication requires separate approval.

### Implementation order

- P0 — extension foundation, Rust, WASM, build and basic UI.
- P1 — automatic tab discarding, exceptions and deduplication.
- P2 — local autocorrection and keyboard layout correction.
- P3 — session manager and crash recovery.
- P4 — encryption, master password and Native Companion.
- P5 — personal dictionary and learning.
- P6 — model integration and outbound data protection.
- P7 — AI completions, context and rules.
- P8 — cost controls and adaptive behavior.
- P9 — localization, import, export and onboarding.
- P10 — optimization, comprehensive testing and security audit.
- P11 — public release preparation.

In P3, test saving and restoring synthetic tabs in a separate Chrome profile. In P4, integrate protected storage and repeat crash recovery, including writes before unlock. Enable user session persistence only after protection is configured.

## 2–4. Directions after the MVP

2. Extensible platform.
3. General-purpose agent with limited privileges.
4. Personalization and recommendations.

Sessions evolve separately, starting with named sets, then workspaces and eventually grouping tabs by project.

## Planning a major stage

Record goals, boundaries, testable criteria, real-world verification and unresolved questions in plans/. Explain the reasons and consequences of important decisions. File presence alone does not demonstrate readiness.
