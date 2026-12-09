# File installation logic shared by install.ps1, uninstall.ps1, helper-src/build.ps1 and the isolated filesystem tests.
# Nothing in this file touches the registry, downloads anything or needs administrator rights.
Set-StrictMode -Version 2

$script:QuickClipBundleId = 'io.github.mongsx.quickclip'
$script:QuickClipVersion = '0.9.0'
$script:QuickClipStaticFiles = @('CSXS/manifest.xml','host.jsx','index.html','panel.js','panel.css','menu.js','bridge.js','service.js','ui.js','ui.html','presets/9-16_30fps.epr')

function Get-QuickClipFileHash([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant() }

function Get-QuickClipPackage {
    param([string]$PackageRoot)
    $package = [IO.Path]::GetFullPath($PackageRoot)
    $required = $script:QuickClipStaticFiles
    $manifestPath = Join-Path $package 'extension\CSXS\manifest.xml'
    [xml]$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8
    if ($manifest.ExtensionManifest.ExtensionBundleId -ne $script:QuickClipBundleId -or $manifest.ExtensionManifest.ExtensionBundleVersion -ne $script:QuickClipVersion) { throw 'Invalid QuickClip package version or ID.' }
    $entries = Get-Content -LiteralPath (Join-Path $package 'package-files.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $entries = @($entries)
    if ($entries.Count -ne $required.Count) { throw 'Incomplete package file list.' }
    foreach ($relative in $required) {
        $entry = @($entries | Where-Object { $_.path -ceq $relative })
        if ($entry.Count -ne 1) { throw ('Invalid package entry: ' + $relative) }
        $file = Join-Path (Join-Path $package 'extension') $relative
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw ('Missing package file: ' + $relative) }
        if ((Get-QuickClipFileHash $file) -ne $entry[0].sha256.ToLowerInvariant()) { throw ('Package file is damaged or package-files.json is out of date: ' + $relative) }
    }
    [xml]$preset = Get-Content -LiteralPath (Join-Path $package 'extension\presets\9-16_30fps.epr') -Raw -Encoding UTF8
    if (-not $preset.PremiereData -or $preset.PremiereData.ExporterFileType -ne '1211250228') { throw 'Invalid bundled H.264 preset.' }
    if (-not (Test-Path -LiteralPath (Join-Path $package 'helper-src\QuickClipMenu.cs') -PathType Leaf)) { throw 'Missing helper source: helper-src\QuickClipMenu.cs' }
    return $entries
}

function Get-QuickClipCompiler {
    # The C# compiler that ships with the .NET Framework 4.x on every supported Windows 10/11 installation.
    foreach ($framework in 'Framework64','Framework') {
        $csc = Join-Path $env:WINDIR ('Microsoft.NET\' + $framework + '\v4.0.30319\csc.exe')
        if (Test-Path -LiteralPath $csc -PathType Leaf) { return $csc }
    }
    throw 'The .NET Framework 4.x C# compiler (csc.exe) was not found. Enable .NET Framework 4.8 in Windows Features, then run the installer again.'
}

function Build-QuickClipHelper {
    param([Parameter(Mandatory=$true)][string]$PackageRoot,[Parameter(Mandatory=$true)][string]$OutputPath)
    $source = [IO.Path]::GetFullPath((Join-Path $PackageRoot 'helper-src\QuickClipMenu.cs'))
    $output = [IO.Path]::GetFullPath($OutputPath)
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($output))
    $csc = Get-QuickClipCompiler
    $arguments = @('/nologo','/target:winexe','/optimize+','/utf8output','/codepage:65001',
        '/reference:System.dll','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll',
        ('/out:' + $output),$source)
    $compilerOutput = & $csc @arguments 2>&1
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $output -PathType Leaf)) {
        throw ('Building the Alt+right-click helper failed:' + [Environment]::NewLine + ($compilerOutput -join [Environment]::NewLine))
    }
    # The self-test only checks the helper's decision logic. It installs no hook and exits immediately.
    $test = Start-Process -FilePath $output -ArgumentList '--self-test' -Wait -PassThru -WindowStyle Hidden
    if ($test.ExitCode -ne 0) { throw 'The freshly built helper failed its self-test.' }
    return $output
}

