# FLUXO — Relatório Final de Entrega (Integração ao Projeto Original)

Data de conclusão: 07/12/2026 (dentro do prazo-alvo de 08/12/2026)\
Repositório entregue: `C:\Projetos\Fluxo` (branch `feature/kanban-refactor`, somente commits locais, sem `git push`)\
Banco funcional: `seaf_gestao_functional` em `127.0.0.1:3306` (`10.11.16-MariaDB`, `server_id = 1`, TLS 1.3)\
Banco de testes isolado: `seaf_gestao_test_v21` em `127.0.0.1:3306` (TLS 1.3, conta dedicada não-`root`)\
Autoridade técnica e operacional: Nathan (DBA e Desenvolvedor)

---

## 1. Resumo Executivo

A entrega completa do projeto **FLUXO (SEAF Gestão de Tarefas)** — abrangendo a homologação integrada dos 12 SDDs (`SDD-HML-00` a `SDD-HML-11`), a adequação de transporte TLS 1.3 na porta `3306` (Opção B-Isolado), a contenção integral de 1.030 contas sintéticas com credenciais históricas e 806 sessões pendentes, os dois aceites S07 `R1` (`ORIGINAL-AUDITORIA-3306-20261207-R1` e `ORIGINAL-TEST-V21-3306-20261207-R1`), a integração Git controlada em `C:\Projetos\Fluxo`, a validação automatizada completa (702 testes offline de backend, 263 de frontend e 14 suítes / 116 testes conectados) e a validação funcional e visual em Google Chrome real nas portas originais (`3010`/`5173`) — foi **concluída e aprovada tecnicamente em 07/12/2026**.

Todos os bloqueadores de segurança e estrutura identificados durante o diagnóstico foram eliminados sem regressão nos demais sistemas da máquina (`proleite` com 83 tabelas, `phpmyadmin` com 19 tabelas e `HeidiSQL`) e sem alterar ou excluir bancos legados.

---

## 2. Situação dos 12 SDDs

| SDD | Escopo | Status | Evidência principal |
| --- | --- | --- | --- |
| SDD-HML-00 | Isolamento, TLS 1.3, CA/identidade, privilégios mínimos e S07 | **APROVADO** | TLS 1.3 na `3307` e na `3306` (Opção B-Isolado), `REQUIRE SSL` nas contas SEAF, `ACCOUNT LOCK` nos definidores, isolamento `SHOW DATABASES`. |
| SDD-HML-01 | Links vinculados (`task_links`), validação HTTP(S), CRUD e Kanban | **APROVADO** | `tasks.test.js` (Bloco 01) em `seaf_gestao_test_v21`, prova visual `#804` em `:5173`. |
| SDD-HML-02 | Anexos seguros S04 + ClamAV + armazenamento privado | **APROVADO** | `attachments.test.js`, `phase6.test.js` (11 uploads concorrentes), volume S04 (`fluxo-original-task-files-3306`) e upload `prova-clamav-final.pdf` em `:3010`. |
| SDD-HML-03 | Alerta de carga ativa (5 vs 6 atribuições) e segurança/auth | **APROVADO** | `tasks.test.js`, `auth-authorization.test.js`, `auth-stabilization.test.js`, `phase9-security.test.js`, rate limit HTTP 429 comprovado ao vivo. |
| SDD-HML-04 | Deliberações (encaminhamento, complementação, reencaminhamento, decisão) | **APROVADO** | `bloco02-sdd04-10.test.js` em `seaf_gestao_test_v21` + prova ao vivo na tarefa `#804` em `:3010`/`:5173`. |
| SDD-HML-05 | Catálogo de processos, versionamento futuro e bloqueio normativo 409 | **APROVADO** | `bloco02-sdd04-10.test.js` + RBAC 403 e bloqueio normativo 409 comprovados ao vivo em `:3010`. |
| SDD-HML-06 | Diligências sequenciais (1–3, bloqueio da 4ª) e motor de prazos | **APROVADO** | `bloco02-sdd04-10.test.js` (21 migrações) + homologação HML principal (`#18`). |
| SDD-HML-07 | Suspensões, retomadas, afastamentos, prorrogações, redistribuição, manifestações | **APROVADO** | `bloco02-sdd04-10.test.js` (incluindo isolamento do relógio, sobreposição e concorrência idempotente) + HML (`#18`). |
| SDD-HML-08 | Caixa de diligências, confirmação de recebimento e e-mail simulado (`MAIL_ENABLED=0`) | **APROVADO** | `bloco02-sdd04-10.test.js` + `phase7.test.js` + confirmação de recebimento UI na HML (`#18`) + `SMTP_HOST` ausente (`0` e-mails reais). |
| SDD-HML-09 | Agendador de vencimento/escalonamento, deduplicação e descarte obsoleto | **APROVADO** | `bloco02-sdd04-10.test.js` + 20 testes offline focados. |
| SDD-HML-10 | Kanban unificado, Dashboard, indicadores administrativos e permissões | **APROVADO** | `kanban-unified.test.js`, `phase8.test.js`, `bloco02-sdd04-10.test.js`, 263 testes frontend e capturas desktop/tablet/mobile em `:5173`. |
| SDD-HML-11 | Homologação integrada, desempenho e integração controlada ao projeto original | **APROVADO** | `RELATORIO-HOMOLOGACAO-INTEGRADA-SDD11.md` + este relatório final de entrega. |

