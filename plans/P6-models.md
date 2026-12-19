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
- Chrome reported the Prompt API unavailable. A simulated available model exercised language negotiation, masked input, output and destruction in the popup. No live cloud request, model download, local inference or provider-specific CORS policy was tested. Local endpoints can themselves relay requests. No blanket compatibility guarantee for third-party servers.
- All four earlier Chrome suites passed sequentially, including forced restarts, dictionary learning, recovery, backup import and current-user Windows DPAPI. The temporary Native Messaging registration was absent after cleanup.
- P7.R is next. Revisit stale suggestions, context selection and Tab precedence before inline integration. Generation limits do not enforce a budget.
