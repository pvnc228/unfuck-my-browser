# Unfuck My Browser

*You already have a browser. Let's unfuck it.*

UMB is a free, open-source Chrome extension for people who type faster than they spell and keep 80 tabs open just in case.

**[Download the extension · 0.12.0 Open Beta](https://github.com/pvnc228/unfuck-my-browser/releases/download/v0.12.0-open-beta/umb-0.12.0-extension.zip)** · [All downloads](https://github.com/pvnc228/unfuck-my-browser/releases) · [Privacy](docs/privacy.md)

Works offline in Chrome on Windows x64. No UMB account required. The Windows companion and AI features are optional.

## Project status

**UMB is at the MVP stage.** Version 0.12.0 is an open beta available only on GitHub. We're testing how tab management and typing assistance fit into everyday browsing. The interface is still basic. We plan to refine the design and add features as we learn what works. [Tell us what got in your way](https://github.com/pvnc228/unfuck-my-browser/issues).

## Get started

1. Extract the extension ZIP into a folder you can leave in place.
2. Open `chrome://extensions`, enable **Developer mode** and click **Load unpacked**.
3. Choose the folder containing `manifest.json`. Pin UMB and open **Settings**.

Try the Open Beta in a separate Chrome profile first. In **Quick start**, type `ghbdtn` with the English keyboard layout. When `привет` appears, press **Tab**. You can also type `Hello` and accept `Hello world`. Both examples run locally.

## What it does

**Keeps tabs out of the way.** UMB warns about duplicate tabs across windows. After 30 minutes of inactivity, it can unload a tab while keeping it in the tab strip. Click the tab to reload it. Exempt a tab or site from the popup. Exceptions last until you restart Chrome or reload UMB.

**Helps you pick up where you left off.** Set up a vault to save windows, URLs and pinned tabs. After a crash, review what Chrome already restored before opening missing tabs. Snapshots cannot bring back unsent form text.

**Catches typing mistakes.** Get suggestions after a space, switch to automatic correction or turn it off. Press **Tab** to accept, **Esc** to dismiss and **Ctrl+Z** to undo a replacement. Choose English, Russian, German, French, Spanish or Italian dictionaries independently of the interface language. Keyboard layout correction works between English and Russian.

**In the source build after 0.12.0**, press **Ctrl+Shift+Period** just after the space following a word to request an accented spelling, then **Tab** to accept. For example, type `schon ` and request `schön`. Both spellings are valid, so typing a space alone leaves `schon` unchanged. The shortcut uses the physical period key on a US keyboard. It checks enabled dictionaries locally and stays silent if multiple accent variants match. Two-edit suggestions also require Tab, even in automatic mode. With learning enabled, immediately undoing an edit makes future corrections of that spelling require confirmation until you remove the entry or it becomes an exception.

**Offers optional completions.** Use Chrome’s built-in model where available, a local server or a cloud provider. Choose which sites are allowed, set spending limits and review the prompt before sending it to an external model. Providers may charge for requests.

### Editor completions in the development build

The 0.12.0 download still uses the popup for API requests. In a build from this branch, unlock the vault, configure an API provider, allow the site and save. At the end of a draft, press **Ctrl+Shift+Space** to preview the destination and prompt. Use **PgDn** to reach the end of a long preview and **PgUp** to review it. Press **Ctrl+Shift+Space** again to send once. The popup remains available if a site uses the shortcut.

**Tab** inserts the translucent suggestion, **Esc** dismisses it and **Ctrl+Z** undoes an insertion. Keep typing to cancel a pending suggestion. Cancellation cannot recall a request that has reached the provider.

For automatic API requests, choose **Only listed sites**, enter exact hostnames, select **After 800 ms** or **Adaptive**, check the automatic sending option and confirm when saving. Each pause may cost money. Review the context and limits first. Masked prompts still wait for confirmation. Changes to model settings clear the checkbox. Save **Manual** to stop automatic requests.

### Site presets in the development build

Open **Site presets** in model settings to edit a line, remove it, disable all presets or restore the defaults. Save your changes. Your own rule for the exact hostname takes priority. Global rules still apply. Presets describe the writing task and do not grant permission to send page text.

Choose **Site context** separately to include a video title and channel on `www.youtube.com`, the reply preview in the active composer on `web.telegram.org`, the parent comment on `www.reddit.com` or the discussion title on `github.com`. On `mail.google.com` the email preset uses only your draft. On these five hosts the older context options also use only the draft. On other hosts **Site context** uses only the draft.

Support is experimental. UMB looks for specific comment, reply and compose fields. It skips unrecognized fields and rich editors with multiple text nodes. Missing or ambiguous context falls back to the draft. Signed-in editors were tested with simulated pages. Check the manual preview before enabling automatic requests.

![UMB settings with the offline demo, six dictionaries and idle timer](docs/store-options.png)

## Your data

UMB runs on HTTP and HTTPS pages to check for edits and offer typing help. AI starts off. Sensitive-field detection and masking can miss secrets, so check the preview before sending anything. [Read the privacy notice](docs/privacy.md).

Protect sessions and personal words with a master password, or install the [optional Windows companion](docs/install.md#optional-windows-storage). Keep your recovery key separately. Export an encrypted backup before updating or removing UMB. A settings export contains preferences only.

## Tech stack

- **TypeScript, HTML and CSS** power the Chrome Manifest V3 extension. Content scripts handle typing, and a background service worker manages tabs and sessions.
- **Rust and WebAssembly** run the shared logic inside Chrome. The extension calls Rust through wasm-bindgen and uses Spellbook for local spelling checks.
- **Rust on Windows** powers the optional Native Messaging host. It uses Windows DPAPI to protect vault keys.

## Updates and source

Open Beta builds are unsigned and distributed through GitHub Releases. To update, replace the files in the same folder, click **Reload** in `chrome://extensions` and refresh open pages.

[Installation and checksums](docs/install.md) · [Build from source](docs/install.md#build-from-source) · [Report a bug](https://github.com/pvnc228/unfuck-my-browser/issues)

Copyright © 2026 pvnc228. UMB is licensed under [GPL-3.0-or-later](LICENSE). [Third-party notices](NOTICE.txt).
