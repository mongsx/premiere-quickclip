@echo off
rem Updating is the same as installing: install.cmd keeps your settings and replaces only changed files.
call "%~dp0install.cmd" %*
exit /b %errorlevel%
