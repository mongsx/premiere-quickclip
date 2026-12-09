param([string]$PackageRoot)
$ErrorActionPreference='Stop'
. (Join-Path $PackageRoot 'installer-core.ps1')
function Assert([bool]$Condition,[string]$Message) { if(-not $Condition){throw $Message} }
$work = Join-Path $env:TEMP ('QuickClip-install-tests-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work -Force | Out-Null
# Build the helper once from helper-src with the Windows .NET Framework compiler (also covers the installer's build step).
$helper = Build-QuickClipHelper -PackageRoot $PackageRoot -OutputPath (Join-Path $work 'build\QuickClipMenu.exe')
$extensionRoot=Join-Path $work '사용자 One\CEP\extensions'
$dataRoot=Join-Path $work '사용자 One\LocalData'
$outputRoot=Join-Path $work '문서\QuickClip Exports'
$r=Install-QuickClipFiles -PackageRoot $PackageRoot -ExtensionRoot $extensionRoot -DataRoot $dataRoot -OutputRoot $outputRoot -HelperExe $helper
Assert ($r.verified -eq 13) 'Expected 11 package files plus the helper and its pointer'
Assert (Test-Path -LiteralPath (Join-Path $r.target 'presets\9-16_30fps.epr')) 'Fresh install did not include preset'
foreach ($adobe in 'QuickClip_PNG.epr','MatchSource_2025.epr','MatchSource_2026.epr') { Assert (-not (Test-Path -LiteralPath (Join-Path $r.target ('presets\'+$adobe)))) ('Adobe preset must not be redistributed: '+$adobe) }
$pointer = Get-Content -LiteralPath (Join-Path $r.target 'helper\current.json') -Raw | ConvertFrom-Json
Assert ($pointer.path -cmatch '^helper/[0-9a-f]{12}/QuickClipMenu\.exe$') 'Invalid helper pointer'
Assert ((Get-QuickClipFileHash (Join-Path $r.target $pointer.path)) -eq $pointer.sha256) 'Installed helper does not match its pointer'
Assert ($pointer.path.Split('/')[1] -eq $pointer.sha256.Substring(0,12)) 'Helper folder is not content-addressed'
Assert ($pointer.sourceSha256 -eq (Get-QuickClipFileHash (Join-Path $PackageRoot 'helper-src\QuickClipMenu.cs'))) 'Helper pointer does not record its source'
Assert (Test-Path -LiteralPath (Join-Path $r.target 'menu.js')) 'Missing menu bridge'
foreach($file in @('bridge.js','service.js','ui.js','ui.html')) { Assert (Test-Path -LiteralPath (Join-Path $r.target $file)) ('Missing background/UI file: '+$file) }
Assert (Test-Path -LiteralPath $outputRoot) 'Output folder not created'
$original = Get-Content -LiteralPath (Join-Path $r.target 'host.jsx') -Raw -Encoding UTF8
Set-Content -LiteralPath (Join-Path $r.target 'host.jsx') -Value 'previous version' -Encoding UTF8
Set-Content -LiteralPath (Join-Path $r.target 'user-note.txt') -Value 'keep' -Encoding UTF8
$r2=Install-QuickClipFiles -PackageRoot $PackageRoot -ExtensionRoot $extensionRoot -DataRoot $dataRoot -OutputRoot $outputRoot
Assert ($r2.changed -eq 1) 'Only the modified host.jsx should change; the helper built from the same source is reused'
Assert ((Get-Content -LiteralPath (Join-Path $r2.backup 'previous-extension\host.jsx') -Raw).Trim() -eq 'previous version') 'Previous installation not backed up'
Assert ((Get-Content -LiteralPath (Join-Path $r2.target 'user-note.txt') -Raw).Trim() -eq 'keep') 'Unrelated installed file changed'
Assert ((Get-Content -LiteralPath (Join-Path $r2.target 'host.jsx') -Raw -Encoding UTF8) -eq $original) 'Update file contents differ'
$broken=Join-Path $work 'broken-package'
Copy-Item -LiteralPath $PackageRoot -Destination $broken -Recurse
Add-Content -LiteralPath (Join-Path $broken 'extension\presets\9-16_30fps.epr') -Value 'broken'
$blocked=$false
try { Install-QuickClipFiles -PackageRoot $broken -ExtensionRoot (Join-Path $work 'must-not-exist') -DataRoot $dataRoot -OutputRoot $outputRoot -HelperExe $helper | Out-Null } catch { $blocked=$true }
Assert $blocked 'Corrupt preset was accepted'
Assert (-not (Test-Path -LiteralPath (Join-Path $work 'must-not-exist'))) 'Corrupt package modified install root'
# A changed helper source produces a new content-addressed helper and removes the old one.
$changedPackage=Join-Path $work 'changed-helper-package'
Copy-Item -LiteralPath $PackageRoot -Destination $changedPackage -Recurse
Add-Content -LiteralPath (Join-Path $changedPackage 'helper-src\QuickClipMenu.cs') -Value '// changed'
$r3=Install-QuickClipFiles -PackageRoot $changedPackage -ExtensionRoot $extensionRoot -DataRoot $dataRoot -OutputRoot $outputRoot
$pointer3 = Get-Content -LiteralPath (Join-Path $r3.target 'helper\current.json') -Raw | ConvertFrom-Json
Assert ($pointer3.path -ne $pointer.path) 'Changed helper source did not produce a new helper'
Assert (-not (Test-Path -LiteralPath (Join-Path $r3.target ($pointer.path.Split('/')[0..1] -join '\')))) 'Old helper folder was not cleaned up'
Assert (@(Get-ChildItem -LiteralPath (Join-Path $dataRoot 'staging') -Force -ErrorAction SilentlyContinue).Count -eq 0) 'Staging files left behind'
# Uninstall removes only QuickClip's folder and, on request, only QuickClip's own data entries.
$logRoot=Join-Path $work '사용자 One\RoamingData'
New-Item -ItemType Directory -Path (Join-Path $logRoot 'logs') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $logRoot 'menu_1234') -Force | Out-Null
Set-Content -LiteralPath (Join-Path $logRoot 'unrelated.txt') -Value 'keep'
New-Item -ItemType Directory -Path (Join-Path $extensionRoot 'other.extension') -Force | Out-Null
$u=Uninstall-QuickClipFiles -ExtensionRoot $extensionRoot -DataRoot $dataRoot -LogRoot $logRoot
Assert (-not (Test-Path -LiteralPath $r.target)) 'Uninstall left the extension folder'
Assert (Test-Path -LiteralPath (Join-Path $extensionRoot 'other.extension')) 'Uninstall touched another extension'
Assert (Test-Path -LiteralPath (Join-Path $logRoot 'logs')) 'Uninstall without -RemoveData removed logs'
Assert (Test-Path -LiteralPath $outputRoot) 'Uninstall removed the output folder'
$u=Uninstall-QuickClipFiles -ExtensionRoot $extensionRoot -DataRoot $dataRoot -LogRoot $logRoot -RemoveData
Assert (-not (Test-Path -LiteralPath $dataRoot)) 'RemoveData left the data folder'
Assert (-not (Test-Path -LiteralPath (Join-Path $logRoot 'logs')) -and -not (Test-Path -LiteralPath (Join-Path $logRoot 'menu_1234'))) 'RemoveData left logs or helper folders'
Assert (Test-Path -LiteralPath (Join-Path $logRoot 'unrelated.txt')) 'RemoveData removed an unrelated file'
$foreign=Join-Path $extensionRoot 'io.github.mongsx.quickclip\CSXS'
New-Item -ItemType Directory -Path $foreign -Force | Out-Null
Set-Content -LiteralPath (Join-Path $foreign 'manifest.xml') -Value '<ExtensionManifest ExtensionBundleId="someone.else"/>'
$refused=$false; try { Uninstall-QuickClipFiles -ExtensionRoot $extensionRoot -DataRoot $dataRoot -LogRoot $logRoot | Out-Null } catch { $refused=$true }
Assert $refused 'Uninstall removed a folder owned by a different extension'
foreach ($script in 'install.ps1','uninstall.ps1','helper-src\build.ps1','tools\update-package-files.ps1') {
    $parseTokens=$null;$parseErrors=$null
    [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PackageRoot $script),[ref]$parseTokens,[ref]$parseErrors) | Out-Null
    Assert ($parseErrors.Count -eq 0) ('Syntax errors in '+$script)
}
Write-Output 'PASS: helper build from source, fresh install, Unicode/user paths, bundled preset, no Adobe presets shipped, content-addressed helper, output folder, update, helper reuse, backup, unrelated file preservation, corrupt-package rejection, helper rebuild and cleanup, uninstall, entrypoint syntax.'
Write-Output ('Isolated test files: '+$work)