function Get-QuickClipHelperEntries {
    # The helper is compiled on the user's machine, so its bytes are not known in advance.
    # It is installed in a content-addressed folder (helper/<first 12 hex of SHA-256>/) so that a still-running
    # older helper never blocks an update, and helper/current.json tells host.jsx which one to start.
    param([string]$PackageRoot,[string]$Target,[string]$StagingRoot,[string]$HelperExe)
    $sourceHash = Get-QuickClipFileHash (Join-Path $PackageRoot 'helper-src\QuickClipMenu.cs')
    $pointer = Join-Path $Target 'helper\current.json'
    if ([IO.File]::Exists($pointer)) {
        try {
            $current = Get-Content -LiteralPath $pointer -Raw -Encoding UTF8 | ConvertFrom-Json
            $existing = Join-Path $Target ($current.path -replace '/','\')
            if ($current.path -cmatch '^helper/[0-9a-f]{12}/QuickClipMenu\.exe$' -and $current.sourceSha256 -eq $sourceHash -and
                [IO.File]::Exists($existing) -and (Get-QuickClipFileHash $existing) -eq $current.sha256) {
                # Already built from this exact source: keep it, so a repair does not replace a working helper.
                return @(
                    [pscustomobject]@{path=$current.path; sha256=$current.sha256; source=$existing},
                    [pscustomobject]@{path='helper/current.json'; sha256=(Get-QuickClipFileHash $pointer); source=$pointer}
                )
            }
        } catch { }
    }
    if (-not $HelperExe) { $HelperExe = Build-QuickClipHelper -PackageRoot $PackageRoot -OutputPath (Join-Path $StagingRoot 'QuickClipMenu.exe') }
    $exeHash = Get-QuickClipFileHash $HelperExe
    $relative = 'helper/' + $exeHash.Substring(0,12) + '/QuickClipMenu.exe'
    [void][IO.Directory]::CreateDirectory($StagingRoot)
    $stagedPointer = Join-Path $StagingRoot 'current.json'
    $json = '{"path":"' + $relative + '","sha256":"' + $exeHash + '","sourceSha256":"' + $sourceHash + '"}'
    [IO.File]::WriteAllText($stagedPointer, $json, (New-Object Text.UTF8Encoding($false)))
    return @(
        [pscustomobject]@{path=$relative; sha256=$exeHash; source=$HelperExe},
        [pscustomobject]@{path='helper/current.json'; sha256=(Get-QuickClipFileHash $stagedPointer); source=$stagedPointer}
    )
}

function Assert-QuickClipDestination {
    param([string]$InstallRoot,[string]$Path)
    $itemPath = [IO.Path]::GetFullPath($Path)
    if (-not $itemPath.StartsWith($InstallRoot + '\',[StringComparison]::OrdinalIgnoreCase)) {
        throw "Unexpected QuickClip destination: $itemPath"
    }
    # Only the package's files are installed or rolled back. Never follow a link out of the installation.
    while ($itemPath -ne $InstallRoot) {
        $item = Get-Item -LiteralPath $itemPath -Force -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Linked installation path: $itemPath" }
        $itemPath = [IO.Path]::GetDirectoryName($itemPath)
    }
}

function Publish-QuickClipFile {
    param([string]$Source,[string]$Destination,[string]$ExpectedHash,[bool]$ReplaceExisting)
    $parent = [IO.Path]::GetDirectoryName($Destination)
    [void][IO.Directory]::CreateDirectory($parent)
    $temporary = Join-Path $parent ('.quickclip-' + [guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::Copy($Source,$temporary,$false)
        if ((Get-QuickClipFileHash $temporary) -ne $ExpectedHash) {
            throw "File changed during transfer: $Source"
        }
        if ($ReplaceExisting) {
            # File.Replace needs an actual null for the optional backup path in Windows PowerShell 5.1.
            [IO.File]::Replace($temporary,$Destination,[System.Management.Automation.Language.NullString]::Value)
        } else {
            [IO.File]::Move($temporary,$Destination)
        }
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
}

function Install-QuickClipFiles {
    [CmdletBinding()]
    param([string]$PackageRoot,[string]$ExtensionRoot,[string]$DataRoot,[string]$OutputRoot,[object]$RegistryState=$null,[string]$HelperExe)
    $ErrorActionPreference = 'Stop'
    $PackageRoot = [IO.Path]::GetFullPath($PackageRoot)
    $static = @(Get-QuickClipPackage -PackageRoot $PackageRoot)
    $extensionRootFull = [IO.Path]::GetFullPath($ExtensionRoot).TrimEnd('\')
    $target = [IO.Path]::GetFullPath((Join-Path $extensionRootFull $script:QuickClipBundleId))
    $lockRoot = [IO.Path]::GetFullPath($DataRoot)
    [void][IO.Directory]::CreateDirectory($lockRoot)
    $lockName = Join-Path $lockRoot 'installer.lock'
    try {
        $lock = [IO.File]::Open($lockName,'OpenOrCreate','ReadWrite','None')
    } catch [IO.IOException] {
        if (($_.Exception.HResult -band 0xffff) -in 32,33) { throw 'Another QuickClip update is running. Wait for its result before retrying.' }
        throw
    }
    $staging = Join-Path $lockRoot ('staging\' + [guid]::NewGuid().ToString('N'))
    try {
        $manifestPath = Join-Path $target 'CSXS\manifest.xml'
        Assert-QuickClipDestination $extensionRootFull $manifestPath
        if (Test-Path -LiteralPath $target) {
            if ([IO.File]::Exists($manifestPath)) {
                [xml]$old = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8
                if ($old.ExtensionManifest.ExtensionBundleId -ne $script:QuickClipBundleId) { throw 'A different extension occupies the QuickClip installation folder.' }
            } elseif (@(Get-ChildItem -LiteralPath $target -Force -File -Recurse | Where-Object { $_.Name -notmatch '^\.quickclip-[0-9a-f]{32}\.tmp$' }).Count -ne 0) {
                # A fresh install publishes host.jsx before the manifest. Its verified hash identifies an interrupted installation.
                $hostFile = Join-Path $target 'host.jsx'
                Assert-QuickClipDestination $extensionRootFull $hostFile
                $hostHash = ($static | Where-Object { $_.path -eq 'host.jsx' }).sha256.ToLowerInvariant()
                if (-not [IO.File]::Exists($hostFile) -or (Get-QuickClipFileHash $hostFile) -ne $hostHash) {
                    throw 'Unrecognized extension folder: the QuickClip manifest is missing.'
                }
            }
        }
        $entries = @($static | ForEach-Object { [pscustomobject]@{path=$_.path; sha256=$_.sha256.ToLowerInvariant(); source=(Join-Path (Join-Path $PackageRoot 'extension') ($_.path -replace '/','\'))} })
        $entries += @(Get-QuickClipHelperEntries -PackageRoot $PackageRoot -Target $target -StagingRoot $staging -HelperExe $HelperExe)

        # Commit the version marker last. A repair also compares every installed file, even if the manifest already has this version.
        $ordered = @($entries | Where-Object { $_.path -ne 'CSXS/manifest.xml' }) + @($entries | Where-Object { $_.path -eq 'CSXS/manifest.xml' })
        $changes = New-Object 'System.Collections.Generic.List[object]'
        foreach ($entry in $ordered) {
            $destination = Join-Path $target ($entry.path -replace '/','\')
            Assert-QuickClipDestination $extensionRootFull $destination
            $oldHash = $null
            if ([IO.File]::Exists($destination)) {
                try { $oldHash = Get-QuickClipFileHash $destination }
                catch { throw "Cannot read $destination. Close the program using this file, then run update.cmd again. $($_.Exception.Message)" }
                if ($oldHash -eq $entry.sha256) { continue }
            } elseif (Test-Path -LiteralPath $destination) {
                throw "A directory occupies the expected file path: $destination"
            }
            $changes.Add([pscustomobject]@{path=$entry.path; destination=$destination; source=$entry.source; oldHash=$oldHash; hash=$entry.sha256})
        }

        # Snapshot only files that will be replaced. Unrelated files and a running older helper are never opened for backup or overwrite.
        $backup = Join-Path $lockRoot ('install-backups\' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
        [void][IO.Directory]::CreateDirectory($backup)
        $previous = Join-Path $backup 'previous-extension'
        foreach ($change in $changes) {
            if ($null -ne $change.oldHash) {
                $saved = Join-Path $previous ($change.path -replace '/','\')
                [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($saved))
                [IO.File]::Copy($change.destination,$saved,$false)
                if ((Get-QuickClipFileHash $saved) -ne $change.oldHash) { throw "Backup verification failed: $saved" }
            }
        }
        [void][IO.Directory]::CreateDirectory($OutputRoot)
        @{version=$script:QuickClipVersion; extensionPath=$target; previousExtension=$previous; registry=$RegistryState;
            changed=@($changes | ForEach-Object { [pscustomobject]@{path=$_.path; previousSha256=$_.oldHash; sha256=$_.hash} })
        } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backup 'install-state.json') -Encoding UTF8

        $committed = New-Object 'System.Collections.Generic.List[object]'
        try {
            foreach ($change in $changes) {
                Publish-QuickClipFile $change.source $change.destination $change.hash ($null -ne $change.oldHash)
                $committed.Add($change)
            }
            foreach ($entry in $entries) {
                if ((Get-QuickClipFileHash (Join-Path $target ($entry.path -replace '/','\'))) -ne $entry.sha256) {
                    throw "Installed file verification failed: $($entry.path)"
                }
            }
        } catch {
            $reason = $_.Exception.Message
            $restoreErrors = New-Object 'System.Collections.Generic.List[string]'
            for ($i=$committed.Count-1; $i -ge 0; $i--) {
                $change = $committed[$i]
                try {
                    Assert-QuickClipDestination $extensionRootFull $change.destination
                    if ((Get-QuickClipFileHash $change.destination) -ne $change.hash) {
                        throw 'File was modified after installation.'
                    }
                    if ($null -ne $change.oldHash) {
                        Publish-QuickClipFile (Join-Path $previous ($change.path -replace '/','\')) $change.destination $change.oldHash $true
                    } else {
                        [IO.File]::Delete($change.destination)
                    }
                } catch { $restoreErrors.Add($change.path + ' (' + $_.Exception.Message + ')') }
            }
            if ($restoreErrors.Count) { throw "QuickClip update failed: $reason. Some changes could not be restored: $($restoreErrors -join ', '). Backup: $backup" }
            throw "QuickClip update failed. Completed file changes were rolled back. $reason. Backup: $backup"
        }

        # Remove helpers from earlier builds. One that is still running stays until the next update.
        $currentHelper = ($entries | Where-Object { $_.path -like 'helper/*/QuickClipMenu.exe' }).path.Split('/')[1]
        $helperRoot = Join-Path $target 'helper'
        foreach ($dir in @(Get-ChildItem -LiteralPath $helperRoot -Directory -Force -ErrorAction SilentlyContinue)) {
            if ($dir.Name -cmatch '^[0-9a-f]{12}$' -and $dir.Name -cne $currentHelper) {
                try { Assert-QuickClipDestination $extensionRootFull $dir.FullName; Remove-Item -LiteralPath $dir.FullName -Recurse -Force -ErrorAction Stop } catch { }
            }
        }
        return [pscustomobject]@{target=$target;backup=$backup;output=$OutputRoot;changed=$changes.Count;verified=$entries.Count;helper=$currentHelper}
    } finally {
        $lock.Dispose()
        if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

function Uninstall-QuickClipFiles {
    # Removes only the QuickClip extension folder (after checking its manifest) and, on request, QuickClip's own data folders.
    [CmdletBinding()]
    param([string]$ExtensionRoot,[string]$DataRoot,[string]$LogRoot,[switch]$RemoveData)
    $ErrorActionPreference = 'Stop'
    $extensionRootFull = [IO.Path]::GetFullPath($ExtensionRoot).TrimEnd('\')
    $target = [IO.Path]::GetFullPath((Join-Path $extensionRootFull $script:QuickClipBundleId))
    $removed = New-Object 'System.Collections.Generic.List[string]'
    if (Test-Path -LiteralPath $target) {
        $item = Get-Item -LiteralPath $target -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "The QuickClip folder is a link and was not removed: $target" }
        $manifestPath = Join-Path $target 'CSXS\manifest.xml'
        if ([IO.File]::Exists($manifestPath)) {
            [xml]$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8
            if ($manifest.ExtensionManifest.ExtensionBundleId -ne $script:QuickClipBundleId) { throw "A different extension occupies $target. Nothing was removed." }
        } elseif (-not [IO.File]::Exists((Join-Path $target 'host.jsx'))) {
            throw "Unrecognized folder without a QuickClip manifest: $target. Nothing was removed."
        }
        try { Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction Stop }
        catch { throw "Could not remove $target. Close Premiere Pro, wait 15 seconds for the QuickClip helper to exit, then try again. $($_.Exception.Message)" }
        $removed.Add($target)
    }
    if ($RemoveData) {
        foreach ($root in @($DataRoot,$LogRoot)) {
            if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
            $full = [IO.Path]::GetFullPath($root)
            if ((Get-Item -LiteralPath $full -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Data folder is a link and was not removed: $full" }
            # Only QuickClip's own entries: install backups, staging, lock, registry record, logs and helper exchange folders.
            foreach ($child in @(Get-ChildItem -LiteralPath $full -Force)) {
                if ($child.Name -match '^(install-backups|staging|logs|installer\.lock|player-debug-mode-before\.json|menu_\d+)$') {
                    Remove-Item -LiteralPath $child.FullName -Recurse -Force -ErrorAction Stop
                    $removed.Add($child.FullName)
                }
            }
            if (@(Get-ChildItem -LiteralPath $full -Force).Count -eq 0) { Remove-Item -LiteralPath $full -Force; $removed.Add($full) }
        }
    }
    return [pscustomobject]@{target=$target;removed=$removed.ToArray()}
}