---

## 3. Funcionalidades Implementadas

- **Núcleo de tarefas, ciclos, atribuições e Kanban unificado:** gestão por equipe/responsável, filtros combinados, CAS, idempotência, reabertura/restauração, histórico e auditoria append-only (`SQLSTATE 45000`).
- **Bloco 01:** links vinculados HTTP(S) com auditoria e contador no Kanban; anexos e imagens seguros S04 com inspeção ClamAV obrigatória (fail-closed) e storage privado com marcador de volume; alerta de sobrecarga ativa (5 sem alerta / 6 com alerta deduplicado).
- **Bloco 02:** fluxo completo de deliberações (encaminhamento, complementação, reencaminhamento, deferimento/indeferimento e fila de pendentes); catálogo administrativo de categorias, tipos, ações e versões com bloqueio normativo 409; diligências sequenciais (1–3 + bloqueio da 4ª) com caixa do destinatário e confirmação de recebimento; motor administrativo de prazos com suspensões/retomadas, afastamentos isolados por tarefa/ciclo, prorrogações com controle de limite e idempotência, redistribuição excepcional sem reinício de prazo, manifestações administrativas e escalonamento automático de avisos sem duplicatas.
- **Segurança S07 e transporte:** TLS 1.2/1.3 obrigatório com verificação estrita de CA e identidade (`DB_TRANSPORT=tls`, `DB_TLS_CA_FILE`), `sql_mode` estrito por sessão em `backend/src/infrastructure/database/prisma.js`, executores S07 versionados (`A-3306-1.0.1` e `T-3306-1.0.1`) e guard de integração para `seaf_gestao_test_v21`.

---

## 4. Resultado da Integração Git (`C:\Projetos\Fluxo`)

- **Branch:** `feature/kanban-refactor` (histórico preservado sem reescrita; `git push` mantido bloqueado).
- **Tag de salvaguarda pré-integração:** `backup/pre-bloco02-20261207` apontando para `dfd24ba03e1e6a9106488f1e3e193d33f6027e84`.
- **Merge controlado (`--no-ff`, zero conflitos):** `f338650`.
- **Promoção exclusiva das 7 migrações incrementais (`14 → 21`):** `90e6ac0`, excluindo explicitamente `20261207120000_restore_audit_update_guard` (restrita ao clone HML).
- **Fidelidade de checksums (`21/21`):** `.gitattributes` fixando `eol=crlf` nas migrações `1..14` e `21` e `eol=lf` nas migrações `15..20`, garantindo **`CHECKSUMS_EXACT=21/21`** contra `seaf_gestao_functional._prisma_migrations` sem modificar nenhuma das 14 migrações iniciais.
- **Arquivos privados preservados:** `.env`, `.seaf-local.env`, `backend\storage` (arquivos legados mantidos intactos junto ao volume S04) e diretórios externos `C:\Projetos\Fluxo-Backups-3306`, `C:\Projetos\Fluxo-TLS-3306` e `C:\Projetos\Fluxo-ClamAV-DB` fora do Git.

---

## 5. Resultado dos Aceites S07 e Registro Separado do Hardening de `mysql.db`

