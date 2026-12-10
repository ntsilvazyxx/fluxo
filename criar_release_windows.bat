@echo off
setlocal EnableExtensions DisableDelayedExpansion

where node >nul 2>&1
if errorlevel 1 (
  echo Erro: Node.js 22.12 ou superior nao encontrado no PATH.
  if not defined SEAF_NO_PAUSE pause
  exit /b 1
)

node "%~dp0scripts\windows-release.mjs"
set "RELEASE_EXIT=%ERRORLEVEL%"
if not defined SEAF_NO_PAUSE pause
exit /b %RELEASE_EXIT%
