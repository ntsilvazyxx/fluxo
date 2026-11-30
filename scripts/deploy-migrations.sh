#!/usr/bin/env bash
set -euo pipefail

# Script explícito de implantação de migrações (nunca executar no startup automático da API).
# Exige DATABASE_URL configurado para a conta de migração no destino confirmado.

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[ERRO] DATABASE_URL não definida." >&2
  exit 1
fi

if [[ "${SEAF_CONFIRM_MIGRATE:-0}" != "1" ]]; then
  echo "[ERRO] Confirmação ausente. Defina SEAF_CONFIRM_MIGRATE=1 após conferir host, banco e usuário." >&2
  exit 1
fi

echo "[SEAF] Validando schema Prisma..."
npm run prisma:validate --workspace backend

echo "[SEAF] Aplicando migrações pendentes via prisma migrate deploy..."
npx --workspace backend prisma migrate deploy

echo "[SEAF] Verificando status final de _prisma_migrations..."
npx --workspace backend prisma migrate status
