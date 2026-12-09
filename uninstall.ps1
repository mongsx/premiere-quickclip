# QuickClip: per-user uninstall. No administrator rights are needed.
#   uninstall.cmd                          removes the extension folder only
#   uninstall.cmd -RemoveData              also removes QuickClip's logs, install backups and helper exchange folders
#   uninstall.cmd -ResetPlayerDebugMode    also restores HKCU\Software\Adobe\CSXS.12 PlayerDebugMode to the value it had
#                                          before QuickClip first changed it (other unsigned extensions may need it)
# Your exported videos/PNGs and the Documents\QuickClip Exports folder are never removed.
param([switch]$RemoveData,[switch]$ResetPlayerDebugMode)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'installer-core.ps1')
if (Get-Process -Name 'Adobe Premiere Pro','Adobe Media Encoder' -ErrorAction SilentlyContinue) {
    throw 'Close Premiere Pro and Media Encoder, then run uninstall.cmd again.'
}
$dataRoot = Join-Path $env:LOCALAPPDATA 'QuickClip'
$reg = 'HKCU:\Software\Adobe\CSXS.12'
if ($ResetPlayerDebugMode) {
    $record = Join-Path $dataRoot 'player-debug-mode-before.json'
    if (Test-Path -LiteralPath $record) {
        $before = Get-Content -LiteralPath $record -Raw -Encoding UTF8 | ConvertFrom-Json
        if (-not $before.existed) {
            Remove-ItemProperty -LiteralPath $reg -Name PlayerDebugMode -ErrorAction SilentlyContinue
            Write-Host 'PlayerDebugMode removed (it did not exist before QuickClip was installed).'
        } else {
            $kind = if ($before.kind) { [string]$before.kind } else { 'String' }
            New-ItemProperty -LiteralPath $reg -Name PlayerDebugMode -PropertyType $kind -Value $before.value -Force | Out-Null
            Write-Host ('PlayerDebugMode restored to its previous value: ' + $before.value)
        }
        Remove-Item -LiteralPath $record -Force
    } else {
        Write-Host 'No record of a PlayerDebugMode change by QuickClip was found; the value was left unchanged.' -ForegroundColor Yellow
        Write-Host 'To turn it off manually: reg delete "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /f'
    }
}
$result = Uninstall-QuickClipFiles -ExtensionRoot (Join-Path $env:APPDATA 'Adobe\CEP\extensions') -DataRoot $dataRoot -LogRoot (Join-Path $env:APPDATA 'QuickClip') -RemoveData:$RemoveData
if ($result.removed.Count) { $result.removed | ForEach-Object { Write-Host ('Removed ' + $_) } } else { Write-Host 'QuickClip was not installed for this user.' }
if (-not $ResetPlayerDebugMode) {
    Write-Host 'PlayerDebugMode was left unchanged. Run uninstall.cmd -ResetPlayerDebugMode to restore its previous value.'
}
Write-Host 'QuickClip uninstall finished.' -ForegroundColor Green
