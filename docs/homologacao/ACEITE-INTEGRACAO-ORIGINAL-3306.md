# Relatório Consolidado e Aceite de Integração ao Projeto Original (`C:\Projetos\Fluxo` / `3306`)

Data: 07/12/2026  
Status: **Diagnóstico concluído (somente leitura na `3306`). Nenhuma alteração foi executada em `C:\Projetos\Fluxo`, na instância `3306`, nem em remoto Git.**

---

## 1. Estado atual do projeto original (`C:\Projetos\Fluxo`)

- **Branch / HEAD:** `feature/kanban-refactor` em `dfd24ba03e1e6a9106488f1e3e193d33f6027e84` (worktree 100% limpo, sincronizado com `origin/feature/kanban-refactor`).
- **Serviços locais originais:** portas `3010` (API) e `5173` (frontend) **inativas** no momento da inspeção; MariaDB XAMPP ativo na porta `3306` (`PID 2008`, escutando em `0.0.0.0:3306` e `:::3306`).
- **Configuração local sanitizada (`.env` + `.seaf-local.env`):**
  - `NODE_ENV=development`, `FLUXO_ENV` não definido, `PORT=3010`, `DB_TRANSPORT=loopback` (sem `DB_TLS_CA_FILE`), `MAIL_ENABLED=0`, `LOGIN_RATE_MAX_ATTEMPTS=10`.
  - `DATABASE_URL` aponta para `127.0.0.1:3306/seaf_gestao_functional` (conta `seaf_functional_run`).
  - `TEST_DATABASE_URL` aponta para `127.0.0.1:3306/seaf_gestao_test` (conta `root`).
  - `backend/prisma/migrations/` contém apenas as **14 migrações iniciais** (198 instruções).

---

## 2. Estado atual da base original (`127.0.0.1:3306`, inspeção somente leitura)

