# UMB 0.12.0 · Release draft

## GitHub Releases

Unfuck My Browser helps you find duplicate tabs, unload idle pages and correct typing in Chrome on Windows. The extension works offline without an account. Set up a password vault to save sessions and personal words, or install the optional Windows companion. External models require configuration and may charge for requests.

1. Download umb-0.12.0-extension.zip and SHA256SUMS.txt. Verify the archive, extract it and select **Load unpacked** in Developer mode at chrome://extensions.
2. Open Settings and type Hello in Quick start. Wait for Hello world, then press Tab. Try ghbdtn for привет. The demo needs no provider.
3. Review the 30-minute idle timer and duplicate warnings. To save sessions, set up protection and keep the recovery key safe. Check the recovery preview before reopening a window.

The optional umb-0.12.0-windows-x64.zip contains the current-user Native Messaging host and its PowerShell installer. The matching umb-0.12.0-source.zip contains the build scripts, Rust dependencies and six dictionaries. See [installation and updates](install.md), [privacy](privacy.md) and [third-party terms](../NOTICE.txt).

These unsigned packages are for local installation. Chrome can delay discarding and may restore only part of a previous session. Unsaved page content is outside session backups. Check previews before sending. Chrome's built-in model depends on device availability. Cross-device Sync delivery and provider invoices have not been verified.

## Chrome Web Store draft

**Unfuck My Browser**

Manage idle and duplicate tabs, recover saved sessions and correct spelling as you type. Optional model suggestions.

Choose which tabs to keep active and how long Chrome should wait before unloading idle pages. Review saved windows before restoring them. Use Tab to accept local corrections or enable automatic correction. Choose dictionaries for English, Russian, German, French, Spanish and Italian independently from the interface language.

UMB runs on HTTP and HTTPS pages to check for edits and offer typing help. Model features start off. You can enable the built-in model where available or choose a local or cloud endpoint. Review prompts before sending to an external provider. Session history and personal words require protection. Windows storage requires a separate download.

[Settings screenshot](store-options.png) · [Small promotional tile](store-tile.png) · [Icon](../extension/icon.png)

### Submission review

- Hold the combined listing. [Google's quality guidelines](https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines) call for separate installation of clearly distinct features. Tab management still works with typing disabled. Typing works with automatic discard and duplicate warnings off. Pavel must decide the store scope before submission. No split has been implemented.
- Required permissions cover tab URLs and tab operations (tabs), preferences and session state (storage), scheduled discard checks (alarms) and vault locking (idle). Static HTTP and HTTPS content scripts inspect editing state and offer corrections. Optional HTTPS and loopback access covers configured model origins and the OpenRouter catalog. Optional nativeMessaging connects to the Windows host. JS and WASM run from the package.
- Publish a reachable privacy URL and support channel, reconcile [disclosures](privacy.md) with the dashboard, check permission prompts and consent interactively, and review the final name and images. Include browsing activity, web content, authentication information and possible personal communications in the data review. Verify source access from the listing. Test the assigned store ID and host registration separately from unpacked profiles.
- Obtain explicit authorization for the channel and exact artifacts. Verify the final revision, source download and hashes. Do not claim store acceptance or automatic updates for unpacked installs.
