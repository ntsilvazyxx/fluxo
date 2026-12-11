# FLUXO — Runbook de Instalação em VM Limpa (`SDD-DEPLOY-01`)

Este runbook descreve a ordem exata para instalar, configurar, validar e iniciar o **FLUXO — Sistema de Gestão e Acompanhamento de Tarefas da SEAF** em uma máquina virtual limpa, preservando integralmente a política de segurança **S07** (TLS estrito, contas restritas, auditoria append-only e ClamAV).

---

## 1. Pré-requisitos de infraestrutura e software

- **Sistema operacional recomendado:** Ubuntu Server 24.04 LTS (ou Debian 12 / Windows Server 2022+).
- **Recursos mínimos recomendados:** 4 vCPUs, 8 GB RAM, 40 GB SSD livres, relógio sincronizado via NTP e fuso horário `America/Cuiaba` (ou UTC com `TZ` configurada).
- **Versões homologadas de referência:**
  - Node.js `26.13.0` (`>= 22.12.0` conforme `package.json`)
  - npm `11.20.0` (`>= 10.0.0`)
  - MariaDB `10.11.16` (série `10.11.x`)
  - Prisma ORM `7.10.1`
  - ClamAV `1.5.5`
  - Git

## 2. Instalação das dependências do sistema operacional (Linux Ubuntu/Debian)

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates openssl mariadb-server mariadb-client clamav clamav-daemon
# Instalar Node.js 26.13.0 (via NodeSource/fnm/tarball oficial verificado)
node -v && npm -v && mariadb --version && clamscan --version
```

Atualizar a base de assinaturas do ClamAV:

```bash
sudo systemctl stop clamav-freshclam || true
sudo freshclam
sudo systemctl enable --now clamav-freshclam clamav-daemon
```

## 3. Clonagem do repositório

```bash
sudo mkdir -p /opt/seaf-fluxo
sudo chown "$USER":"$USER" /opt/seaf-fluxo
git clone https://github.com/ntsilvazyxx/fluxo.git /opt/seaf-fluxo
cd /opt/seaf-fluxo
```

## 4. Seleção do commit homologado

```bash
git fetch origin
git checkout feature/kanban-refactor
git checkout <COMMIT_HOMOLOGADO_SHA>
git status
```

## 5. Configuração do MariaDB 10.11.x

Garantir em `/etc/mysql/mariadb.conf.d/60-seaf.cnf`:

```ini
[mysqld]
bind-address = 127.0.0.1
port = 3306
server_id = 101
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
sql_mode = IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION
max_allowed_packet = 64M
```

Reiniciar e executar hardening inicial (`mysql_secure_installation`):

```bash
sudo systemctl enable --now mariadb
sudo mariadb-secure-installation
```

> **Credencial administrativa:** armazenar a senha administrativa do MariaDB em cofre protegido da VM (nunca em código, `.env` ou histórico do Git).

Criar os schemas e contas dedicadas com privilégios mínimos e `REQUIRE SSL` (ajustar senhas fortes individuais):

```sql
CREATE DATABASE seaf_gestao_vm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE seaf_gestao_test_v22 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Conta runtime da aplicação (sem DDL, sem GRANT OPTION)
CREATE USER 'seaf_app_run'@'127.0.0.1' IDENTIFIED BY '<SENHA_FORTE_APP>' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE ON seaf_gestao_vm.* TO 'seaf_app_run'@'127.0.0.1';

