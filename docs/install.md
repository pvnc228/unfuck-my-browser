# Install UMB 0.13.0 on Windows x64

Open Beta packages are unsigned. Download them from [GitHub Releases](https://github.com/pvnc228/unfuck-my-browser/releases). Use a separate Chrome profile for evaluation. Compare each ZIP with the corresponding entry in SHA256SUMS.txt using Get-FileHash -Algorithm SHA256. A checksum detects changes only if you trust the list.

## Extension

Extract umb-0.13.0-extension.zip into a permanent, empty local directory. At chrome://extensions enable Developer mode, select Load unpacked and choose the directory containing manifest.json. Review the [privacy notice](privacy.md) before enabling it. Pin UMB and open its options. Idle discard and duplicate warnings start enabled. The initial delay is 30 minutes. Try spelling in the local demo. Model use and the Windows host are optional.

For session history, set up a vault first. Keep the recovery key separately and export an encrypted backup before any upgrade or removal. A recovery key alone cannot recreate deleted records. Settings JSON is separate and excludes vault data. To update, close open UMB screens, replace the extracted files in the same directory, reload UMB and refresh affected pages. Check the ID and unlock before restoring tabs. Changing the directory or switching to a store installation can change identity and storage. Remove UMB via chrome://extensions only after saving required data.

## Optional Windows storage

Extract umb-0.13.0-windows-x64.zip separately. Keep its directory layout. In PowerShell 7 from that folder, use the actual 32-letter ID from chrome://extensions in this profile.

~~~powershell
$id = Read-Host 'Chrome extension ID'
$dir = Join-Path $env:LOCALAPPDATA 'UMB\Native'
pwsh -NoProfile -File .\scripts\native.ps1 -ExtensionId $id -Directory $dir
~~~

Select Windows storage in UMB and grant Native Messaging when prompted. The current Windows user protects the vault key. One Chrome host registration serves one extension ID per Windows user. For an update, close Chrome and repeat the command from the new extracted host package with the same ID and directory. Before removal, export a password-protected backup and retain the recovery key. Run the following in the same shell before deleting the package.

~~~powershell
pwsh -NoProfile -File .\scripts\native.ps1 -ExtensionId $id -Directory $dir -Uninstall
~~~

## Build from source

Use a fresh short local path, Windows x64, MSVC Build Tools and Windows SDK, Rust 1.97.1 (x86_64-pc-windows-msvc), Node 24.19.0, npm 11.17.0, Python 3.13.3 and PowerShell 7. From the extracted source root or clean checkout run the following with network access.

~~~powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked --root .tools
python scripts/release.py
npm.cmd test
~~~

The script runs npm ci, builds dist and the native executable, and writes three ZIPs and SHA256SUMS.txt under target/release-assets/0.13.0. Use a fresh directory per build. UMB_BINDGEN can point to an existing absolute wasm-bindgen.exe of the same version. Compare the lists from two independent roots. Use LF source files as in the source ZIP. Archive contents include dependency sources for inspection. The default build still fetches locked packages. For browser tests install playwright==1.64.1 with Python and run python tests/chrome.py and python tests/vault.py in a test Windows account without a registered UMB host.
