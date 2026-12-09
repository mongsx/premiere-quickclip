param([Parameter(Mandatory=$true)][string]$PackageRoot, [string]$LegacyPackageRoot)
$ErrorActionPreference='Stop'
. (Join-Path $PackageRoot 'installer-core.ps1')
function Assert([bool]$Condition,[string]$Message) { if (-not $Condition) { throw $Message } }
function Get-TestTree($Root) {
    $files = Get-ChildItem -LiteralPath $Root -Recurse -File -Force | Sort-Object FullName
    return (($files | ForEach-Object { $_.FullName.Substring($Root.Length) + '=' + (Get-FileHash -LiteralPath $_.FullName).Hash }) -join ';')
}
$work = Join-Path $env:TEMP ('QuickClip-복구 검사 (' + [guid]::NewGuid().ToString('N').Substring(0,8) + ')')
$extRoot = Join-Path $work 'CEP\extensions'
$data = Join-Path $work 'user-data'
$output = Join-Path $work '문서\exports'
$target = Join-Path $extRoot 'io.github.mongsx.quickclip'
$legacyMenu = Join-Path $target 'helper\QuickClipMenu.exe'
[void][IO.Directory]::CreateDirectory($extRoot)
$helper = Build-QuickClipHelper -PackageRoot $PackageRoot -OutputPath (Join-Path $work 'build\QuickClipMenu.exe')
if ($LegacyPackageRoot) {
    Copy-Item -LiteralPath (Join-Path $LegacyPackageRoot 'extension') -Destination $target -Recurse
    [xml]$legacyManifest = Get-Content -LiteralPath (Join-Path $target 'CSXS\manifest.xml') -Raw -Encoding UTF8
    Assert ($legacyManifest.ExtensionManifest.ExtensionBundleVersion -eq '0.7.0') 'Expected initial state 0.7.0'
} else {
    # Simulate an older installation whose helper lives at a legacy path and is still running (locked).
    Copy-Item -LiteralPath (Join-Path $PackageRoot 'extension') -Destination $target -Recurse
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $legacyMenu))
    [IO.File]::Copy($helper,$legacyMenu)
    [IO.File]::WriteAllText((Join-Path $target 'ui.html'),'old panel')
}
[IO.File]::WriteAllText((Join-Path $target 'user-note.txt'),'keep this')
$oldHash = (Get-FileHash -LiteralPath $legacyMenu).Hash
$oldTime = [IO.File]::GetLastWriteTimeUtc($legacyMenu)
$hold = [IO.File]::Open($legacyMenu,'Open','Read','None')
try {
    $first = Install-QuickClipFiles -PackageRoot $PackageRoot -ExtensionRoot $extRoot -DataRoot $data -OutputRoot $output -HelperExe $helper
    Assert ($first.verified -eq 13) 'Expected full target verification with legacy EXE exclusively locked'
    $menu = Join-Path $target ((Get-Content -LiteralPath (Join-Path $target 'helper\current.json') -Raw | ConvertFrom-Json).path)
    Assert ([IO.File]::Exists($menu)) 'New helper not installed'
    Assert (-not (Test-Path -LiteralPath (Join-Path $first.backup 'previous-extension\helper\QuickClipMenu.exe'))) 'Backup touched legacy helper'
} finally { $hold.Dispose() }
Assert ((Get-FileHash -LiteralPath $legacyMenu).Hash -eq $oldHash -and [IO.File]::GetLastWriteTimeUtc($legacyMenu) -eq $oldTime) 'Old locked EXE changed'
[xml]$updated = Get-Content -LiteralPath (Join-Path $target 'CSXS\manifest.xml') -Raw -Encoding UTF8
Assert ($updated.ExtensionManifest.ExtensionBundleVersion -eq '0.9.0') 'Installed version display is wrong'
Assert ((Get-Content -LiteralPath (Join-Path $target 'ui.html') -Raw -Encoding UTF8) -match '<span>0\.9\.0</span>') 'UI still reports old version'
Assert ((Get-Content -LiteralPath (Join-Path $target 'user-note.txt') -Raw).Trim() -eq 'keep this') 'Unrelated file lost'
Write-Output 'PASS upgrade with an exclusive lock on the legacy executable'

# The installed current executable can be read while the OS loader denies replacement.
$when = [IO.File]::GetLastWriteTimeUtc($menu)
$hold = [IO.File]::Open($menu,'Open','Read','Read')
try {
    $again = Install-QuickClipFiles $PackageRoot $extRoot $data $output
    Assert ($again.changed -eq 0) 'An identical file was copied'
    Assert ([IO.File]::GetLastWriteTimeUtc($menu) -eq $when) 'Running helper was replaced'
} finally { $hold.Dispose() }
Write-Output 'PASS no-op repair with current helper pinned against replacement'

# A previous installation reported a new manifest but still has an old UI and a missing preset.
$index = Join-Path $target 'index.html'
$hostScript = Join-Path $target 'host.jsx'
$css = Join-Path $target 'panel.css'
$preset = Join-Path $target 'presets\9-16_30fps.epr'
[IO.File]::Delete($index)
[IO.File]::WriteAllText($hostScript,'previous host code')
[IO.File]::WriteAllText($css,'old CSS')
[IO.File]::Delete($preset)
$prior = Get-TestTree $target
$hold = [IO.File]::Open($css,'Open','Read','Read')
try {
    $failure = ''
    try { Install-QuickClipFiles $PackageRoot $extRoot $data $output | Out-Null }
    catch { $failure = $_.Exception.Message }
    Assert ($failure -match 'rolled back') 'Expected a failed replacement after committing an earlier file'
} finally { $hold.Dispose() }
Assert ((Get-TestTree $target) -ceq $prior) 'Rollback did not restore the complete previous file set'
$repaired = Install-QuickClipFiles $PackageRoot $extRoot $data $output
Assert ($repaired.changed -eq 4) 'Expected missing and stale files repaired despite correct manifest version'
Write-Output 'PASS rollback removes newly installed files and refuses to touch an unmodified locked file; retry repairs partial state'

$prior = Get-TestTree $target
$hold = [IO.File]::Open((Join-Path $data 'installer.lock'),'Open','ReadWrite','None')
try {
    $failure=''
    try { Install-QuickClipFiles $PackageRoot $extRoot $data $output | Out-Null } catch { $failure=$_.Exception.Message }
    Assert ($failure -match 'Another QuickClip update') 'A second installer acquired the active install lock'
} finally { $hold.Dispose() }
Assert ((Get-TestTree $target) -ceq $prior) 'Concurrent attempt changed the installation'
Write-Output 'PASS overlapping installer rejected before modifying extension files'

# Resume a newly-created QuickClip installation interrupted before the manifest was published.
[IO.File]::Delete((Join-Path $target 'CSXS\manifest.xml'))
[IO.File]::Delete((Join-Path $target 'ui.html'))
$resumed = Install-QuickClipFiles $PackageRoot $extRoot $data $output
Assert ($resumed.changed -eq 2 -and $resumed.verified -eq 13) 'Missing manifest on interrupted fresh install did not recover'
Write-Output 'PASS interrupted fresh installation resumes using a verified host'
