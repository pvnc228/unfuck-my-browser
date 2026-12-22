**[Download UMB 0.13.0 for Chrome on Windows x64](https://github.com/pvnc228/unfuck-my-browser/releases/download/v0.13.0-open-beta/umb-0.13.0-extension.zip)** · Open Beta

You can now request a completion without leaving the field you’re typing in. Prefer to stay offline? This release also improves spelling suggestions across all six languages and puts tab exceptions, vault access and model status together in the popup.

## What’s new since 0.12.0

### Better spelling, even with two mistakes

- UMB uses a local list of common words to rank suggestions. It can now catch two edits in one word. Those suggestions always wait for **Tab**, even with automatic correction enabled.
- **Ask for an accent when you mean it.** With German enabled, type `schon`, press **Space**, then **Ctrl+Shift+Period** to suggest `schön`. Press **Tab** to accept. Both words are valid, so a space alone leaves `schon` intact.
- **Undo teaches UMB.** With learning enabled, immediately pressing **Ctrl+Z** after an automatic correction tells UMB to ask before changing that spelling again.

### Completions in the editor

Unlock the vault, configure an API provider and allow the site. At the end of a draft, press **Ctrl+Shift+Space** to preview the destination and prompt. Use **PgDn** to reach the end of a long preview. Press the shortcut again to send once, or **Esc** to cancel. **Tab** accepts the highlighted suggestion. The popup still works if the site intercepts the shortcut.

**Automatic API requests stay off when you upgrade from 0.12.0.** To opt in, choose **Only listed sites**, enter exact hostnames, select **After 800 ms** or **Adaptive**, and confirm automatic sending when saving. A pause can send unfinished text, context and rules to your provider and may cost money. Masked prompts still require confirmation. Changing model settings clears consent. Save **Manual** to stop automatic requests.

### Context you control

Edit or disable **Site presets** for YouTube, Telegram Web, Reddit, GitHub and Gmail. Presets guide the writing style and grant no site access. Choose **Site context** separately to include a video title and channel, a reply preview, a parent comment or a discussion title. Gmail uses the draft alone. Support for these editors is experimental, so check the preview first.

### A new popup and settings layout

The U! popup shows whether the vault is locked and which completion mode applies to the current site. Jump directly to unlock or change site access. Settings now have a sidebar, an offline demo and a dedicated **Diagnostics** section. Inline suggestions use a simple rectangular highlight.

### Fixes

- Provider routing suffixes such as `@provider=deepseek` are preserved in compatible API model IDs.
- UMB repairs missing spaces at the start of completions while allowing suggestions to finish a word or number.

## Install or update

**Updating from 0.12.0?** Export an encrypted vault backup first and keep your recovery key separately. Close UMB screens, replace the extension files in the **same folder**, click **Reload** in `chrome://extensions` and refresh open pages. Check that the extension ID is unchanged. Reloading clears temporary tab exceptions.

**First install?** Extract [umb-0.13.0-extension.zip](https://github.com/pvnc228/unfuck-my-browser/releases/download/v0.13.0-open-beta/umb-0.13.0-extension.zip) into a permanent folder. In `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Try a separate profile first. Open **Quick start**, type `Hello` and press **Tab** when `Hello world` appears. This demo runs offline.

The extension ZIP is enough for normal use. **umb-0.13.0-windows-x64.zip** adds optional Windows key protection. **umb-0.13.0-source.zip** includes build scripts, Rust dependencies and six dictionaries. **SHA256SUMS.txt** covers all three unsigned archives.

[Installation guide](https://github.com/pvnc228/unfuck-my-browser/blob/v0.13.0-open-beta/docs/install.md) · [Privacy](https://github.com/pvnc228/unfuck-my-browser/blob/v0.13.0-open-beta/docs/privacy.md) · [Full comparison](https://github.com/pvnc228/unfuck-my-browser/compare/v0.12.0-open-beta...v0.13.0-open-beta) · [Report a problem](https://github.com/pvnc228/unfuck-my-browser/issues)