-- Conta de testes isolados (somente schema de testes)
CREATE USER 'seaf_test_run'@'127.0.0.1' IDENTIFIED BY '<SENHA_FORTE_TEST>' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE ON seaf_gestao_test_v22.* TO 'seaf_test_run'@'127.0.0.1';
FLUSH PRIVILEGES;
```

## 6. Configuração TLS (Política S07)

Provisionar CA, certificado e chave exclusivos para a VM (nunca copiar chaves privadas da máquina original):

```bash
sudo mkdir -p /etc/seaf-fluxo/tls
# Gerar CA e certificado do servidor com SAN DNS:localhost,IP:127.0.0.1
# Configurar ssl_ca, ssl_cert, ssl_key e require_secure_transport=ON no MariaDB
sudo chown -R mysql:mysql /etc/mysql/tls
sudo chmod 600 /etc/mysql/tls/server-key.pem
sudo chmod 644 /etc/seaf-fluxo/tls/ca.pem
sudo systemctl restart mariadb
```

Validar sessão TLS negociada:

```bash
mariadb --host=127.0.0.1 --port=3306 --user=seaf_app_run -p --ssl-ca=/etc/seaf-fluxo/tls/ca.pem --ssl-verify-server-cert -e "SHOW SESSION STATUS LIKE 'Ssl_version';"
```

## 7. Configuração das variáveis de ambiente

Executar o script de provisionamento idempotente para instalar dependências e preparar `.env` e diretórios:

```bash
# Linux:
bash scripts/vm-provision.sh
# Windows VM:
# powershell -ExecutionPolicy Bypass -File scripts\vm-provision.ps1
```

Editar `.env` (sem versionar) preenchendo:
- `JWT_ACCESS_SECRET` (`openssl rand -hex 48`)
- `AUTH_DATA_ENCRYPTION_KEY` (`openssl rand -hex 32`)
- `DATABASE_URL` (conta `seaf_app_run`, sem parâmetros na URL)
- `TEST_DATABASE_URL` (conta `seaf_test_run`, apontando para `seaf_gestao_test_v22`)
- `DB_TRANSPORT=tls` e `DB_TLS_CA_FILE=/etc/seaf-fluxo/tls/ca.pem`
- `TASK_FILE_VOLUME_ID` idêntico ao conteúdo de `.seaf-task-files-volume`
- `MAIL_ENABLED=0` (durante homologação)
- `ATTACHMENT_STORAGE_DRIVER`, `CHAT_ATTACHMENT_STORAGE_DRIVER` e `IMAGE_STORAGE_DRIVER`: padrão `local` nos modelos `.env`; definir como `database` para armazenar anexos e imagens em `LONGBLOB` no MariaDB (exige `max_allowed_packet >= 64M`, mantendo `TASK_FILE_VOLUME_ID` e `CHAT_ATTACHMENT_STORAGE_PATH` para staging/quarentena).

## 8. Migrações (Procedimento S07)

> **Atenção:** `npm run db:migrate:deploy` é bloqueado por política S07 (`blockPrismaMigrate`). **Nunca** usar `prisma db push` ou `prisma migrate reset`.

1. Provisionar temporariamente a conta DDL restrita ao schema alvo (`REQUIRE SSL`, sem privilégios globais).
2. Executar o executor S07 homologado seguindo o manifesto `backend/prisma/s07-installation.json` para aplicar em ordem cronológica as **24 migrações** (`21` base em `backend/prisma/migrations/` + M22 `backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql` + M23 `backend/prisma/migrations/20261211120000_database_attachment_storage/migration.sql` + M24 `backend/prisma/migrations/20261211150000_rename_storage_tables_pt/migration.sql`) tanto em `seaf_gestao_vm` quanto em `seaf_gestao_test_v22`.
3. Comprovar em ambos os schemas: `24` migrações, `64` tabelas, `124` chaves estrangeiras, `38` triggers, `0` referências órfãs e auditoria append-only (`SQLSTATE 45000`).
4. Revogar os privilégios temporários e aplicar `ACCOUNT LOCK` na conta DDL.

## 9. Seed estrutural

Executar o seed oficial (provisiona exclusivamente os 4 perfis, regras de diligência `OPERATIONAL_DEFAULT` e catálogos necessários, sem usuários fictícios):

```bash
npm run db:seed
```

## 10. Bootstrap do primeiro ADMIN MASTER

```bash
npm run admin:bootstrap
```

Informar nome, e-mail institucional e senha forte diretamente no prompt interativo.

## 11. Armazenamento privado

Verificar que o diretório privado (ex.: `/var/lib/seaf-fluxo/storage`) possui permissão exclusiva do usuário de serviço e contém `attachments/.seaf-task-files-volume` com o mesmo valor de `TASK_FILE_VOLUME_ID`.

## 12. ClamAV

Confirmar que `ATTACHMENT_SCANNER_ENABLED=1` e `CHAT_ATTACHMENT_SCANNER_ENABLED=1` no `.env` e testar `clamscan --version`.

## 13. Testes de qualidade, integração e E2E

```bash
npm run lint
npm run prisma:validate
npm test
npm run build

# Integração conectada (exclusivamente no schema descartável de testes):
RUN_DATABASE_INTEGRATION=1 INTEGRATION_DATABASE_NAME=seaf_gestao_test_v22 npm run test:integration

# E2E Playwright (instalar Chromium se necessário):
npx playwright install chromium
npm run test:e2e
```

## 14. Inicialização dos serviços

- **Backend:** `NODE_ENV=production node backend/src/server.js` (gerenciado via `systemd` ou serviço equivalente na porta `3010`).
- **Frontend:** servir `frontend/dist` via proxy reverso Nginx/IIS com HTTPS e encaminhamento de `/api/v1` para `http://127.0.0.1:3010/api/v1`.

## 15. Verificação pós-inicialização

```bash
node scripts/vm-preflight.mjs
curl -fsS http://127.0.0.1:3010/api/v1/health/ready
```

## 16. Backup

Executar dump integral via TLS (`--single-transaction --triggers --routines --hex-blob --max-allowed-packet=64M`) e backup do volume privado de anexos/staging, registrando SHA-256. Para binários no MariaDB (`armazenamento_anexos_tarefas_diligencias` e `armazenamento_anexos_chat`), conferir contagens e `verifiedDigest` com `node backend/scripts/attachment-storage-transfer.js --verify`.

## 17. Restauração

Testar restauração do dump SQL exclusivamente em schema isolado de ensaio antes de qualquer recuperação no banco principal.

## 18. Solução de problemas

- **`BLOCK_PRISMA_MIGRATE`:** esperado ao tentar `db:migrate:deploy`; usar o executor S07 autorizado.
- **Erro TLS / `SELF_SIGNED`:** confirmar `DB_TLS_CA_FILE` apontando para a CA da VM e SAN compatível com `127.0.0.1`.
- **Upload recusado (503):** verificar serviço `clamav-daemon` / `CLAMSCAN_PATH`.
