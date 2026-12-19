# R0 — research before design and implementation

Research completed on 19 December 2026. [Index](../docs/research/sources.md) · [Alternatives and experiments](../docs/research/alternatives.md) · [Findings](../docs/research/findings.md). Gather evidence for UMB before refining the architecture, MVP specification and P0 plan. R0 excludes product code. Start with the preliminary review in JOURNAL.md.

## 1. Build a project and feature reference library

Group JOURNAL.md decisions by feature. Connect each question to sources, conclusions, limitations and verification. Keep shared material separate. Look for textbooks, chapters, courses, official guides, articles, research, talks, engineering reviews, real examples, tests, issues and regression analyses. Include successful techniques, subtle constraints and failed approaches.

| Area | Research questions |
|---|---|
| Project | Extending familiar Chrome controls, minimizing permissions and working offline without a required app or server |
| P0 | MV3 lifecycle, CSP, Rust/WASM and TypeScript boundary, core loading and cross-tab communication |
| P1 | Timed discarding, protecting input and playback, duplicates with different state |
| P2 | Six languages, dictionary licenses, layouts, Unicode, IME, undo and caret preservation |
| P3 | Window snapshots, startup failures and races, interaction with Chrome recovery |
| P4 | Windows key storage, Native Messaging, encryption before unlock, recovery and trust boundaries |
| P5 | Frequency, reversals, false corrections and personal dictionary evaluation |
| P6 | Provider contracts, local models, domain restrictions, masking and transfer confirmation |
| P7 | Suggestions in plain fields and contenteditable, context, Tab, latency and stale response cancellation |
| P8 | Request pricing and limits, incomplete cost data and typing speed adaptation |
| P9 | Localization, accessibility, onboarding, portability, Chrome Sync and version conflicts |
| P10 | Reproducible Chrome tests on Windows, memory, latency, failures and privacy checks |
| P11 | Source builds, dependency licenses, store policies, extension and local component distribution |
| After MVP | Platform, restricted agent, personalization and workspaces. Record only choices affecting current architecture |

For each reference, record the URL, author or organization, review date, applicable version, specific chapter or section and a brief original summary. Check advice against current primary documentation and code. Flag contradictions and gaps. Explain each recommendation’s purpose, cost and applicability test for UMB.

## 2. Review existing implementations

Start with all eight extensions from the interview. Use these links and descriptions as leads. Recheck repository status and licensing.

- [OpenBrowse](https://github.com/openbrowse-ai/openbrowse) — providers, permissions, tabs and agent boundaries.
- [GhostTyper](https://github.com/chirag127/ghosttyper-bs-ext) — completion rendering, caret, cache and Tab handling.
- [SuggestPilot](https://github.com/Shantanugupta43/SuggestPilot) — context sources and data volume.
- [Autocomplete AI](https://github.com/coderpr0grammer/autocomplete-ai) — input fields and user data.
- [AI Homepage](https://github.com/ThariqS/ai-newtab) — history-based personalization and privacy.
- [OpenSidekick](https://github.com/esterhuizen/opensidekick) — tab interaction, local models and permissions.
- [Nanobrowser](https://github.com/nanobrowser/nanobrowser) — task execution, tab isolation and error recovery.
- [WhatsApp Autocomplete AI](https://github.com/mehul-v0/Whatsapp-Autocomplete-AI) — conversation selection, fragile selectors and licensing.

Fill gaps, especially tab discarding, session recovery and local correction. Record version or SHA, license, permissions, data flow, specific code links, known problems and implications for UMB. Distinguish author claims, source inspection and runtime observations. Use separate test profiles and synthetic data. Explain blocked runs. Describe only the idea until reuse rights are verified.

## 3. Deliverables and completion criteria

- docs/research/sources.md indexes shared topics and P0–P11. Each entry has a source and conclusion or an explicit gap with a reason.
- docs/research/alternatives.md covers the original eight projects and additional examples. Explain what to adopt, change or reject and why.
- docs/research/findings.md records techniques, risks, open questions and checks for future plans. Flag findings that require reconsidering interview decisions.
- JOURNAL.md records verified results and unknowns. Then proceed to detailed design and P0 planning. Discuss scope changes with Pavel.

<a id="r0-references"></a>
## 4. Citing research in subsequent work

R0 requires a stable anchor, primary source or reproducible experiment, conditions and limitations for each applicable finding. Stage plans must trace decisions to evidence. Update links when moving entries.

Illustrative plans/ entry pending research

> P7. Discard a suggestion if the draft changes after the request. Evidence — `../docs/research/findings.md#p7-stale-response`. Users may keep typing before the response arrives. Delay the first response, change the text and verify that the stale completion never appears.

This example counts as evidence only once the finding is verified.
