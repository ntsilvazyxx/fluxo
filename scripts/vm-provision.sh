#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# FLUXO — Script Idempotente de Provisionamento em VM Linux (SDD-DEPLOY-01)
# Nao sobrescreve .env existente, nao apaga bancos e nao recria credenciais.
# Operacoes DDL/DBA permanecem condicionadas aos procedimentos S07 autorizados.
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[FLUXO-VM] Diretorio do projeto: $ROOT_DIR"

# 1. Validar pre-requisitos minimos
for cmd in node npm git; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[ERRO] Comando obrigatorio ausente: $cmd" >&2
    exit 1
  fi
done

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[ERRO] Node.js >= 22.12.0 exigido. Atual: $(node -v)" >&2
  exit 1
fi

# 2. Instalar dependencias respeitando package-lock.json
echo "[FLUXO-VM] Instalando dependencias com npm ci..."
npm ci

# 3. Gerar Prisma Client
echo "[FLUXO-VM] Gerando Prisma Client..."
npm run prisma:generate
npm run prisma:validate

# 4. Preparar .env sem sobrescrever configuracao existente
if [ ! -f "$ROOT_DIR/.env" ]; then
  cp "$ROOT_DIR/.env.vm.example" "$ROOT_DIR/.env"
  chmod 600 "$ROOT_DIR/.env"
  echo "[AVISO] .env criado a partir de .env.vm.example. Preencha os segredos e URLs antes de iniciar."
else
  echo "[FLUXO-VM] .env existente preservado."
fi

# 5. Preparar diretorios de armazenamento privado de forma idempotente
STORAGE_ROOT="${FLUXO_STORAGE_ROOT:-$ROOT_DIR/backend/storage}"
mkdir -p \
  "$STORAGE_ROOT/images" \
  "$STORAGE_ROOT/attachments/objects" \
  "$STORAGE_ROOT/attachments/s04" \
  "$STORAGE_ROOT/chat-attachments/objects" \
  "$STORAGE_ROOT/chat-attachments/staging" \
  "$STORAGE_ROOT/chat-attachments/quarantine"

MARKER_FILE="$STORAGE_ROOT/attachments/.seaf-task-files-volume"
if [ ! -f "$MARKER_FILE" ]; then
  VOLUME_ID="${TASK_FILE_VOLUME_ID:-seaf-vm-volume-$(hostname -s 2>/dev/null || echo 01)}"
  printf '%s\n' "$VOLUME_ID" > "$MARKER_FILE"
  chmod 600 "$MARKER_FILE"
  echo "[FLUXO-VM] Marcador de volume criado em $MARKER_FILE ($VOLUME_ID)."
else
  echo "[FLUXO-VM] Marcador de volume existente preservado: $MARKER_FILE"
fi

# 6. Build do frontend
echo "[FLUXO-VM] Gerando build do frontend..."
npm run build --workspace frontend

# 7. Executar pre-verificacao (nao falha o provisionamento caso DB/ClamAV ainda aguardem etapa DBA)
echo "[FLUXO-VM] Executando preflight..."
node scripts/vm-preflight.mjs || echo "[AVISO] Preflight apontou pendencias de ambiente (verifique JSON acima)."

echo "[FLUXO-VM] Provisionamento idempotente concluido."
