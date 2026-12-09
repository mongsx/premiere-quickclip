# Regenerates package-files.json (SHA-256 of every static extension file) after you edit anything under extension/.
# The installer refuses to install files whose hashes do not match this list.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'installer-core.ps1')
$entries = foreach ($relative in $script:QuickClipStaticFiles) {
    [ordered]@{ path = $relative; sha256 = (Get-QuickClipFileHash (Join-Path (Join-Path $root 'extension') ($relative -replace '/','\'))) }
}
$json = ConvertTo-Json -InputObject @($entries) -Depth 3
[IO.File]::WriteAllText((Join-Path $root 'package-files.json'), ($json -replace "`r`n","`n") + "`n", (New-Object Text.UTF8Encoding($false)))
Write-Host ('package-files.json updated: ' + @($entries).Count + ' files.')