- **Instância:** MariaDB `10.11.16-MariaDB`, `server_id = 1`, `datadir = C:\xampp\mysql\data\`, `log_bin = 0`, **`have_ssl = DISABLED`**, `sql_mode = IGNORE_SPACE,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION` (difere do `sql_mode` estrito da `3307`).
- **Quiescência observada:** **0 sessões concorrentes** em `seaf_gestao_functional` e `seaf_gestao_test`.

### 2.1 Banco principal configurado (`seaf_gestao_functional`) — **DESCOBERTA CRÍTICA**

| Item | Estado real observado na `3306` |
| --- | --- |
| **Migrações (`_prisma_migrations`)** | **21/21 concluídas** (sem rollback) — os 21 nomes, checksums e `applied_steps_count` coincidem **100% byte-a-byte** com as 14 iniciais + `20261203150000_task_links` + as 6 do Bloco 02! |
| **Estrutura / Inventário** | **60 tabelas**, **119 FKs**, **279 constraints**, **236 índices distintos**, `utf8mb4_unicode_ci`, `structureDigest = 64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` (idêntico ao estado final de 21 migrações!) |
| **Integridade referencial e dados** | **0 referências órfãs** nas 119 FKs; **18.338 registros** (46 tabelas não vazias, **2.231** em `audit_events`); **572 usuários** (0 e-mails `@*.mt.gov.br`, 364 em padrões sintéticos `.invalid`/`.local`/`@example.*`) |
| **Triggers e Auditoria — DEFECTO DETECTADO** | **37 triggers** (todos `DEFINER=root@127.0.0.1`). **`trg_audit_events_append_only_update` está AUSENTE** (`update: false`, `delete: true`) — mesmo sintoma do dump de transferência de 04/12 (`seaf_hml_ref_block02.sql`), deixando `audit_events` vulnerável a `UPDATE`! |

### 2.2 Banco de testes configurado (`seaf_gestao_test`) e demais schemas `seaf_*` na `3306`

| Schema na `3306` | Tabelas | Migrações | Triggers | `trg_audit_update` | Observação |
| --- | ---: | ---: | ---: | --- | --- |
| `seaf_gestao_functional` | 60 | 21 (exatas B1+B2) | 37 | **AUSENTE** | Alvo principal do `.env`; requer contenção de credenciais + restauração do trigger de auditoria |
| `seaf_gestao_test` | 31 | 9 (histórico parcial/repetido) | 19 | Presente | Alvo `TEST_DATABASE_URL`; 12.698 registros; histórico legado incompleto (4 entradas `20261111171000`) |
| `seaf_gestao_dev` | 32 | 7 | 19 | Presente | Legado (2 usuários) |
| `seaf_gestao_recovery` | 31 | 6 | 19 | Presente | Legado (817 usuários) |
| `seaf_chat_homologation` | 43 | 11 | 37 | Presente | Legado (429 usuários) |
| `seaf_gestao_hml` / `seaf_gestao_hml_test` | 0 / 0 | 0 / 0 | 0 / 0 | N/A | Placeholders vazios de 02/12 |
| `seaf_qa_workflow_*` (4 schemas) | 44 | 0 | 38 | Presente | Schemas auxiliares de QA (0–2 usuários) |

---

## 3. Resultado da sonda de credenciais históricas (somente leitura, sanitizado)

Verificação em memória por `argon2.verify` contra as duas senhas históricas de fixture (`090b203e`, `1013cc62`, `eebf2c73`), sem registro de senhas, e-mails ou hashes:

| Schema (`3306`) | Usuários varridos | Correspondências | Ativas | Inativas | Sessões relacionadas | Sessões sem revogação | Sessões válidas ativas | Tokens de reset sem consumo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `seaf_gestao_functional` | 572 | **232** | 189 | 43 | 223 | 0 | 0 | 0 (7 já consumidos) |
| `seaf_gestao_test` | 527 | **376** | 354 | 22 | 465 | **421** | **12** | 0 (22 já consumidos) |

### Plano específico de contenção (não executado nesta etapa — aguarda autorização)

1. **Bloqueio de `git push` mantido** até contenção comprovada em `seaf_gestao_functional`, `seaf_gestao_test` e verificação dos demais schemas legados (`seaf_gestao_recovery`, `seaf_chat_homologation`, `seaf_gestao_dev`).
2. **Em `seaf_gestao_functional` (mediante autorização):** após backup quiescente validado por SHA-256, selecionar em memória apenas as contas confirmadas (232), rotacionar cada `passwordHash` com valor aleatório independente (Argon2id), incrementar `tokenVersion`, preservar exatamente 189 ativas e 43 inativas, registrar 232 eventos em `audit_events` na mesma transação e repetir a sonda comprovando **0 correspondências**.
3. **Em `seaf_gestao_test` (mediante autorização):** mesmo procedimento para as 376 contas confirmadas, **revogando adicionalmente as 421 sessões sem revogação (incluindo as 12 válidas)** e comprovando 0 correspondências e 0 sessões válidas remanescentes.

---

## 4. Commits locais organizados em `C:\Projetos\Fluxo-HML` (`homologacao`)

Auditoria pré-commit confirmou integridade das 14 migrações iniciais + 7 aditivas, ausência de chaves privadas, `.env`, dumps, credenciais históricas ou arquivos de `.artifacts/`. Nenhum `git push` foi realizado.

1. `0e28a1b` — `fix(security): remove credenciais fixas das suites de integracao e reforca guard HML TLS` (10 arquivos)
2. `35aed03` — `fix(bloco02): corrige relogio administrativo, prorrogacoes, escalonamento e cobertura SDD 04-10` (13 arquivos)
3. `5385292` — `feat(hml): adiciona executores S07 de reparo de auditoria e Bloco 02 permanente (B-1.2.1)` (8 arquivos)
4. *(Commit 4 desta rodada)* — `docs(hml): registra aceites S07, homologacao integrada SDD-HML-11, diagnostico 3306 e plano de integracao` (documentação de homologação e `HANDOFF.md`)

---

## 5. Compatibilidade das sete migrações incrementais (`14 → 21`)

- **Repositório (`C:\Projetos\Fluxo\backend\prisma\migrations\`):** atualmente tem apenas 14 pastas. Na integração autorizada, **promover exatamente as 7 migrações aditivas** (`20261203150000_task_links` + 6 do Bloco 02) mantendo intactas as 14 originais e **excluindo** `20261207120000_restore_audit_update_guard`.
- **Banco `seaf_gestao_functional` (`3306`):** **JÁ está em 21 migrações** com os exatos checksums e `structureDigest` `64263e75...` (todas as 15 novas tabelas já existem e têm 0 órfãos). **Não executar as 7 instruções `CREATE TABLE` novamente** sobre `seaf_gestao_functional`. O único DDL necessário em `seaf_gestao_functional` (mediante aceite específico) é a **restauração isolada do trigger ausente `trg_audit_events_append_only_update`** (sem alterar `_prisma_migrations` ou definindo reconciliação explícita aprovada pelo DBA, já que o trigger pertence à migração #2 `20261111171000_add_integrity_constraints` já registrada!).
- **Banco `seaf_gestao_test` (`3306`):** está em estado legado parcial (9 registros, 31 tabelas, 4 entradas `20261111171000`). **Incompatível** com aplicação direta das 7 migrações sem decisão prévia do DBA sobre saneamento/contenção dessa base de testes local.

---

## 6. Estratégia de integração Git (`homologacao` → `feature/kanban-refactor`)

- **Merge-base verificado:** `dfd24ba03e1e6a9106488f1e3e193d33f6027e84` (0 commits divergentes em `feature/kanban-refactor` → **zero conflitos estruturais**).
- **Tag de salvaguarda local proposta em `C:\Projetos\Fluxo`:** `backup/pre-bloco02-20261207` sobre `dfd24ba` antes de qualquer merge.
- **Estratégia:** após autorização, executar merge controlado `--no-ff` de `homologacao` em `feature/kanban-refactor`, promover os 7 arquivos `migration.sql` para `backend/prisma/migrations/` (excluindo `20261207120000_restore_audit_update_guard` e scripts descartáveis exclusivos do clone HML, se desejado) e preservar integralmente `.env`, `.seaf-local.env` e diretórios de mídia/anexos locais.
- **Reversão Git:** retorno imediato à tag `backup/pre-bloco02-20261207` (`dfd24ba`) em caso de regressão crítica.

---

## 7. Procedimento S07 aplicável à porta `3306`

O executor `B-1.2.1` (homologado para `127.0.0.1:3307`, `server_id = 330700`, TLS 1.3) **não se aplica automaticamente à porta `3306`**, pelas seguintes divergências técnicas comprovadas:

1. `have_ssl = DISABLED` na instância `3306` (vs TLS 1.3 obrigatório na `3307`);
2. `server_id = 1` e `datadir = C:\xampp\mysql\data\` (vs `330700` e `.artifacts/hml-mariadb/data`);
3. `bind_address` aberto (`0.0.0.0:3306` / `:::3306`);
4. `sql_mode` não estrito (`IGNORE_SPACE,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION`, sem `STRICT_TRANS_TABLES`);
5. Em `seaf_gestao_functional`, o único DDL necessário é a restauração do trigger `trg_audit_events_append_only_update` (não as 7 tabelas já existentes).

**Caminhos S07 para decisão do DBA antes de qualquer escrita na `3306`:**
- **Opção A (exceção explícita S07 de loopback em desenvolvimento):** autorizar formalmente o reparo do trigger + contenção de credenciais em `127.0.0.1:3306` sob a exceção documentada da S07 (`NODE_ENV=development`, `DB_TRANSPORT=loopback`), definindo `SESSION sql_mode` estrito durante o `CREATE TRIGGER`, usando conta administrativa temporária separada do runtime e comprovando `INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK` com `seaf_functional_run`.
- **Opção B (endurecimento prévio da `3306`):** habilitar TLS + `bind-address=127.0.0.1` + `sql_mode` estrito no MariaDB `3306` antes de executar o reparo e a contenção.

---

## 8. Plano de backup e recuperação da base original (`3306`)

Antes de qualquer escrita (contenção ou reparo de trigger) na `3306`:

1. Confirmar serviços `3010` e `5173` parados e `information_schema.PROCESSLIST` com **0 sessões** no schema alvo.
2. Executar dupla exportação independente via `C:\xampp\mysql\bin\mariadb-dump.exe` (`--no-defaults --protocol=TCP --host=127.0.0.1 --port=3306 --single-transaction --quick --skip-lock-tables --skip-add-locks --hex-blob --triggers --routines --events --skip-dump-date`, credencial exclusivamente em `MYSQL_PWD`).
3. Confirmar SHA-256 idêntico entre as duas exportações, salvar fora do Git (com ACL restrita a `SYSTEM`, `Administradores` e `AGRICULTURA\nathansilva`) e gravar `.sql.sha256`.
4. Conferir inventário no SQL (60 tabelas, 37 triggers, 21 migrações, 18.338 linhas, `-- Dump completed` em `seaf_gestao_functional`).
5. Preservar integralmente `.env`, `.seaf-local.env` e todos os diretórios de anexos/imagens locais existentes.
6. Em caso de falha parcial, interromper imediatamente, preservar logs e estado observado, e **não** executar restauração ou reaplicação automática sem autorização expressa do DBA.

---

## 9. Plano de testes pós-integração em `C:\Projetos\Fluxo`

1. `npm.cmd run prisma:validate` e `npm.cmd run prisma:generate` (Prisma Client alinhado às 21 migrações).
2. Suíte offline backend (`npm.cmd run test:safe --workspace backend` — 700+ testes), suíte completa frontend (`npm.cmd run test --workspace frontend` — 263 testes), `npm.cmd run lint` (0 erros) e `npm.cmd run build`.
3. Prova funcional de auditoria append-only em `seaf_gestao_functional` (`INSERT`, bloqueio `45000` em `UPDATE` e `DELETE`, `ROLLBACK` limpo) e confirmação de **38 triggers** e **0 órfãos**.
4. Nova sonda de credenciais comprovando **0 correspondências** nas bases afetadas da `3306`.
5. Smoke test conectado na API `:3010` e frontend `:5173` (`/health`, `/health/ready`, login, Kanban, catálogo, deliberações, diligências, dashboard, links, anexos/ClamAV, `MAIL_ENABLED=0`).

---

## 10. Riscos e bloqueadores identificados

1. **Bloqueador de segurança (`git push`):** 232 contas em `seaf_gestao_functional` e 376 contas (com 421 sessões sem revogação e 12 válidas) em `seaf_gestao_test` correspondem às senhas históricas de fixture; demais schemas legados na `3306` (`seaf_gestao_recovery`, `seaf_chat_homologation`, `seaf_gestao_dev`) ainda não sondados.
2. **Bloqueador de auditoria em `seaf_gestao_functional`:** `trg_audit_events_append_only_update` está ausente (37 triggers), permitindo `UPDATE` em `audit_events`.
3. **Divergência de baseline em `seaf_gestao_functional` e `seaf_gestao_test`:** `seaf_gestao_functional` já está em 21 migrações (não 14), enquanto `seaf_gestao_test` está em estado legado parcial (9 registros / 31 tabelas).
4. **Divergência S07 na `3306`:** `have_ssl = DISABLED`, `bind_address` amplo (`0.0.0.0`/`::`) e `sql_mode` não estrito.
5. **Pendências institucionais preservadas:** as 5 divergências normativas e o procedimento excepcional de atualização retroativa permanecem pendentes de decisão institucional.

---

## 11. Próxima autorização necessária

Para prosseguir com segurança rumo à entrega final em **08/12/2026**, solicito sua autorização específica definindo:

1. **Backup e contenção na `3306`:** autoriza gerar os backups quiescentes duplos verificados por SHA-256 de `seaf_gestao_functional` e `seaf_gestao_test` (e sondar os schemas legados `seaf_gestao_recovery`/`seaf_chat_homologation`/`seaf_gestao_dev`), e executar a contenção das credenciais de fixture (232 em `seaf_gestao_functional` e 376 + revogação de 421 sessões em `seaf_gestao_test`)?
2. **Reparo de auditoria em `seaf_gestao_functional` (S07 na `3306`):** autoriza a restauração do trigger ausente `trg_audit_events_append_only_update` (37 → 38 triggers + prova funcional append-only) sob **Opção A** (exceção S07 de loopback local com `SESSION sql_mode` estrito) ou prefere **Opção B** (habilitar TLS na `3306` primeiro)?
3. **Integração Git em `C:\Projetos\Fluxo`:** autoriza criar a tag de salvaguarda `backup/pre-bloco02-20261207`, integrar `homologacao` em `feature/kanban-refactor` (`--no-ff`), promover os 7 arquivos `migration.sql` para `backend/prisma/migrations/` (excluindo `20261207120000_restore_audit_update_guard`) e executar a bateria completa de validação pós-integração (mantendo `git push` bloqueado até nova confirmação após contenção zerada)?
