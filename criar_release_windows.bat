@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
set "ROOT=%CD%"
set "STAGE="
set "OUT=%ROOT%\release"
echo ========================================================
echo FLUXO - SEAF ^| Release Windows
 echo ========================================================
where git.exe >nul 2>&1 || goto :error
where node.exe >nul 2>&1 || goto :error
where npm.cmd >nul 2>&1 || goto :error
where powershell.exe >nul 2>&1 || goto :error
if not exist "backend\src\server.js" goto :error
if not exist "package-lock.json" goto :error
node -e "const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<12))process.exit(1)" || goto :error
for /f "delims=" %%G in ('git rev-parse HEAD') do set "COMMIT=%%G"
if not defined COMMIT goto :error
for /f "delims=" %%G in ('git status --porcelain --untracked-files^=no') do goto :dirty
set "SHORT=%COMMIT:~0,12%"
set "STAGE=%TEMP%\fluxo-release-%RANDOM%-%RANDOM%"
if exist "%STAGE%" goto :error
mkdir "%STAGE%\package" || goto :error
set "PKG=%STAGE%\package"
set "ZIP=%OUT%\FLUXO-Windows-%SHORT%.zip"
if exist "%ZIP%" goto :exists
REM Export only versioned project files, never local configuration or uploads.
git archive --format=zip --output="%STAGE%\source.zip" HEAD backend frontend scripts quality docs package.json package-lock.json .env.example .env.vm.example playwright.config.js README.md || goto :error
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath ($env:STAGE+'\source.zip') -DestinationPath $env:PKG; $bad=Get-ChildItem -LiteralPath $env:PKG -Recurse -Force -File | Where-Object { ($_.Name -match '^\.env($|\.)' -and $_.Name -notmatch '\.example$') -or $_.Name -eq '.seaf-local.env' -or $_.Extension -in '.pem','.key','.pfx','.p12','.zip','.rar','.bak' -or $_.FullName -match '\\(storage|uploads|node_modules|\.artifacts)\\' -or ($_.Extension -eq '.sql' -and $_.FullName -notmatch '\\prisma\\') }; if($bad){$bad.FullName | Write-Host; throw 'Arquivo privado ou inesperado no snapshot'}" || goto :error
REM Build in a separate copy; the package remains free of node_modules and generated secrets.
mkdir "%STAGE%\build" || goto :error
robocopy "%PKG%" "%STAGE%\build" /E /XJ /NFL /NDL /NJH /NJS /NP
if errorlevel 8 goto :error
cd /d "%STAGE%\build" || goto :error
call npm.cmd ci || goto :error
set "VITE_API_URL=/api/v1"
call npm.cmd run build || goto :error
if not exist "frontend\dist\index.html" goto :error
robocopy "frontend\dist" "%PKG%\frontend\dist" /E /XJ /NFL /NDL /NJH /NJS /NP
if errorlevel 8 goto :error
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; if(Get-ChildItem -LiteralPath ($env:PKG+'\frontend\dist\assets') -Filter '*.js' -Recurse | Select-String -SimpleMatch 'localhost:3001' -List){throw 'URL local no bundle'}" || goto :error
cd /d "%PKG%" || goto :error
(
echo FLUXO - SEAF - Release Windows
echo Commit: %COMMIT%
echo Frontend compilado com VITE_API_URL=/api/v1.
echo Pacote de implantacao, nao instalador autonomo.
echo Leia docs/deploy/INSTALACAO-VM.md e MANUTENCAO-VM.md.
echo No destino: configure MariaDB 10.11, TLS, ClamAV e .env proprio.
echo Execute npm ci e npm run prisma:generate na raiz.
echo Aplique migracoes exclusivamente pelo procedimento S07 autorizado.
echo Backend: npm run start --workspace backend.
echo Sirva frontend/dist por proxy reverso HTTPS com /api/ para a API.
echo Nginx e Node.js nao estao incluidos. Configure servicos no destino.
echo Nao copie segredos, anexos ou banco funcional para este pacote.
echo CI e homologacao devem ser verificados antes de producao.
)> RELEASE-WINDOWS.txt
if not exist "%OUT%" mkdir "%OUT%" || goto :error
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:PKG,($env:STAGE+'\release.zip')); [IO.File]::Copy(($env:STAGE+'\release.zip'),$env:ZIP,$false); (Get-FileHash -LiteralPath $env:ZIP -Algorithm SHA256).Hash | Set-Content -LiteralPath ($env:ZIP+'.sha256') -Encoding ASCII" || goto :error
cd /d "%ROOT%"
rmdir /s /q "%STAGE%"
echo Release criada: "%ZIP%"
echo SHA256: "%ZIP%.sha256"
pause
exit /b 0
:dirty
echo ERRO: existem alteracoes rastreadas nao commitadas. Consolide a versao antes de gerar a release.
goto :error
:exists
echo ERRO: release deste commit ja existe. Preserve ou mova o pacote anterior.
goto :error
:error
cd /d "%ROOT%"
echo Falha ao gerar release. Nenhum banco ou servico foi alterado pelo script.
if defined STAGE echo Diretorio temporario para diagnostico: "%STAGE%"
pause
exit /b 1
