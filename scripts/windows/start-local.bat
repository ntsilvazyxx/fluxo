@echo off
setlocal EnableExtensions DisableDelayedExpansion
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0server\scripts\windows\lifecycle.ps1" start-local
set "FLUXO_EXIT=%ERRORLEVEL%"
if not defined SEAF_NO_PAUSE pause
exit /b %FLUXO_EXIT%
