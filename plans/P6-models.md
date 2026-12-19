# P6 · Model access and outbound protection

## P6.R

- [x] Compared journal questions 10, 11, 17–18, 31–33 with [transfer rules](../docs/research/findings.md#p6-egress), [API contracts](../docs/research/sources.md#p6), [excessive reading](../docs/research/alternatives.md#suggest) and [Chrome and P5 constraints](../docs/research/alternatives.md#p6-boundary).
- Default Offline. One encrypted configuration in the [vault](../docs/research/findings.md#p4-lock), shared exact host list, explicit warning for blacklist. Credentials never returned to UI. Exclude configuration from portable backups to prevent restoring a destination or enabling transfers implicitly. Require unlock for model access. Local correction stays independent.
- Read only the active ordinary top-frame draft on explicit popup preview. Check site before read, repeat before dispatch and bind approval to the same draft, document, address and configuration. Rust decides host admission and masks likely secrets. Always show the masked request and destination, allow cancellation only or sending as shown. No conversation extraction, automatic suggestions or pricing until P7/P8.
- Limit HTTP to numeric IPv4 loopback, use HTTPS for cloud and optional origin grants. Built-in uses an already available language in the popup. No retries, redirects, cookies or remote code. Test actual loopback traffic, simulated provider contracts and Chrome availability separately. Secret recognition is heuristic.
- Ownership: provider transport and contract tests delegated separately (extension/providers.ts and tests/providers.test.mjs). Primary owns all other files. Independent read-only review before completion.

## Acceptance

- [x] Build and run Rust and Node tests including masking and individual wire contracts.
- [x] Exercise Chrome with a disposable vault, blocked reads, cancellation, stale previews, successful masked POST and redirect refusal.
- [x] Review privacy and lifecycle, run regressions and report limits.

## Results

UMB 0.7.0, 19 December 2026. Reproduce with npm.cmd run build, cargo fmt --all --check, cargo clippy --all-targets --all-features --locked -- -D warnings, npm.cmd test, ruff check tests and python tests/models.py. Run python tests/chrome.py, python tests/dictionary.py, python tests/sessions.py and python tests/vault.py sequentially. See [P4 prerequisites](P4-vault.md#results) for the temporary Windows host.

### Using the feature

Unlock the vault in settings, choose a provider, model and access mode, then save. Use an HTTPS base including the API prefix for OpenAI-compatible servers. Anthropic and Gemini use fixed addresses. Local servers require an explicit port on 127.0.0.1. The browser may ask for access to the API host. The site list matches exact hostnames across ports, without subdomains. Blacklist mode asks for confirmation on save. Offline stops model calls. Chrome host grants can outlive a provider change and can be removed in Chrome.

Focus a text or search input, textarea or simple single-text-node editable. Open the extension and preview the field. Check the destination, model and actual text before sending. Cancel or close the popup to discard the preview. The popup displays the answer as plain text. No automatic insertion. The limit is 4096 UTF-16 code units. A detected marker hides everything from that marker to the end. Misses and unnecessary redactions remain possible. Cancelling an in-flight call cannot recall bytes already received by a server.

### Evidence and limits

- Formatting, Clippy, Ruff, build, 18 Rust and 21 Node tests passed. Node mocked fetch for the five HTTP adapters, including envelopes, headers, response limits and abort. Simulated field getters recorded zero excluded reads. The browser checks below verify visible behavior and traffic.
- Installed Chrome 159.0.8154.108 with a temporary profile and production manifest denied preview without the optional host grant. An unattended attempt to grant access timed out. The positive test promotes only loopback to a required host in the disposable copy. The interactive permission dialog remains unverified. The test resolver blocks other hosts and explicitly excludes 127.0.0.1. Without that exception Chrome returned ERR_NAME_NOT_RESOLVED before reaching the fixture.
- Chrome verified encrypted configuration with a fictional key, retention when the key field is blank, Offline, wrong site, OTP, cancellation, changed URL, changed masked suffix, changed policy and lock. A real HTTP receiver captured the Ollama request with the masked draft and no site URL, cookie, referrer or authorization. A 307 caused no follow-up. Independent review identified an empty response incorrectly reopening Send. The popup now treats empty strings as completed responses and the receiver reproduced that case in Chrome.
- In the initial offline suite Chrome reported the Prompt API unavailable. A simulated available model exercised language negotiation, masked input, output and destruction in the popup. That suite did not test a live cloud request, model download, local inference or provider-specific CORS policy. Local endpoints can themselves relay requests. No blanket compatibility guarantee for third-party servers.
- All four earlier Chrome suites passed sequentially, including forced restarts, dictionary learning, recovery, backup import and current-user Windows DPAPI. The temporary Native Messaging registration was absent after cleanup.
- P7.R is next. Revisit stale suggestions, context selection and Tab precedence before inline integration. Generation limits do not enforce a budget.

### Popup verification follow-up

Use the loaded UMB options page to invoke openPopup in both P6 scenarios. The [worker-order experiment](../docs/research/alternatives.md#p6-popup) isolates a test harness failure before the [outbound checks](../docs/research/findings.md#p6-egress). Check both the normal suite and a live English Prompt API session with other workers present. Only synthetic drafts are allowed.

Verified in Chrome 159.0.8154.108 with the original manifest. After the model download, an unrelated worker was first and UMB was second. The indexed call failed and the options-page call opened the correct popup in the same window. Real English responses included OK after masking and BLUE and GREEN on a separate warmed run. [Reproduction and cold-start limitation](../docs/research/alternatives.md#p6-popup). Cold inference after browser restart repeatedly hit the 60-second UI deadline, including after a delay. A retry in the same popup also timed out. The cold-start follow-up below supersedes this result. The ordinary python tests/models.py suite and ruff check tests/models.py passed. That suite still simulates successful built-in inference and requires no model download.

### P6.R follow-up · Cold browser starts

- [x] Compare three pairs of fresh processes (cold, prepared, prepared, cold, cold, prepared) on one isolated profile with the component already installed. Use [the previous popup experiment](../docs/research/alternatives.md#p6-popup), identical English BLUE drafts and the same eight-second window between field focus and opening the popup. Record preview and total duration from preview click, failures at the existing deadline, and the cost of empty session creation separately. Exclude installation. Cold means a new browser process, not an OS reboot or cleared disk cache.
- [x] Only if preparation improves real replies, test a focus-triggered implementation without assuming an options tab exists. Preserve [site and field admission](../docs/research/findings.md#p6-egress) and [the Prompt API boundary](../docs/research/alternatives.md#p6-boundary). No prompt, field value, download, cloud request or auto-unlock during preparation. Cancel on lock or configuration change. Require fresh approval before actual dispatch.
- [x] Repeat the browser trials on the packaged change. Verify blocked cases, early popup, cancellation and regression suites. Independent review owns no edits. Primary owns tests, product changes and notes.

[Six-process comparison and execution-context probes](../docs/research/alternatives.md#p6-cold) support focus-triggered empty local preparation. Chrome shares the loaded model across documents. Destroy the empty session immediately and leave actual prompts in the popup. No new permissions. Bound and cancel preparation separately from the vault queue. Check repeated focus, disabled/locked settings, excluded fields, an unavailable API and cancellation without reading drafts.

### Cold-start results

19 December 2026, Chrome 159.0.8154.108, English, Windows, headless. Completed P6 for this configuration. In settings choose Chrome, enter en, allow the test hostname and unlock the vault. On eligible focus the isolated script asks the worker for authorization. Only an already available model is prepared. No installation, prompt or field value is needed for preparation. The popup displays the masked draft during preparation and revalidates it on Send. Settings changes, locking, field changes and hiding the document cancel pending preparation. Chrome controls how long weights remain resident.

Empty session creation above one second starts a provisional cold-start interval of twelve seconds measured from authorization. The worker caps the preparation attempt at fifteen seconds and suppresses repeat preparation for thirty seconds after success while access remains valid. The existing popup deadline remains sixty seconds. The interval overlaps typing. These thresholds come from the [timing experiments](../docs/research/alternatives.md#p6-cold) on one machine. They are not platform guarantees.

The final six separate processes used a previously downloaded component, a new installation path, closed options and a byte-for-byte match of all 42 dist files. Each received the same synthetic draft. Durations start at the preview click and end at a nonempty answer in the popup.

| When the popup opened | Reply times in seconds | Replies | Exact BLUE |
| --- | --- | --- | --- |
| Eight seconds after focus | 4.71, 4.51, 3.78 | 3/3 | 3/3 |
| Immediately after focus | 12.55, 12.46, 12.59 | 3/3 | 2/3 |

One reply differed from the exact string. We recorded only the match flag. Transport success does not measure model quality. Three pairs on one machine cannot establish reliability on other languages, hardware, pages or visible browser windows. Chrome can still stall. No fallback to a cloud provider.

Reproduce with npm.cmd run build and python tests/builtin.py --download-model. This opt-in test enables component downloads, uses a disposable profile and can download several GB. The recorded series reused the isolated component from the comparison via the same test runner. The offline suite stays separate. Independent review identified a missing focus-loss cancellation. Added a focusout handler, a deferred creation test and a Chrome scenario with a simulated delayed session. The latter also covers Offline during masked preview, lock, other providers and denied sites.

Build, formatting, Clippy, Ruff, 18 Rust and 21 Node tests passed. All five standard Chrome suites passed sequentially, including the masked loopback POST, recovery and current-user DPAPI. Verified temporary native host cleanup. P7.R remains next.
