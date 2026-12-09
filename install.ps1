# QuickClip 0.9.0: Windows per-user fresh install or update. No administrator rights are needed.
# What it changes:
#   - builds the Alt+right-click helper from helper-src\QuickClipMenu.cs with the Windows .NET Framework compiler
#   - copies the extension to %APPDATA%\Adobe\CEP\extensions\io.github.mongsx.quickclip
#   - creates Documents\QuickClip Exports (default output folder) and %LOCALAPPDATA%\QuickClip (install lock and backups)
#   - sets HKCU\Software\Adobe\CSXS.12 PlayerDebugMode = "1" (current user only) if it is not already set,
#     because Adobe CEP only loads unsigned extensions in that mode. uninstall.cmd -ResetPlayerDebugMode restores it.
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'installer-core.ps1')
Get-QuickClipPackage -PackageRoot $PSScriptRoot | Out-Null
$csc = Get-QuickClipCompiler
if ($VerifyOnly) { Write-Host ('QuickClip 0.9.0 package verification passed. Compiler: ' + $csc + '. No system settings were changed.'); return }
if (Get-Process -Name 'Adobe Premiere Pro','Adobe Media Encoder' -ErrorAction SilentlyContinue) {
    throw 'Save your work and close Premiere Pro and Media Encoder, then run install.cmd again.'
}
$documents = [Environment]::GetFolderPath('MyDocuments')
if (-not $documents) { throw 'Could not locate your Documents folder.' }
$dataRoot = Join-Path $env:LOCALAPPDATA 'QuickClip'
$reg = 'HKCU:\Software\Adobe\CSXS.12'
$registryKey = Get-Item -LiteralPath $reg -ErrorAction SilentlyContinue
$hadValue = $false
$oldValue = $null
$oldKind = $null
if ($registryKey -and ($registryKey.GetValueNames() -contains 'PlayerDebugMode')) {
    $hadValue = $true
    $oldValue = $registryKey.GetValue('PlayerDebugMode')
    $oldKind = [string]$registryKey.GetValueKind('PlayerDebugMode')
}
$registryState = [ordered]@{ path=$reg; name='PlayerDebugMode'; existed=$hadValue; value=$oldValue; kind=$oldKind }
Write-Host 'Building the Alt+right-click helper from source...'
$result = Install-QuickClipFiles -PackageRoot $PSScriptRoot -ExtensionRoot (Join-Path $env:APPDATA 'Adobe\CEP\extensions') -DataRoot $dataRoot -OutputRoot (Join-Path $documents 'QuickClip Exports') -RegistryState $registryState
# Required by Adobe CEP to load this unsigned extension. This affects all unsigned CEP 12 extensions for the current Windows user.
if ([string]$oldValue -ne '1' -or $oldKind -ne 'String') {
    # Remember the value from before QuickClip first changed it, so uninstall can put it back.
    $record = Join-Path $dataRoot 'player-debug-mode-before.json'
    if (-not (Test-Path -LiteralPath $record)) { $registryState | ConvertTo-Json | Set-Content -LiteralPath $record -Encoding UTF8 }
    Write-Host 'Enabling Adobe CEP 12 unsigned-extension loading (PlayerDebugMode) for this Windows user.'
    New-Item -Path $reg -Force | Out-Null
    New-ItemProperty -LiteralPath $reg -Name PlayerDebugMode -PropertyType String -Value '1' -Force | Out-Null
}
if ((Get-ItemProperty -LiteralPath $reg -Name PlayerDebugMode).PlayerDebugMode -ne '1') { throw 'Could not enable CEP extension loading.' }

# Informational only: the "Match Source" and PNG presets are read from the user's own Adobe installation at runtime.
$adobe = Join-Path ${env:ProgramFiles} 'Adobe'
$found = @(Get-ChildItem -LiteralPath $adobe -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^Adobe (Media Encoder|Premiere Pro) 20\d\d$' } |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'MediaIO\systempresets\3F3F3F3F_504E4720') })
Write-Host ''
Write-Host 'QuickClip 0.9.0 installed and verified.' -ForegroundColor Green
Write-Host ('Installed files verified: '+$result.verified+'; files updated: '+$result.changed)
Write-Host 'Requires Premiere Pro 2025/2026 and the matching Adobe Media Encoder.'
if ($found.Count -eq 0) { Write-Host ('Note: no Adobe system presets were found under ' + $adobe + '. PNG capture and "Match Source" export need them; fixed-size exports and your own .epr files still work.') -ForegroundColor Yellow }
Write-Host 'Open Premiere Pro > Window > Extensions > QuickClip.'
Write-Host ('Default output: '+$result.output)
Write-Host 'Existing valid output settings are preserved.'
Write-Host ('Backup: '+$result.backup)
