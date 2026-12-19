[CmdletBinding()]
param(
    [string]$ExtensionId,
    [Parameter(Mandatory = $true)]
    [string]$Directory,
    [switch]$Uninstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$hostName = 'org.umb.vault'
$hostDescription = 'UMB protected vault storage'
$manifestName = 'org.umb.vault.json'
$executableName = 'umb-native.exe'
$registrySubKey = 'Software\Google\Chrome\NativeMessagingHosts\org.umb.vault'
$manifestFields = @('allowed_origins', 'description', 'name', 'path', 'type')

function Get-LocalDirectory([string]$Value) {
    if (-not [System.IO.Path]::IsPathFullyQualified($Value)) {
        throw 'Directory must be an absolute local path.'
    }

    $resolved = [System.IO.Path]::GetFullPath($Value)
    $root = [System.IO.Path]::GetPathRoot($resolved)
    if ([string]::IsNullOrWhiteSpace($root) -or $root.StartsWith('\\', [StringComparison]::Ordinal)) {
        throw 'Directory must be on a local fixed drive.'
    }
    if ($root.StartsWith('G:', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Drive G: is not an allowed destination.'
    }
    if ([System.IO.DriveInfo]::new($root).DriveType -ne [System.IO.DriveType]::Fixed) {
        throw 'Directory must be on a local fixed drive.'
    }
    if ($resolved.Length -gt $root.Length) {
        $resolved = $resolved.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar)
    }
    return $resolved
}

function Test-SamePath([string]$Left, [string]$Right) {
    try {
        $leftFull = [System.IO.Path]::GetFullPath($Left)
        $rightFull = [System.IO.Path]::GetFullPath($Right)
        return [string]::Equals($leftFull, $rightFull, [StringComparison]::OrdinalIgnoreCase)
    }
    catch {
        return $false
    }
}

function Test-ExtensionOrigin([string]$Origin) {
    return $Origin -cmatch '^chrome-extension://[a-p]{32}/$'
}

function Read-HostManifest([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return $null
    }

    try {
        $json = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
        $manifest = $json | ConvertFrom-Json -ErrorAction Stop
        $fields = @($manifest.PSObject.Properties.Name | Sort-Object)
        if (Compare-Object -ReferenceObject $manifestFields -DifferenceObject $fields) {
            return $null
        }
        if ($manifest.name -cne $hostName -or
            $manifest.description -cne $hostDescription -or
            $manifest.type -cne 'stdio' -or
            -not (Test-SamePath ([string]$manifest.path) (Join-Path (Split-Path -Parent $Path) $executableName))) {
            return $null
        }

        $origins = @($manifest.allowed_origins)
        $invalidOrigins = @($origins | Where-Object { -not (Test-ExtensionOrigin ([string]$_)) })
        if ($origins.Count -ne 1 -or $origins[0] -cne "chrome-extension://$ExtensionId/" -or $invalidOrigins.Count -gt 0) {
            return $null
        }
        return $manifest
    }
    catch {
        return $null
    }
}

function Get-RegisteredManifestPath {
    $baseKey = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
        [Microsoft.Win32.RegistryHive]::CurrentUser,
        [Microsoft.Win32.RegistryView]::Default
    )
    try {
        $key = $baseKey.OpenSubKey($registrySubKey, $false)
        if ($null -eq $key) {
            return $null
        }
        try {
            if ($key.GetValueNames() -notcontains '') {
                return ''
            }
            if ($key.GetValueKind('') -ne [Microsoft.Win32.RegistryValueKind]::String) {
                return ''
            }
            return [string]$key.GetValue('', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        }
        finally {
            $key.Dispose()
        }
    }
    finally {
        $baseKey.Dispose()
    }
}

function Set-RegisteredManifestPath([string]$ManifestPath) {
    $baseKey = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
        [Microsoft.Win32.RegistryHive]::CurrentUser,
        [Microsoft.Win32.RegistryView]::Default
    )
    try {
        $key = $baseKey.CreateSubKey($registrySubKey, $true)
        if ($null -eq $key) {
            throw 'Could not open the current-user Chrome host registration key.'
        }
        try {
            $key.SetValue('', $ManifestPath, [Microsoft.Win32.RegistryValueKind]::String)
        }
        finally {
            $key.Dispose()
        }
    }
    finally {
        $baseKey.Dispose()
    }
}

