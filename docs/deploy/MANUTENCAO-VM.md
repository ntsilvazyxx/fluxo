# FLUXO — Runbook de Manutenção em VM (`SDD-DEPLOY-01`)

## 1. Inicialização e encerramento

- **Linux (`systemd`):**
  ```bash
  sudo systemctl status seaf-fluxo-api mariadb clamav-daemon nginx
  sudo systemctl restart seaf-fluxo-api
  ```
- **Windows:** reutilizar `iniciar_seaf.bat` e `parar_seaf.bat` na raiz do projeto (validam `127.0.0.1`, porta, TLS e PIDs).

## 2. Atualização do sistema (novo release)

1. Gerar backup integral do banco (`--single-transaction --triggers --routines --hex-blob`) e do volume privado de anexos.
2. Parar a API (`seaf-fluxo-api`).
3. Atualizar código para o commit homologado:
   ```bash
   git fetch origin
   git checkout <COMMIT_HOMOLOGADO_SHA>
   npm ci
   npm run prisma:generate
   npm run build --workspace frontend
   ```
4. Caso existam novas migrações, aplicar **somente** mediante aceite S07 e executor homologado.
5. Reiniciar a API e validar `node scripts/vm-preflight.mjs` e `/api/v1/health/ready`.

## 3. Atualização de dependências

- Nunca usar `npm install` diretamente em produção para alterar `package-lock.json`.
- Atualizações de segurança devem ser validadas em branch de homologação com `npm test`, `npm run lint`, `npm run build` e `test:integration` antes da publicação.

## 4. Manutenção do banco de dados

- Contas runtime (`seaf_app_run`) não possuem privilégios DDL.
- Qualquer alteração estrutural exige conta DDL temporária com `REQUIRE SSL`, backup prévio, janela registrada, revogação de privilégios e `ACCOUNT LOCK` ao término.
- Nunca desativar triggers de auditoria append-only (`SQLSTATE 45000`) em operação normal.

## 5. Gestão de certificados TLS

- Monitorar validade dos certificados (`openssl x509 -enddate -noout -in /etc/seaf-fluxo/tls/ca.pem`).
- Renovar antes do vencimento, reiniciar MariaDB e backend sem desabilitar `DB_TRANSPORT=tls` ou validação de identidade.

## 6. Gestão de credenciais

- Armazenar credenciais administrativas do MariaDB em cofre institucional persistente.
- Rotacionar `JWT_ACCESS_SECRET` ou senhas de serviço em janela programada; alteração de `JWT_ACCESS_SECRET` invalida tokens ativos.

## 7. Backup e restauração

- **Frequência recomendada:** backup diário do MariaDB (`mariadb-dump --single-transaction --triggers --routines --hex-blob --max-allowed-packet=64M` via TLS, preservando `armazenamento_anexos_tarefas_diligencias` e `armazenamento_anexos_chat`) + sincronização do volume privado de staging/anexos + registro de SHA-256.
- **Ensaio de restauração:** validar periodicamente a restauração em schema temporário isolado (conferindo `24` migrações, `64` tabelas, `124` FKs, `38` triggers e `node backend/scripts/attachment-storage-transfer.js --verify`). A exportação/restauração via conector S07 já está homologada; a validação manual pela interface do HeidiSQL permanece pendente.
- **Drivers de armazenamento (`local` / `database`):** com `database` ativo, manter `max_allowed_packet >= 64M` e ClamAV operacional. Em rollback para `local`, reidratar e conferir SHA-256 dos binários nos caminhos locais antes de alterar os drivers no `.env`.

## 8. Logs e monitoramento

- Acompanhar logs da API (`journalctl -u seaf-fluxo-api` ou `.artifacts/seaf-api.*.log`), Nginx e MariaDB.
- Monitorar `/api/v1/health/ready`, espaço em disco do volume de anexos e atualização do ClamAV (`freshclam`).

## 9. Recuperação de falhas e rollback

1. Parar a API imediatamente diante de erro crítico após deploy.
2. Reverter o código para o commit anterior (`git checkout <COMMIT_ANTERIOR>`), reconstruir (`npm ci && npm run build --workspace frontend`).
3. Caso tenha havido DDL com falha parcial, restaurar a partir do dump integral validado em ambiente isolado antes de religar a aplicação.
