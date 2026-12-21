# UMB privacy notice

21 December 2026 · Windows Chrome 0.12.0 Open Beta and development builds · pvnc228

UMB runs in your browser. There is no UMB account, analytics service or project server. No data is sold or used for advertising.

## Local access

On HTTP and HTTPS pages, content scripts watch edits and inspect page structure to avoid discarding busy tabs and to offer spelling, layout and optional text suggestions. Sensitive-field detection and masking can miss secrets. Avoid using model features around confidential text. Tab access lets UMB compare URLs, discard inactive pages and reconstruct windows. Returning to a discarded tab reloads it. Session snapshots can contain sensitive URLs and pinned state. They do not save unsent forms.

Chrome stores preferences locally. Temporary state includes tab exceptions and the unlocked vault key in browser session storage. When configured, the encrypted vault holds session history, personal dictionary data and protected provider settings including credentials, site rules and usage or spending counters. You can enable learning from repeated corrections and remove saved words in options. Session capture can continue while locked. The optional local Windows host uses current-user DPAPI to protect and recover key material. It does not need your tabs or drafts. Browser idle and lock events support automatic locking. Locking does not erase stored records.

## Optional transfers

- With a model enabled for a site, UMB can read the draft, selected chat or page context and applicable writing rules. Built-in Chrome inference can run automatically. Chrome manages model availability and downloads. In 0.12.0, external requests require popup confirmation. Development builds also offer an editor preview. Inspect the destination and prompt before confirming. The selected endpoint receives the prompt, model parameters and applicable API credentials. This can be OpenAI, Anthropic, Google Gemini, OpenRouter, another configured HTTPS service or Ollama or llama.cpp on localhost. A router or local server may forward data. Each operator controls its own retention and billing. The OpenRouter price lookup contacts its public model catalog separately. Network services can see connection metadata including your IP address.
- Development builds include editable site instructions in applicable prompts. Choosing **Site context** separately allows up to 2,048 UTF-16 units of page text from a YouTube video title and channel, Telegram reply preview, Reddit parent comment or GitHub thread title. Gmail uses the draft alone, without reading recipient or subject fields for context. Text pasted into a draft can still contain addresses or quoted messages. A page controls its own markup and can misrepresent context or include misleading instructions. Review the preview before sending.
- In development builds, automatic API requests are off by default, including after upgrading from 0.12.0. If you opt in, pauses in typing on listed hosts can send unfinished text, selected context and rules without a preview. This includes local API servers. Exact hostnames cover all paths and ports on that host. Masked prompts still require confirmation. Detection can miss secrets. Use manual mode for sensitive work. Saving changes to model settings requires renewed consent to keep automatic requests enabled. Save Manual or lock the vault to stop them. An interrupted request can still incur charges and retain a budget reservation.
- Chrome Sync can transfer selected language, spelling, typing and tab preferences through Google under your browser account. This excludes credentials, session URLs and personal words. Settings JSON is readable. Encrypted backups include session and dictionary data. You control exported files.

## Control and removal

Disable features in options, revoke optional permissions in Chrome or remove the extension to clear its local storage. Manage synced data separately through Chrome. Uninstall the optional host separately and delete unwanted exports. Removal cannot recall data already sent to a provider. Report concerns through the [project](https://github.com/pvnc228/unfuck-my-browser) without posting private data.
