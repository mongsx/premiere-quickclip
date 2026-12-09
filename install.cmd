@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
set "qcPowerShell=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
pushd "%~dp0" 2>nul
if errorlevel 1 (
  echo.
  echo Cannot open the QuickClip package folder. Copy the QuickClip folder to a local drive (for example Downloads) and run install.cmd there.
  pause
  exit /b 1
)
if /i "%~1"=="-VerifyOnly" goto verify
"%qcPowerShell%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File ".\install.ps1"
goto finished
:verify
"%qcPowerShell%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File ".\install.ps1" -VerifyOnly
:finished
set "qcExit=%errorlevel%"
popd
if not "%qcExit%"=="0" echo Installation did not complete. Read the error above.
if /i "%~1"=="-VerifyOnly" exit /b %qcExit%
pause
exit /b %qcExit%
