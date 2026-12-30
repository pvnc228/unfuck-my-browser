# Unfuck My Browser

*You already have a browser. Let's unfuck it.*

A free, open-source Chrome extension for Windows x64. Unload idle tabs, recover windows after a crash and fix typos offline. No account required.

[Download 1.0.0](https://github.com/pvnc228/unfuck-my-browser/releases/tag/v1.0.0) · [What's new](docs/release.md) · [Privacy](docs/privacy.md) · [Known limitations](docs/limitations.md)

## Install

1. Download `umb-1.0.0-extension.zip` from the release page. [Verify its checksum](docs/install.md) and extract it to a permanent folder.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Open **Settings → Quick start**. Type `Hello` and press **Tab** to complete `Hello world`.

**Updating?** [Back up your vault](docs/backup.md) first. [Replace the files in the same folder](docs/install.md#update-and-remove) to keep your extension ID.

![UMB suggesting Hello world in Chrome settings](docs/settings.png)

## Everyday use

- **Tabs** — UMB warns about duplicates and unloads eligible tabs after 30 minutes of inactivity. Click a tab to reload it.
- **Sessions** — Set up the encrypted vault and keep the recovery key outside Chrome. After a crash, compare your snapshot with the windows Chrome restored and reopen only what’s missing.
- **Typing** — Check spelling in English, Russian, German, French, Spanish or Italian. UMB also fixes English–Russian keyboard layout mistakes like `ghbdtn` → `привет`. Press **Tab** to accept, **Esc** to dismiss or **Ctrl+Z** to undo.
- **Optional AI** — Off by default. You can connect a model for writing suggestions or preview and approve a single tab action. Review what you send to external providers.

Open **Help** for the offline FAQ and credits. [Report a bug](https://github.com/pvnc228/unfuck-my-browser/issues/new) without sharing private URLs, messages or keys.

[Build from source](docs/install.md#build-from-source) · [Optional Windows storage](docs/install.md#optional-windows-storage) · [Third-party notices](NOTICE.txt) · [Tatoeba credits](ATTRIBUTION.md)

© 2026 pvnc228 · [GPL-3.0-or-later](LICENSE)
