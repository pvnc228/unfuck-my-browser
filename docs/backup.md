# Back up and recover UMB

UMB keeps two different kinds of exported files. Do not confuse them:

- **Encrypted vault backup (`.umb`)** — written by **Download encrypted backup** while the vault is unlocked. It is encrypted with a separate backup password and contains sessions and the personal dictionary. It does not contain model settings, site rules, API keys, preferences or the recovery key.
- **Settings JSON (`umb-settings.json`)** — written under **Transfer settings**. It is readable plaintext containing only the portable preferences (`automatic`, `warnings`, `seconds`, `mode`, `language`, `dictionaries`, `candidates`). It is not a vault backup. Chrome Sync can transfer the same preference fields through your Chrome account when you explicitly use it.

Site rule exports (`umb-site-rules.json`) are a third, separate plaintext file containing only custom exact-host instructions selected for export. They are not backups of the vault, model settings, keys or preferences.

## What a vault backup contains

The vault backup contains:

- recent session snapshots (up to five) and the protected snapshot, including any interrupted-restore state;
- the personal dictionary: learning mode, accepted exceptions, candidates, counters and scores.

It excludes:

- provider and model configuration, API keys, site allowlist, global rules, exact-host rules, site presets and domain settings;
- spending/usage counters;
- extension preferences, tab exceptions and Chrome Sync data;
- the recovery key.

The backup is protected by its own password (minimum 12 characters) using the vault's encryption format. In master-password mode the backup password must be different from the master password. Keep the backup password separately: a lost backup password cannot be recovered with the recovery key, and the recovery key does not decrypt a backup. Current exports use backup format version 2; import also accepts earlier version 1 backup files produced by UMB.

## Create a backup

1. Open UMB **Settings** and unlock the vault.
2. In the unlocked vault section, enter a **Separate backup password** of at least 12 characters. Store it separately from the backup file.
3. Click **Download encrypted backup**. UMB saves `umb-backup.umb` locally.
4. Move or copy the file to safe storage you control. UMB does not upload or sync this file.

Create a fresh backup before every upgrade, removal, extension-directory change, browser-profile change or risky repair. Optionally export settings JSON under **Transfer settings** and keep it separately; remember that it is readable plaintext.

If the vault uses Windows storage, the backup export still requires the separate backup password. Keep the recovery key as well; it is the fallback for recovering access to the existing vault, while the encrypted backup restores sessions and dictionary data into a fresh vault.

## Restore a backup

Restore creates a new vault with fresh credentials and imports the sessions and personal dictionary from the backup.

**Restore is offered only when no vault is configured in the current Chrome profile/extension installation.** An existing vault cannot be overwritten by the restore action. If you already have a vault, export a current backup first. To restore a different backup, use a fresh Chrome profile or a clean unpacked installation with its own profile. Do not remove an existing profile's extension until you have saved everything you need, because removal clears the extension's local storage.

1. Open a Chrome profile where UMB has **Vault · not configured**, or load UMB in a fresh profile/clean install.
2. In **Settings → Vault**, choose the new protection method: **Master password** or **Windows · UMB Native required**. Windows mode requires the optional companion and granting Native Messaging.
3. For master-password mode, enter a new master password of at least 12 characters. For Windows mode, install/grant the companion first.
4. Save the newly displayed recovery key separately and check **Key saved**. Restoring creates fresh vault keys; the new recovery key belongs to the new vault.
5. Select the `.umb` file under **Backup .umb**, enter its original **Backup password**, and click **Restore backup**.
6. Unlock the vault and verify sessions and personal words. Create a fresh encrypted backup after verifying.

A wrong backup password, corrupted file or unsupported file is rejected before the new vault is created. The restore flow does not recover forgotten provider settings, API keys, site rules or preferences, because those are excluded from the `.umb` backup.

## Recover access with the recovery key

The recovery key is shown once during vault setup. Save it outside Chrome before confirming and keep it private. It recovers access to the existing encrypted vault and its records.

1. Open **Settings → Vault** while the vault is locked.
2. Enter a new master password of at least 12 characters in the password/new-password field.
3. Enter the saved recovery key and click **Set a new master password**.
4. Unlock and verify your data. This replaces the access method with a master password even if the vault was previously using Windows storage. The existing recovery key remains the recovery credential; store it safely and do not assume this step creates a new one.

A recovery key alone cannot recreate deleted records, decrypt a lost encrypted `.umb` backup, or recover data that was never saved to the vault. If both the master password/Windows access and the recovery key are lost, the encrypted vault records cannot be recovered. Locking or auto-locking does not erase stored records; it pauses automatic cleanup and dictionary learning and invalidates active model operations.

## Update, rollback and removal checklist

1. Unlock the vault and create a fresh encrypted backup with a separate password. Keep the recovery key and, if needed, export settings JSON.
2. Record the extension ID and extraction folder. Close open UMB screens and options.
3. For an extension update, replace the files in the same folder, reload UMB in `chrome://extensions`, refresh open pages and check the unchanged ID before unlocking and verifying data. Temporary tab exceptions clear on reload/restart.
4. For the optional Windows companion, close Chrome, reinstall from the new host package with the same extension ID and directory, then restart Chrome. See [installation](install.md#optional-windows-storage).
5. Keep the previous backup and the new one until you confirm the update in a separate profile. Rolling back extension files in place may not match newer stored data; if you need to recover, use the backup on a clean profile as described above.
6. Before removal, save required backups and exports. Remove the extension via `chrome://extensions`, uninstall the Windows companion separately, and delete unwanted backup/export files. Removal cannot recall data already sent to a provider or held in Chrome Sync; manage synced data through Chrome.

See the [privacy notice](privacy.md) for data handling and the [limitations guide](limitations.md) for known residual risks, including older site lists and writing rules remaining in Chrome session files across restarts and legacy exact-host settings needing correction. Report recovery problems through [Issues](https://github.com/pvnc228/unfuck-my-browser/issues) without sharing passwords, recovery keys, private URLs or backup files.
