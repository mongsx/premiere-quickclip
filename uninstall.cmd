@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem Per-user QuickClip uninstall. Options: -RemoveData -ResetPlayerDebugMode (see uninstall.ps1).
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
set "qcPowerShell=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
pushd "%~dp0" 2>nul
if errorlevel 1 (
  echo Cannot open the QuickClip folder.
  pause
  exit /b 1
)
"%qcPowerShell%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File ".\uninstall.ps1" %*
set "qcExit=%errorlevel%"
popd
if not "%qcExit%"=="0" echo Uninstall did not complete. Read the error above.
pause
exit /b %qcExit%
