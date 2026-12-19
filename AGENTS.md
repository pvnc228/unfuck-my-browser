# Unfuck My Browser (UMB)

## Publication language

Write all commit subjects and bodies in English. Use English for every document intended for publication, including README files, contributor instructions, the journal, roadmaps, plans, research, specifications, pull requests and release notes. Keep exact test inputs, quoted UI labels and code intact when translating would change their meaning. Before committing or pushing, check the documentation and commit messages for compliance. This rule does not set the language of user conversations or localized product interfaces.

## Getting started

Before detailed design and P0, check [R0](plans/R0-research.md) status in JOURNAL.md. Complete the research plan first, then use its findings in the relevant stage plans.

1. Check Pavel’s latest message for the current task. Respect stage boundaries and read-only instructions.
2. Read ROADMAP.md, recent JOURNAL.md entries and the current stage plan in plans/ if one exists. The journal is chronological. Later decisions refine earlier ones. A proposal alone does not imply approval.
3. Check git status --short --branch, git diff and git diff --cached. Preserve others’ changes. For parallel work, record owners and affected files in the plan. Agree on boundaries before editing overlapping files.
4. Verify build and test commands against the current files. Assume no access to chat history, a particular model, a plugin or a private environment.

## Justifying implementation choices

When Pavel specifies the outcome and leaves the method open, first read the relevant R0 [stage findings](docs/research/findings.md), [primary sources](docs/research/sources.md) and [source reviews and experiments](docs/research/alternatives.md). This includes intermediate choices such as libraries, algorithms, Chrome permissions, storage and verification methods.

Record the decision, a direct link to the specific R0 finding, its relevance to UMB and how to verify it in the task plan or, if none exists, JOURNAL.md. See the [citation rule and example](plans/R0-research.md#r0-references). For read-only work, give the rationale in the response. A directory link alone is insufficient. One entry can cover several steps with the same rationale.

If a finding is missing, outdated or inconsistent with the code, check a primary source or run a reproducible experiment. Record the result and limitations in the relevant R0 document before applying the decision. Label hypotheses when evidence is incomplete. Discuss scope changes with Pavel first.

During review, check that the cited material supports the choice and compare it with actual verification results.

## Project boundaries

UMB extends an existing Chromium installation on Windows. Local features work without a model, project account, project server or additional application.

- extension/ — UI, DOM, Chrome APIs and WASM integration.
- crates/umb-core/ — shared application logic in Rust. Separate decisions from browser and OS calls.
- crates/umb-wasm/ — boundary between the core and extension.
- crates/umb-native/ — optional Windows component for OS storage via Native Messaging.
- tests/ — end-to-end scenarios. scripts/ — reproducible commands. docs/ — decisions and specifications. plans/ — major work plans.

## Implementation and verification

Work locally. Do not create or modify files on drive G without Pavel’s explicit approval. Choose the simplest solution, reuse existing code and fix root causes. Add interfaces and settings only for concrete needs.

Use fictional messages and test secrets. Keep keys, conversations and personal URLs out of logs, fixtures, reports and commits. Use a separate test profile for browser checks. Never send personal data to external models for testing.

Verify the entire changed path. Reproduce browser features in Chrome. For Windows integration, verify actual communication with the local component. Report unit tests, simulations and real runs separately. Explain unavailable checks and residual risks.

Critical changes to secret storage, permissions, data transfers and session recovery require independent review. Give the reviewer the scope, invariants and reproduction commands. Check findings against the code and tests.

## Handoff

Update JOURNAL.md after substantive work. Record changes, checks and results, open questions and the next step. Mark completed criteria and explain key decisions in the stage plan. Keep enough context in the repository for another developer to continue without chat history.

At each agreed stage boundary, inspect the local commit. Exclude unrelated changes. Pavel is the author. Never add AI attribution or session links. Never bypass Git hooks. Publication, pushes and releases require separate instructions.