### 5.1 Registro Separado — Hardening de `mysql.db` na Instância `3306`
- **Fundamento da autorização:** interrupção preventiva do executor `A-3306-1.0.0` (`AUDIT_3306: ESCOPO_GRANTS`) antes de qualquer DDL, seguida de confirmação expressa de Nathan (`continue` após relatório do bloqueador e ratificação no aceite R1).
- **Estado anterior:** `mysql.db` possuía 2 linhas anônimas legadas do XAMPP (`Host='%'`, `User=''`, `Db='test'` e `Db='test\_%'`, com `Select/Insert/Create/Drop = Y`), concedendo a todas as contas MariaDB acesso de escrita/DDL ao schema `test` (0 tabelas) e `test_*`, quebrando o isolamento entre schemas.
- **Intervenção executada:** `DELETE FROM mysql.db WHERE Host = '%' AND User = '' AND Db IN ('test', 'test\\_%'); FLUSH PRIVILEGES;` (`remAnon = 0`). Nenhuma alteração adicional foi feita em privilégios globais.
- **Preservação e compatibilidade comprovadas:** o schema `test` permaneceu preservado (`testDbPreserved=1`), `proleite` permaneceu intacto (83 tabelas, `proleite_consulta@127.0.0.1` inalterada), `phpmyadmin` permaneceu intacto (19 tabelas, `pma@localhost` inalterada) e `SHOW DATABASES` em `seaf_functional_run@127.0.0.1` e `seaf_test_v21_run@127.0.0.1` passou a exibir exclusivamente `information_schema` e o respectivo schema autorizado.
- **Possibilidade de reversão:** totalmente reversível por reinserção das duas linhas padrão em `mysql.db` seguida de `FLUSH PRIVILEGES` (não recomendado por razões de segurança).

### 5.2 Aceite 1 — `ORIGINAL-AUDITORIA-3306-20261207-R1` (`A-3306-1.0.1`)
- **Executor:** `scripts/original-audit-repair-3306.mjs`, SHA-256 `08521a331d5f68994bdbaa63ab59294bcb58fc39cd1fc04a61d0f9abe7c203cb`.
- **Janela UTC:** `2026-12-07T15:14:18.727Z` a `2026-12-07T23:14:18.727Z` (arquivo `original-auditoria-3306-R1-aprovacao.json`, SHA-256 `27f19cfb9a72c426ad137ba24c0ba753390d435ebb4f92632d9259c152b963ac`).
- **Pré-voo aprovado:** TLS 1.3 (`TLS_AES_256_GCM_SHA384`), recusa sem TLS comprovada, `0` sessões concorrentes, `0` `ACTION_STATEMENT` nulos sob o definidor, backup `fcdb7e9a...` validado.
- **Resultado (`Aplicar` + `Verificar`):** `trg_audit_events_append_only_update` restaurado exclusivamente (sem 22ª migração); triggers `37` (`5ec53bef...`) → **`38`** (`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`); estrutura `64263e75...` preservada; `21` migrações intactas; `2.463` `audit_events` intactos (`4f947a0f...`); `119` FKs / `0` órfãos.
- **Conta definidora:** `seaf_dev3306_audit_definer@127.0.0.1` restrita exclusivamente a `GRANT TRIGGER ON seaf_gestao_functional.audit_events` + `REQUIRE SSL` + `ACCOUNT LOCK` (comprovado `ERROR 4151: Access denied, this account is locked`).
- **Prova funcional em runtime (`seaf_functional_run@127.0.0.1`, TLS 1.3):** `insertAccepted: true`, `updateBlocked: true` (`SQLSTATE 45000`), `deleteBlocked: true` (`SQLSTATE 45000`), `rollbackVerified: true`.

### 5.3 Aceite 2 — `ORIGINAL-TEST-V21-3306-20261207-R1` (`T-3306-1.0.1`)
- **Executor:** `scripts/original-test-v21-provision-3306.mjs`, SHA-256 `c8316ede8b11ad0bb90d0ae51571c810fa81f8deb970a64d15ef046f700ab35f`.
- **Janela UTC:** `2026-12-07T15:15:16.462Z` a `2026-12-07T23:15:16.462Z` (arquivo `original-test-v21-3306-R1-aprovacao.json`, SHA-256 `c4bd403a710332ac4bc296360fda2bd958ec3338ff81e709d5b532eec8a5f3a7`).
- **Resultado (`Aplicar` + `Verificar`):** schema `seaf_gestao_test_v21` criado do zero, `21/21` migrações aplicadas em TLS 1.3, estrutura `64263e75...`, `38` triggers (`105daee8...`, `DEFINER=seaf_test_v21_ddl@127.0.0.1`), `0` dados reais copiados.
- **Contas exclusivas (sem `root`):** `seaf_test_v21_ddl@127.0.0.1` reduzida aos 18 grants residuais exatos de definidor (`SELECT`/`UPDATE`/`TRIGGER` apenas nas tabelas referenciadas pelos triggers) + `REQUIRE SSL` + `ACCOUNT LOCK` (`ERROR 4151`); `seaf_test_v21_run@127.0.0.1` com `REQUIRE SSL` e apenas `SELECT, INSERT, UPDATE, DELETE` em `` `seaf\_gestao\_test\_v21`.* ``; recusa sem TLS comprovada em ambas; isolamento comprovado (`visibleSchemas = [information_schema, seaf_gestao_test_v21]`); prova `INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK` aprovada; `TEST_DATABASE_URL` atualizada no `.env` local.

