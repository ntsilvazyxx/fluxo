#!/bin/sh
set -eu

if [ "${ATTACHMENT_SCANNER_ENABLED:-0}" = "1" ] || [ "${CHAT_ATTACHMENT_SCANNER_ENABLED:-0}" = "1" ]; then
  DB_PATH="${CLAMAV_DB_PATH:-/var/lib/clamav}"

  if ! command -v clamscan >/dev/null 2>&1; then
    echo "[ERRO] Scanner de anexos habilitado, mas clamscan não foi encontrado no PATH." >&2
    exit 1
  fi

  has_clamav_db() {
    [ -f "$DB_PATH/daily.cvd" ] || [ -f "$DB_PATH/daily.cld" ] \
      || [ -f "$DB_PATH/main.cvd" ] || [ -f "$DB_PATH/main.cld" ] \
      || [ -f "$DB_PATH/bytecode.cvd" ] || [ -f "$DB_PATH/bytecode.cld" ]
  }

  if ! has_clamav_db; then
    if [ "${CLAMAV_UPDATE_ON_START:-0}" = "1" ]; then
      echo "[SEAF] Base ClamAV ausente em $DB_PATH. Executando freshclam..."
      mkdir -p "$DB_PATH"
      if [ "$(id -u)" = "0" ]; then
        # O volume e gravado pelo usuario node em runtime; freshclam nao pode
        # permanecer como clamav, senao os arquivos ficam ilegiveis para a API.
        chown -R node:node "$DB_PATH" 2>/dev/null || true
      fi
      freshclam --datadir="$DB_PATH" -u node
    fi
  fi

  if ! has_clamav_db; then
    echo "[ERRO] Base de assinaturas ClamAV ausente em $DB_PATH. Execute o bootstrap com CLAMAV_UPDATE_ON_START=1." >&2
    exit 1
  fi
fi

exec "$@"
