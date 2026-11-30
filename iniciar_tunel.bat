@echo off
setlocal EnableExtensions DisableDelayedExpansion

:: ================================================================
:: SEAF - Tunel Seguro Gratuito (Cloudflare Tunnel)
:: Conecta o Frontend (Vercel) diretamente a sua API e MariaDB local.
:: Nao expoe portas no roteador e nao requer cartao ou cadastro.
:: ================================================================

set "SEAF_ROOT=%~dp0"
if "%SEAF_ROOT:~-1%"=="\" set "SEAF_ROOT=%SEAF_ROOT:~0,-1%"

title SEAF - Tunel Seguro Cloudflare
echo ========================================================
echo    SEAF - Tunel Seguro para Testes Externos (Vercel)
echo ========================================================
echo.

set "CF_EXE=%SEAF_ROOT%\.artifacts\bin\cloudflared.exe"

if not exist "%CF_EXE%" (
    echo [SEAF] Baixando executavel do Cloudflare Tunnel...
    if not exist "%SEAF_ROOT%\.artifacts\bin" mkdir "%SEAF_ROOT%\.artifacts\bin"
    powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile '%CF_EXE%'"
)

if not exist "%CF_EXE%" (
    echo [ERRO] Nao foi possivel obter o executavel do cloudflared.
    pause
    exit /b 1
)

:: Ler porta da API de .seaf-local.env (padrao 3010)
set "SEAF_PORT=3010"
if exist "%SEAF_ROOT%\.seaf-local.env" (
    for /f "tokens=1,2 delims==" %%A in ('type "%SEAF_ROOT%\.seaf-local.env"') do (
        if "%%A"=="PORT" set "SEAF_PORT=%%B"
    )
)

echo [SEAF] Verificando se a API do SEAF esta ativa na porta %SEAF_PORT%...
powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'; $c=New-Object System.Net.Sockets.TcpClient; try{$c.Connect('127.0.0.1', %SEAF_PORT%); exit 0}catch{exit 1}finally{$c.Close()}"
if errorlevel 1 (
    echo.
    echo [AVISO] A API do SEAF nao parece estar rodando na porta %SEAF_PORT%!
    echo         Certifique-se de executar primeiro o "iniciar_seaf.bat".
    echo.
    echo Deseja continuar mesmo assim para obter a URL do tunel?
    pause
)

echo.
echo ============================================================================
echo [SEAF] Conectando ao Cloudflare... Aguarde a geracao da URL abaixo:
echo ============================================================================
echo.

"%CF_EXE%" tunnel --url http://127.0.0.1:%SEAF_PORT%

echo.
echo [SEAF] Tunel encerrado.
pause