---

## 6. Resultado da Contenção de Segurança e Adequação TLS

- **Transporte TLS na porta `3306` (Opção B-Isolado):** `C:\Projetos\Fluxo-TLS-3306\ca.pem` (`1449f759...`) e `server.pem` (`ca0d5faf...`, `SAN=IP:127.0.0.1, DNS:localhost`); `bind-address=127.0.0.1`, `have_ssl=YES`, `tls_version=TLSv1.2,TLSv1.3`, `require_secure_transport=OFF` e `sql_mode` global preservado. `seaf_functional_run@127.0.0.1` endurecida (wildcard removido, `REQUIRE SSL` ativo; recusa sem TLS `ER_ACCESS_DENIED_ERROR`, recusa CA não confiável `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, recusa identidade `ERR_TLS_CERT_ALTNAME_INVALID`). `proleite` (83 tabelas), `phpmyadmin` (19 tabelas) e `HeidiSQL` (`localhost` fallback) 100% preservados.
- **Contenção das credenciais históricas (`correlationId = 820010b8-e9b1-4df5-bf71-d00c0d57f8e2`, TLS 1.3):**
  - `seaf_gestao_functional`: **232** contas sintéticas rotacionadas (189 ativas / 43 inativas preservadas), `0` sessões pendentes, `+232` auditorias (`2.231 → 2.463`).
  - `seaf_gestao_test`: **376** contas sintéticas rotacionadas (354 ativas / 22 inativas preservadas), **421 sessões revogadas**, `+376` auditorias (`2.335 → 2.711`).
  - `seaf_gestao_recovery`: **422** contas sintéticas rotacionadas (361 ativas / 61 inativas preservadas), **385 sessões revogadas**, `+422` auditorias (`4.761 → 5.183`).
  - **Total:** **1.030 contas fictícias rotacionadas** com segredos únicos de 32 bytes em Argon2id, **806 sessões revogadas**, **1.030 eventos de auditoria** registrados e **`0` correspondências remanescentes** na nova varredura integral dos **11 schemas `seaf_*`** (2.353 contas varridas).
- **ClamAV ativo (fail-closed):** base atualizada (`03/12/2026`, sem aviso >7 dias) em `C:\Projetos\Fluxo-ClamAV-DB` + volume S04 (`fluxo-original-task-files-3306`) operacional.

---

## 7. Estrutura Final do Banco Funcional (`seaf_gestao_functional`)

| Métrica | Valor verificado |
| --- | --- |
| Instância | `127.0.0.1:3306`, `server_id = 1`, `10.11.16-MariaDB`, TLS 1.3 (`TLS_AES_256_GCM_SHA384`) |
| Migrações concluídas | **21 / 21** (checksums 100% idênticos a `backend/prisma/migrations/`) |
| Tabelas / FKs / Constraints / Índices | **60** / **119** / **279** / **236** |
| Assinatura estrutural (`structureDigest`) | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` |
| Triggers | **38** (digest canônico `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`; 37 originais + `trg_audit_events_append_only_update` com `DEFINER=seaf_dev3306_audit_definer@127.0.0.1` em `ACCOUNT LOCK`) |
| Integridade referencial | **0 órfãos** em todas as 119 FKs |
| Auditoria append-only | Comprovada (`INSERT` OK, `UPDATE 45000` bloqueado, `DELETE 45000` bloqueado, `ROLLBACK` OK; `2.552` registros preservados após prova sintética controlada) |
| Isolamento (`SHOW DATABASES`) | `information_schema`, `seaf_gestao_functional` |

---

## 8. Estrutura Final do Banco de Testes (`seaf_gestao_test_v21`)

| Métrica | Valor verificado |
| --- | --- |
| Schema isolado | `seaf_gestao_test_v21` (`utf8mb4_unicode_ci`) — legado `seaf_gestao_test` preservado intacto (31 tabelas) |
| Conta de execução (NÃO `root`) | `seaf_test_v21_run@127.0.0.1` (`REQUIRE SSL`, exclusivamente DML `SELECT, INSERT, UPDATE, DELETE`) |
| Conta definidora | `seaf_test_v21_ddl@127.0.0.1` (18 grants residuais + `REQUIRE SSL` + `ACCOUNT LOCK`) |
| Migrações / Tabelas / FKs / Constraints / Índices / Triggers | **21** / **60** / **119** / **279** / **236** / **38** (`64263e75...` / `105daee8...`) |
| Integridade pós-14 suítes | **0 órfãos** nas 119 FKs, `424` eventos de auditoria sintéticos, `0` dados reais |
| Isolamento (`SHOW DATABASES`) | `information_schema`, `seaf_gestao_test_v21` (recusa `1044` provada em `seaf_gestao_functional`, `seaf_gestao_test`, `seaf_gestao_recovery`, `proleite`, `seaf_gestao_dev`, `seaf_chat_homologation` e probes aleatórios) |

---

## 9. Resultado dos Testes Automatizados (`C:\Projetos\Fluxo`)

| Bateria | Resultado | Detalhes / Evidência |
| --- | --- | --- |
| `prisma:validate` e `prisma:generate` | **APROVADO (0)** | Schema Prisma 7.10.1 válido; `21/21` checksums exatos |
| Backend offline (`test:safe`) | **702 / 702 aprovados** | 134 suítes, 0 falhas, 0 ignorados (inclui `original-3306-s07.test.mjs`) |
| Frontend completo (`test`) | **263 / 263 aprovados** | 29 arquivos de teste, 0 falhas |
| Integração conectada (`seaf_gestao_test_v21`, TLS 1.3 + ClamAV) | **14 / 14 suítes · 116 / 116 testes aprovados** | 0 falhas, 0 ignorados (`integracao-test-v21-20261207.log` + `integracao-test-v21-retest3-20261207.log`, SHA-256 `d50cde32...`), `seaf_gestao_functional` 100% intocado (`4f947a0f...`) |
| `npm run lint` | **APROVADO (0 erros)** | 0 erros no backend e frontend (7 avisos preexistentes no frontend) |
| `npm run build` | **APROVADO (0)** | `tsc --noEmit && vite build` (649 ms) |
| `git diff --check` | **APROVADO (0)** | Sem conflitos ou espaços espúrios |

---

## 10. Resultado da Homologação Funcional e Visual (Ambiente Original `:3010` / `:5173`)

- **Provas funcionais ao vivo em `:3010` (tarefa sintética `#804`, `96d40edd-2a9e-4114-93d4-928bc07bba31`, contas sintéticas `@validacao-final.test` desativadas e sessões revogadas ao término):**
  - Autenticação real dos 4 perfis (`ADMIN_MASTER`, `SECRETARY`, `MANAGER`, `TECHNICIAN`).
  - Upload real inspecionado pelo ClamAV (`/api/v1/task-uploads/staged` → `prova-clamav-final.pdf`, `Verificado`) promovido na criação da tarefa com link vinculado (`https://seaf.exemplo.invalid/prova-final`).
  - Aceite pelo Técnico, encaminhamento e deferimento de deliberação, criação no catálogo processual pelo Secretário, bloqueio RBAC `403` ao Gestor e bloqueio normativo `409` à publicação normativa.
  - Fluxos complementares de diligências 1–3, bloqueio da 4ª, afastamentos, prorrogações, redistribuição, manifestações, escalonamento e confirmação de recebimento comprovados tanto nas 14 suítes conectadas em `seaf_gestao_test_v21` quanto nas 20 capturas em navegador real da HML (`#18`, `RELATORIO-HOMOLOGACAO-INTEGRADA-SDD11.md`).
- **Validação visual em Google Chrome real (`C:\Projetos\Fluxo-Backups-3306\validacao-visual-original-20261207\`):**
  - **14 / 14 capturas aprovadas** (`validacao-original-resumo.json`), cobrindo `/login`, `/kanban`, `/dashboard`, `/usuarios`, `/catalogo-processos`, `/tarefas/:id`, `/tarefas/:id/historico`, `/deliberacoes`, `/diligencias` e `/notificacoes` em **Desktop (`1440×900`)**, **Tablet (`768×1024`)** e **Mobile (`390×844`)**.
  - **0 overflow horizontal**, **0 `pageerror`**, **0 HTTP 500**, **`SMTP_HOST` não configurado / `MAIL_ENABLED=0`** (zero e-mails reais enviados; apenas entregas simuladas em log).
  - Contas temporárias de validação 100% desativadas (`activeSynth = 0`, `unrevSynth = 0`).

---

## 11. Evidências de Desempenho (`:3010`, MariaDB `3306` em TLS 1.3)

| Operação / Endpoint | Latência medida (ms) |
| --- | ---: |
| `GET /api/v1/health` | 13 ms |
| `GET /api/v1/health/ready` | 6 ms |
| `POST /api/v1/auth/login` (Argon2id) | 109 ms |
| `GET /api/v1/kanban` | 66 ms |
| `GET /api/v1/dashboard` | 244 ms |
| `GET /api/v1/process-catalog` | 27 ms |
| `GET /api/v1/diligences/overview` | 3 ms |
| `GET /api/v1/tasks/deliberations/pending` | 16 ms |
| `GET /api/v1/tasks/:id` | 85 ms |
| `GET /api/v1/notifications` | 10 ms |
| `POST /api/v1/task-uploads/staged` (ClamAV real `clamscan`) | 11.712 ms |

---

## 12. Procedimento de Inicialização do FLUXO (`C:\Projetos\Fluxo`)

1. Garantir MariaDB XAMPP ativo em `127.0.0.1:3306` com `have_ssl=YES` (CA em `C:\Projetos\Fluxo-TLS-3306\ca.pem`).
2. Carregar as variáveis locais de `.seaf-local.env` (que herda `.env` via `dotenv`, mantendo `PORT=3010`, `MAIL_ENABLED=0`, `DB_TRANSPORT=tls`, `DB_TLS_CA_FILE=C:/Projetos/Fluxo-TLS-3306/ca.pem`, `CLAMSCAN_PATH`, `CLAMAV_DB_PATH=C:/Projetos/Fluxo-ClamAV-DB`, `ATTACHMENT_SCANNER_ENABLED=1` e `TASK_FILE_VOLUME_ID=fluxo-original-task-files-3306`).
3. Iniciar backend na porta `3010`: `node backend/src/server.js`.
4. Iniciar frontend na porta `5173` com `SEAF_LOCAL_API_PORT=3010` e `VITE_API_URL=/api/v1`: `npm run dev --workspace frontend -- --host 127.0.0.1 --port 5173 --strictPort`.
5. Validar prontidão: HTTP `200` em `http://127.0.0.1:3010/api/v1/health/ready` e `http://127.0.0.1:5173/login`.

---

## 13. Backups e Plano de Recuperação (`C:\Projetos\Fluxo-Backups-3306`, ACL Restrita, Fora do Git)

| Artefato | Tamanho (bytes) | SHA-256 |
| --- | ---: | --- |
| `seaf_gestao_functional-pre-integracao-20261207.sql` | 7.831.936 | `fca15812001dd69494a663bb53dcf5397d3bc0ee545fab4be702446f26361710` |
| `seaf_gestao_functional-pos-contencao-pre-auditoria-20261207.sql` | 7.947.326 | `fcdb7e9a122fe033415d3503414f220912abfdfc1df0accbb650c2550ca214b7` |
| `seaf_gestao_test-pre-integracao-20261207.sql` | 6.628.540 | `199369ee7b2c7fdf693a323ffdd3996ffb81840a26e3a508e77ce5924c50713c` |
| `seaf_gestao_recovery-pre-contencao-20261207.sql` | 9.894.943 | `4610a5b06637418998d64f7771b274c7dbcba6edfb032efb81b4c7acf8386392` |
| `my.ini.pre-tls.bak` | 5.776 | `e83d7ba587d35e5e2d1ca2342d7b625c2b7cbab09649244b7246befae0c9602e` |
| `fluxo-env.pre-tls.bak` | 1.156 | `745f9bad90162c336a7063958103c76cbf2b342a2af20b36cb9c9093b6f918d3` |
| `fluxo-seaf-local-env.pre-tls.bak` | 801 | `500557010304e1a4f8bd79ab603138b01c282de8296bc70bc40e5789812ba0d3` |

**Recuperação validada:** parar os serviços (`3010`/`5173`), conferir o `.sql.sha256`, restaurar via `mariadb.exe --ssl-ca=C:\Projetos\Fluxo-TLS-3306\ca.pem --ssl-verify-server-cert` e revalidar contagens de tabelas/triggers/migrações/órfãos. Para reversão do TLS, restaurar `my.ini.pre-tls.bak` e os `.env.pre-tls.bak` e reiniciar o MariaDB `3306`.

---

## 14. Commits Locais (`C:\Projetos\Fluxo`, branch `feature/kanban-refactor`, sem `git push`)

- Tag de salvaguarda: `backup/pre-bloco02-20261207` (`dfd24ba`)
- `f338650` `merge(bloco02): integra homologacao (SDD-HML-00 a 11) em feature/kanban-refactor`
- `90e6ac0` `chore(prisma): promove as 7 migracoes incrementais (14->21) do Bloco 01 e Bloco 02`
- `46ceca9` `docs(integracao): fixa EOL das 21 migracoes e consolida evidencias e aceites S07 (3306)`
- `ea5f402` `feat(s07): aplica sql_mode estrito por sessao, executores S07 3306 e registra aceites FASES 3 e 4`
- `58c803a` `fix(s07): corrige digest real dos corpos de triggers (5ec53bef->105daee8) nos executores R1 da 3306`
- Commit final de encerramento (suporte do guard de integração a `seaf_gestao_test_v21`, relatório final de entrega, `VALIDATION-REPORT.md` e `HANDOFF.md`).

Revisão de segurança: `0` segredos, `0` chaves privadas, `0` dumps e `0` arquivos privados no índice Git. **`git push` permanece bloqueado** aguardando revisão final do histórico remoto e autorização explícita de Nathan.

---

## 15. Pendências Institucionais Preservadas

Permanecem **formalmente preservadas como pendências institucionais** (nenhuma regra provisória foi publicada como definitiva):
1. As **5 divergências normativas** do catálogo de prazos administrativos (publicação normativa bloqueada com HTTP `409`).
2. O **procedimento excepcional de atualização retroativa** de prazos em processos em andamento.
3. A decisão futura sobre habilitação de SMTP real (`MAIL_ENABLED=1`) em ambiente de produção.
4. A revisão do histórico Git remoto antes de qualquer `git push` autorizado.

---

## 16. Situação Final de Entrega

- **Status geral:** **ENTREGUE E HOMOLOGADO LOCALMENTE** em 07/12/2026 (1 dia antes do prazo-alvo de 08/12/2026).
- **Serviços ativos e saudáveis:**
  - **FLUXO Original (`C:\Projetos\Fluxo`):** Backend `http://127.0.0.1:3010/api/v1` (HTTP 200), Frontend `http://127.0.0.1:5173` (HTTP 200), MariaDB `127.0.0.1:3306` (TLS 1.3), ClamAV ativo, `MAIL_ENABLED=0`.
  - **FLUXO HML (`C:\Projetos\Fluxo-HML`):** Backend `:3011`, Frontend `:5174`, MariaDB `:3307` (TLS 1.3) preservados.

## 17. Entrega da M22 no projeto original — 09/12/2026

O checkpoint `5ff9692a35b55c7a10b28d30ad378ac082de87c2` foi integrado localmente em `feature/kanban-refactor` no commit `ea63d1dd36ac38a3a0e1711a1ffc19c0f0062230`. A execução S07 preservou os 19.232 registros preexistentes e a cadeia dos 21 checksums anteriores. O schema funcional chegou a 22 migrações, 62 tabelas, 122 FKs, 286 constraints, 243 índices e 38 triggers, sem órfãos. A auditoria append-only foi confirmada com rollback. Os grants da conta temporária foram revogados e o bloqueio foi testado. [Aceite e evidências S07](ACEITE-M22-ORIGINAL-3306.md)

A aplicação está em http://localhost:5173, com API em 3010, TLS ativo no MariaDB e `MAIL_ENABLED=0`. A M22 preservou os 35 registros ativos de anexos publicados. Três objetos estão íntegros e 32 seguem sem um objeto identificado pela chave original. Os sete arquivos recuperados da HML permanecem em guarda separada. As cinco divergências normativas e a decisão sobre atualização retroativa seguem pendentes.

A campanha isolada validou 117 casos nas 14 suítes, incluindo o reteste com ClamAV da suíte de anexos. Passaram 713 testes offline de backend, 263 de frontend, Prisma Validate e Generate, ESLint e build. O Chrome registrou 42 capturas nos quatro perfis e tamanhos de tela. O download autenticado dos três anexos históricos íntegros no banco funcional ainda precisa de confirmação com um perfil autorizado. [Resultados da validação](VALIDATION-REPORT.md)

## 18. Verificação de encerramento — 09/12/2026

O banco funcional foi inspecionado em snapshot somente leitura. A M22 conservou a assinatura estrutural aprovada, os 22 checksums, as 62 tabelas, as 122 chaves estrangeiras, os 38 triggers e zero órfãos. A conta DDL continuava bloqueada e sem grants em schemas, tabelas ou colunas. As únicas tabelas preexistentes com mudança de digest desde o snapshot anterior à migração foram `email_deliveries`, `notifications` e `outbox_events`, após a retomada do serviço. Os logs registraram envio simulado, com SMTP desativado. Os oito arquivos do volume original conservaram os tamanhos e hashes do backup. [Aceite S07 atualizado](ACEITE-M22-ORIGINAL-3306.md)

A trilha individual dos 32 anexos confirmou o staging e os eventos do ciclo ou da tarefa, sem registros que relacionem as chaves originais às cópias em outros volumes. Há correspondência de bytes, tamanho e MIME para os 32, insuficiente para autorizar uma reposição. Os três PDFs disponíveis pertencem a tarefas sintéticas da campanha anterior e passaram na verificação de tamanho, MIME e SHA-256. Nenhum vínculo foi alterado. Os sete objetos HML permanecem separados. O plano exige uma cópia identificada pela chave no volume original ou um manifesto de movimentação que vincule o registro a outra chave. Depois de obter essa evidência, validar os hashes, o tamanho e o MIME e obter autorização específica antes de repor cada objeto.

A auditoria de publicação percorreu os 19 commits inicialmente ausentes da branch remota, considerando versões históricas dos arquivos, mensagens e objetos. Confirmou senhas de fixtures fixas no histórico do checkpoint `e7ca431`. Esse commit também é alcançável pela branch remota `homologacao`. A publicação da branch `feature/kanban-refactor` foi bloqueada. O saneamento proposto preserva uma referência local protegida, confirma o alcance das credenciais antigas e sua contenção, prepara um candidato limpo a partir da ponta remota da feature com as alterações cumulativas revisadas e audita novamente a árvore, os commits e os objetos. Qualquer tratamento do histórico já publicado em homologação exige decisão própria do mantenedor.

No teste de estabilidade passaram **117 de 117 casos em uma única execução das 14 suítes** com ClamAV ativo e o limite padrão de 30 segundos. O frontend em 5173 e a API em 3010 permaneceram disponíveis. A nova campanha de login, permissões e downloads no ambiente funcional aguarda contas de teste autorizadas. [Relatório de validação atualizado](VALIDATION-REPORT.md)

## 19. Validação autenticada e saneamento para publicação

Na API original, os quatro perfis fizeram login e confirmaram suas permissões. Administrador e Secretário leram a tarefa sintética, seus links e os três PDFs já disponíveis. Os seis downloads retornaram HTTP 200 com MIME, tamanho, SHA-256 e cache privado conferidos. Gestor e Técnico, sem vínculo com a tarefa, receberam HTTP 404 no detalhe, nos links e nos downloads. Técnico recebeu HTTP 403 no dashboard e na visão geral de diligências. Os quatro perfis consultaram a listagem, o Kanban e o histórico. A campanha preservou as contagens de tarefas e anexos. As quatro contas temporárias foram desativadas, com zero sessões ativas, zero tokens de recuperação pendentes e oito eventos de auditoria de provisionamento e encerramento.

O candidato foi montado em um worktree a partir de dfd24ba, ponta remota previamente verificada da feature. O histórico anterior foi preservado em referência local privada. A comparação incluiu todos os arquivos e confirmou que os ajustes se limitaram à documentação e à geração aleatória da senha usada na fixture de recuperação. As 22 migrações, executores S07, código do frontend e código do backend permanecem idênticos à versão funcional. Trinta e dois anexos históricos aguardam prova do vínculo físico, e os sete objetos HML seguem guardados separadamente. As cinco divergências normativas e a atualização retroativa seguem pendentes de decisão institucional.

A auditoria do candidato examinou toda a árvore introduzida e seus objetos, comparou o material com as duas credenciais históricas identificadas e conservou senhas de teste apenas como valores negativos ou mocks sem vínculo com contas. As duas credenciais históricas estão ausentes do candidato. Uma já estava invalidada nas contas ativas da instância original. A outra foi invalidada, sob autorização específica, em 17 fixtures confirmadas nos schemas funcional, de recuperação e de teste v21, com oito sessões revogadas e auditoria preservada. As leituras posteriores confirmaram zero contas ativas com a credencial nesses três schemas.

## 17. Retomada Antigravity e Publicação Definitiva — 09/12/2026

- **Contenção HML concluída (`127.0.0.1:3307`):** `13` contas sintéticas em `seaf_gestao_hml_test` (`13` sessões revogadas) e `7` em `seaf_hml_ref_block02` rotacionadas sob transação e auditoria; `seaf_gestao_hml` preservado (`0` correspondências); revalidação final com `0` correspondências e `0` sessões órfãs.
- **Auditoria e publicação:** histórico saneado a partir de `dfd24ba` (`4bc1c64` + commit de encerramento documental), enviado em fast-forward exclusivo para `origin/feature/kanban-refactor`.
- **Pendências remanescentes:** recuperação de `32` anexos históricos no storage original, `5` divergências normativas e decisão sobre atualização retroativa.
