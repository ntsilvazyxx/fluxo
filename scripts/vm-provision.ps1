# ==============================================================================
# FLUXO — Script Idempotente de Provisionamento em VM Windows (SDD-DEPLOY-01)
# Compativel com Windows PowerShell 5.1+. Nao sobrescreve .env nem apaga bancos.
# ==============================================================================
$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir
Write-Host "[FLUXO-VM] Diretorio do projeto: $RootDir"

# 1. Validar pre-requisitos
foreach ($cmd in @('node', 'npm', 'git')) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        throw "Comando obrigatorio ausente: $cmd"
    }
}

$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 22) {
    throw ("Node.js >= 22.12.0 exigido. Atual: " + (node -v))
}

# 2. Instalar dependencias respeitando lockfile
Write-Host "[FLUXO-VM] Instalando dependencias com npm ci..."
npm ci
if ($LASTEXITCODE -ne 0) { throw "Falha ao executar npm ci." }

# 3. Gerar e validar Prisma Client
Write-Host "[FLUXO-VM] Gerando e validando Prisma Client..."
npm run prisma:generate
if ($LASTEXITCODE -ne 0) { throw "Falha ao gerar Prisma Client." }
npm run prisma:validate
if ($LASTEXITCODE -ne 0) { throw "Falha ao validar schema Prisma." }

# 4. Preparar .env sem sobrescrever configuracao existente
$envFile = Join-Path $RootDir '.env'
$exampleFile = Join-Path $RootDir '.env.vm.example'
if (-not (Test-Path -LiteralPath $envFile)) {
    Copy-Item -LiteralPath $exampleFile -Destination $envFile
    Write-Host "[AVISO] .env criado a partir de .env.vm.example. Preencha os segredos e URLs antes de iniciar."
} else {
    Write-Host "[FLUXO-VM] .env existente preservado."
}

# 5. Preparar diretorios de armazenamento privado de forma idempotente
$storageRoot = if ($env:FLUXO_STORAGE_ROOT) { $env:FLUXO_STORAGE_ROOT } else { Join-Path $RootDir 'backend\storage' }
foreach ($sub in @(
    'images',
    'attachments\objects',
    'attachments\s04',
    'chat-attachments\objects',
    'chat-attachments\staging',
    'chat-attachments\quarantine'
)) {
    New-Item -ItemType Directory -Path (Join-Path $storageRoot $sub) -Force | Out-Null
}

$markerFile = Join-Path $storageRoot 'attachments\.seaf-task-files-volume'
if (-not (Test-Path -LiteralPath $markerFile)) {
    $volId = if ($env:TASK_FILE_VOLUME_ID) { $env:TASK_FILE_VOLUME_ID } else { "seaf-vm-volume-01" }
    Set-Content -LiteralPath $markerFile -Value $volId -Encoding ASCII
    Write-Host "[FLUXO-VM] Marcador de volume criado em $markerFile ($volId)."
} else {
    Write-Host "[FLUXO-VM] Marcador de volume existente preservado: $markerFile"
}

# 6. Build do frontend
Write-Host "[FLUXO-VM] Gerando build do frontend..."
npm run build --workspace frontend
if ($LASTEXITCODE -ne 0) { throw "Falha no build do frontend." }

# 7. Preflight
Write-Host "[FLUXO-VM] Executando preflight..."
node scripts\vm-preflight.mjs
if ($LASTEXITCODE -ne 0) {
    Write-Host "[AVISO] Preflight apontou pendencias de ambiente (verifique JSON acima)."
}

Write-Host "[FLUXO-VM] Provisionamento idempotente concluido."