function Remove-RegisteredManifestPath {
    $baseKey = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
        [Microsoft.Win32.RegistryHive]::CurrentUser,
        [Microsoft.Win32.RegistryView]::Default
    )
    try {
        $key = $baseKey.OpenSubKey($registrySubKey, $true)
        if ($null -eq $key) {
            return
        }
        $removeKey = $false
        try {
            if ($key.GetValueNames() -contains '') {
                $key.DeleteValue('', $false)
            }
            $removeKey = $key.ValueCount -eq 0 -and $key.SubKeyCount -eq 0
        }
        finally {
            $key.Dispose()
        }
        if ($removeKey) {
            $baseKey.DeleteSubKey($registrySubKey, $false)
        }
    }
    finally {
        $baseKey.Dispose()
    }
}

if ($ExtensionId -cnotmatch '^[a-p]{32}$') {
    throw 'ExtensionId must be exactly 32 lowercase characters from a through p.'
}

$directory = Get-LocalDirectory $Directory
if ($directory -match '^[A-Za-z]:$') { throw 'Choose a dedicated subdirectory.' }
$component = $directory
while ($component) {
    if ((Test-Path -LiteralPath $component) -and
        ((Get-Item -LiteralPath $component -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Reparse points are not supported.'
    }
    $component = Split-Path -Parent $component
}
$manifestPath = Join-Path $directory $manifestName
$executablePath = Join-Path $directory $executableName
foreach ($file in @($manifestPath, $executablePath)) {
    if ((Test-Path -LiteralPath $file) -and
        ((Get-Item -LiteralPath $file -Force).Attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory))) {
        throw 'An unexpected destination entry exists.'
    }
}
$registeredPath = Get-RegisteredManifestPath

if ($Uninstall) {
    if ($null -ne $registeredPath) {
        if ([string]::IsNullOrWhiteSpace($registeredPath) -or -not (Test-SamePath $registeredPath $manifestPath)) {
            throw 'Chrome has a host registration outside the requested directory; nothing was removed.'
        }
    }

    $ownedManifest = Read-HostManifest $manifestPath
    if ($null -eq $ownedManifest -and ($null -ne $registeredPath -or (Test-Path -LiteralPath $manifestPath))) {
        throw 'The manifest in the requested directory is not an owned UMB host manifest; nothing was removed.'
    }

    if ($null -ne $registeredPath) {
        Remove-RegisteredManifestPath
    }
    if ($null -ne $ownedManifest) {
        Remove-Item -LiteralPath $manifestPath -Force
        if (Test-Path -LiteralPath $executablePath -PathType Leaf) {
            Remove-Item -LiteralPath $executablePath -Force
        }
    }
    Write-Output 'UMB Native Messaging host uninstalled.'
    exit 0
}

if ($null -ne $registeredPath -and
    ([string]::IsNullOrWhiteSpace($registeredPath) -or -not (Test-SamePath $registeredPath $manifestPath))) {
    throw 'Chrome already has an unrelated host registration under org.umb.vault; it was not changed.'
}

$existingManifest = Read-HostManifest $manifestPath
if ((Test-Path -LiteralPath $manifestPath -PathType Leaf) -and $null -eq $existingManifest) {
    throw 'The destination manifest is not an owned UMB host manifest; it was not overwritten.'
}
if ((Test-Path -LiteralPath $executablePath -PathType Leaf) -and $null -eq $existingManifest) {
    throw 'The destination executable has no matching UMB host manifest; it was not overwritten.'
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$sourceExecutable = Join-Path $repoRoot 'target\release\umb-native.exe'
$sourceDirectory = Split-Path -Parent $sourceExecutable
if (Test-SamePath $directory $sourceDirectory) {
    throw 'Directory must be separate from target\release.'
}
if (-not (Test-Path -LiteralPath $sourceExecutable -PathType Leaf)) {
    throw 'Build the host first with: cargo build --release -p umb-native'
}

[System.IO.Directory]::CreateDirectory($directory) | Out-Null
if (-not (Test-SamePath $sourceExecutable $executablePath)) {
    Copy-Item -LiteralPath $sourceExecutable -Destination $executablePath -Force
}

$hostManifest = [ordered]@{
    name = $hostName
    description = $hostDescription
    path = $executablePath
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
$jsonText = $hostManifest | ConvertTo-Json -Depth 3
[System.IO.File]::WriteAllText(
    $manifestPath,
    $jsonText,
    [System.Text.UTF8Encoding]::new($false)
)
Set-RegisteredManifestPath $manifestPath

Write-Output 'UMB Native Messaging host installed for the specified Chrome extension.'
