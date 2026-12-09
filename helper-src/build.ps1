# Builds the Alt+right-click helper from QuickClipMenu.cs with the .NET Framework 4.x csc.exe that ships with Windows.
# Default output: build\QuickClipMenu.exe in the repository (ignored by git). The installer builds its own copy;
# you only need this script for development and for tests/helper-smoke.cjs.
param([string]$OutputPath)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'installer-core.ps1')
if (-not $OutputPath) { $OutputPath = Join-Path $root 'build\QuickClipMenu.exe' }
$exe = Build-QuickClipHelper -PackageRoot $root -OutputPath $OutputPath
Write-Host ('Built ' + $exe)
Write-Host ('SHA-256 ' + (Get-QuickClipFileHash $exe))
