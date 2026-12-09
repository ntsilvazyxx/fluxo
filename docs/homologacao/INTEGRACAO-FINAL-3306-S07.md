# FLUXO — Consolidação da Integração Final e Aceites S07 (Porta 3306)

Data: 07/12/2026\
Ambiente-alvo: `C:\Projetos\Fluxo` (branch `feature/kanban-refactor`) e MariaDB `127.0.0.1:3306` (`10.11.16-MariaDB`, `server_id = 1`)\
Prazo-alvo de entrega completa: 08/12/2026

---

## 1. FASE 1 — Backups Quiescentes e Preservação (CONCLUÍDA)

Diretório externo ao Git com ACL restrita exclusivamente a `AGRICULTURA\nathansilva`, `BUILTIN\Administradores` e `AUTORIDADE NT\SISTEMA` (herança desabilitada, `BUILTIN\Usuários` e `Usuários autenticados` removidos):

- `C:\Projetos\Fluxo-Backups-3306`

| Schema | Arquivo | Tamanho (bytes) | Dupla Exportação | SHA-256 | Tabelas | Triggers | `-- Dump completed` |
| --- | --- | ---: | --- | --- | ---: | ---: | --- |
| `seaf_gestao_functional` | `seaf_gestao_functional-pre-integracao-20261207.sql` | 7.831.936 | Idêntica (2/2) | `fca15812001dd69494a663bb53dcf5397d3bc0ee545fab4be702446f26361710` | 60 | 37 | Sim |
| `seaf_gestao_test` | `seaf_gestao_test-pre-integracao-20261207.sql` | 6.628.540 | Idêntica (2/2) | `199369ee7b2c7fdf693a323ffdd3996ffb81840a26e3a508e77ce5924c50713c` | 31 | 20 | Sim |

Evidências adicionais da FASE 1:
- Sidecars `.sql.sha256` gerados com ACL restrita (`Administradores`, `SISTEMA`, `AGRICULTURA\nathansilva`).
- Estado transacional: `INNODB_TRX_BEFORE=0`, `ACTIVE_NON_SLEEP_BEFORE=0`, `INNODB_TRX_AFTER=0`.
- Observação operacional: durante a exportação havia 1 conexão ociosa (`id=3`, `root@localhost:51569`, `COMMAND=Sleep`, `INFO=NULL`, 0 transações abertas) originada do cliente GUI `HeidiSQL` (`PID 27308`). A dupla exportação independente (`--single-transaction`) gerou SHA-256 idêntico em ambos os bancos, comprovando zero mutação de dados durante a captura. **Antes de qualquer escrita/DDL na porta `3306`, será exigido fechar o HeidiSQL para confirmar `0` conexões em `PROCESSLIST`.**
- Preservação comprovada dos artefatos locais em `C:\Projetos\Fluxo`:
  - `.env`: 1.156 bytes, SHA-256 `745f9bad90162c336a7063958103c76cbf2b342a2af20b36cb9c9093b6f918d3` (inalterado).
  - `.seaf-local.env`: 801 bytes, SHA-256 `500557010304e1a4f8bd79ab603138b01c282de8296bc70bc40e5789812ba0d3` (inalterado).
  - `backend\storage`: 4 arquivos preservados intactos.

### Procedimento de recuperação validado (antes de qualquer escrita na `3306`)
1. Confirmar aplicação parada (`3010`/`5173`) e `0` conexões em `PROCESSLIST` no schema alvo.
2. Conferir o SHA-256 do `.sql` contra o `.sql.sha256` correspondente em `C:\Projetos\Fluxo-Backups-3306`.
3. Restaurar com `C:\xampp\mysql\bin\mariadb.exe --no-defaults --protocol=TCP --host=127.0.0.1 --port=3306 --user=root < arquivo.sql` (com `MYSQL_PWD` exclusivamente em memória).
4. Revalidar contagens de tabelas (60 / 31), triggers (37 / 20), `_prisma_migrations` (21 / 9), `audit_events` e integridade referencial (`0` órfãos).

---

## 2. FASE 2 — Diagnóstico Completo e Classificação Sanitizada das Credenciais na `3306` (LEITURA CONCLUÍDA; ESCRITA PENDENTE DE ACEITE)

Varredura exclusivamente de leitura em **todos os 11 schemas `seaf_*`** da instância `127.0.0.1:3306`, sem exposição de senhas, hashes, tokens ou e-mails individuais:

| Schema | Usuários varridos | Correspondências | Ativas | Inativas | Comprovadamente fictícias | Reais | Incertas | Sessões não revogadas (válidas) | Tokens reset não consumidos |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| `seaf_gestao_functional` | 572 | **232** | 189 | 43 | **232** (100%) | 0 | 0 | 0 (0) | 0 |
| `seaf_gestao_test` | 527 | **376** | 354 | 22 | **376** (100%) | 0 | 0 | **421 (12)** | 0 |
| `seaf_gestao_recovery` | 817 | **422** | 361 | 61 | **422** (100%) | 0 | 0 | **385 (0)** | 0 |
| `seaf_chat_homologation` | 429 | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 |
| `seaf_gestao_dev` | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 |
| `seaf_qa_workflow_*` (4 schemas) | 0–2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 |
| `seaf_gestao_hml` / `seaf_gestao_hml_test` | 0 tabelas | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 |
| **TOTAL (`3306`)** | — | **1.030** | **904** | **126** | **1.030 (100%)** | **0** | **0** | **806 (12)** | **0** |

Distribuição exclusiva por domínios sintéticos de teste (nenhum domínio institucional real):
- `seaf_gestao_functional` (232): `fase3.test` (66), `fase8.test` (36), `fase6.test` (33), `teste.seaf.local` (28), `fase5.test` (27), `fase4.test` (21), `fase7.test` (21).
- `seaf_gestao_test` (376): `fase3.test` (93), `teste.seaf.local` (88), `fase5.test` (51), `fase7.test` (51), `fase4.test` (48), `fase6.test` (33), `fase8.test` (12).
- `seaf_gestao_recovery` (422): `fase3.test` (90), `teste.seaf.local` (72), `fase4.test` (54), `fase5.test` (54), `fase6.test` (54), `fase7.test` (54), `fase8.test` (44).

**Conclusão FASE 2:** 100% das 1.030 correspondências em `3306` são contas comprovadamente fictícias de suítes de integração, com **0 contas reais** e **0 contas incertas**.

**Requisito prévio para `seaf_gestao_recovery`:** antes de executar a contenção em `seaf_gestao_recovery`, gerar primeiro seu backup quiescente (dupla exportação + SHA-256 + ACL) em `C:\Projetos\Fluxo-Backups-3306`, seguindo o mesmo padrão da FASE 1.

**Bloqueio mantido:** `git push` permanece estritamente bloqueado até comprovação de `0` correspondências de credenciais expostas e `0` sessões pendentes após contenção.

---

## 3. FASE 3 — Diagnóstico de Impacto para Endurecimento TLS da Porta `3306` (Opção B) — NENHUMA ALTERAÇÃO APLICADA EM `my.ini`

Inspeção somente leitura de `C:\xampp\mysql\bin\my.ini` e da instância `127.0.0.1:3306`:

- **Arquivo atual:** `C:\xampp\mysql\bin\my.ini` (5.776 bytes, SHA-256 `e83d7ba587d35e5e2d1ca2342d7b625c2b7cbab09649244b7246befae0c9602e`).
- **Versão e capacidade TLS:** `10.11.16-MariaDB`; binário suporta nativamente `TLSv1.2,TLSv1.3` (`tls-version=TLSv1.2,TLSv1.3`); atualmente `have_ssl=DISABLED`, `require_secure_transport=OFF`.
- **OpenSSL disponível na máquina:** `C:\Program Files\Git\usr\bin\openssl.exe` e `C:\xampp\apache\bin\openssl.exe`.
- **Sistemas não-SEAF dependentes na instância `3306` (CRÍTICO):**
  - Banco **`proleite`** com **83 tabelas** e conta dedicada `proleite_consulta@127.0.0.1`.
  - **phpMyAdmin** (`pma@localhost`) e cliente local **HeidiSQL** (`root@localhost` / `root@::1` — observado conectado via IPv6 `::1:51569`).
- **Usuários remotos:** **0** (todas as 17 contas em `mysql.user` restringem-se a `127.0.0.1`, `localhost` ou `::1`).
- **`bind_address` atual:** vazio (escuta em todas as interfaces).
- **`sql_mode` global atual:** `NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION` (diferente do modo estrito da HML).
- **Grants atuais de `seaf_functional_run@127.0.0.1`:** possui `SELECT, INSERT, UPDATE, DELETE` em `` `seaf\_gestao\_functional`.* `` e um grant redundante com wildcard não escapado `` `seaf_gestao_functional`.* ``, sem `REQUIRE SSL`.

### Riscos identificados se a Opção B for aplicada globalmente em `my.ini`
1. Ativar `require_secure_transport=ON` globalmente quebraria imediatamente `proleite_consulta@127.0.0.1`, `pma@localhost` e qualquer cliente local sem TLS.
2. Alterar `sql_mode` globalmente para incluir `STRICT_TRANS_TABLES` pode quebrar inserções/updates legados do sistema `proleite` (83 tabelas).
3. Definir `bind-address=127.0.0.1` fecha a exposição de rede LAN com segurança (0 usuários remotos), mas exige que o HeidiSQL e ferramentas locais conectem-se por IPv4 `127.0.0.1` (e não `::1`).

### Estratégias seguras para decisão de Nathan

#### Estratégia Recomendada — **Opção B-Isolado (TLS opcional em `3306` + `REQUIRE SSL` por conta SEAF)**
1. Backup prévio de `C:\xampp\mysql\bin\my.ini` (`e83d7ba5...`) em `C:\Projetos\Fluxo-Backups-3306\my.ini.pre-tls.bak` (+ `.sha256`, ACL restrita).
2. Gerar CA dedicada local e certificado/chave do servidor (`127.0.0.1`, `localhost`) em diretório protegido fora do Git (ACL restrita), configurando no `[mysqld]` de `my.ini`:
   - `ssl-ca=...`, `ssl-cert=...`, `ssl-key=...`, `tls-version=TLSv1.2,TLSv1.3`
   - `bind-address=127.0.0.1` (confirmando uso de `127.0.0.1` no HeidiSQL/phpMyAdmin)
   - **SEM** `require_secure_transport=ON` global e **SEM** alterar `sql_mode` global (preservando 100% de compatibilidade com `proleite` e `pma`).
3. Reinício controlado do MariaDB `3306` e validação imediata de `have_ssl=YES`, handshake TLS 1.3 e funcionamento intacto de `proleite_consulta@127.0.0.1` e `pma@localhost`.
4. Aplicar `REQUIRE SSL` **exclusivamente nas contas SEAF** (`seaf_functional_run@127.0.0.1`, conta definidora de auditoria da FASE 4 e conta do novo banco de testes isolado `seaf_gestao_test_v21`), remover o grant redundante não escapado `` `seaf_gestao_functional`.* `` de `seaf_functional_run@127.0.0.1`, e comprovar recusa de conexão sem TLS nessas contas SEAF.
5. Manter `sql_mode` estrito por sessão (`SET SESSION sql_mode = ...`) nos executores S07 e migrações.
6. Atualizar `C:\Projetos\Fluxo\.env` para `DB_TRANSPORT=tls` e `DB_TLS_CA=<caminho da CA>` mantendo backup prévio do `.env`.
7. **Rollback garantido:** restaurar `my.ini.pre-tls.bak`, remover `REQUIRE SSL` das contas SEAF se necessário, reiniciar MariaDB `3306` e restaurar `.env`.

#### Alternativa Totalmente Isolada — **Opção B-Instância Dedicada (nova porta loopback, ex.: `3308`)**
- Provisionar instância MariaDB `10.11.16` dedicada exclusivamente ao Fluxo em `127.0.0.1:3308` (idêntica à HML `3307`), com `require_secure_transport=ON`, `bind-address=127.0.0.1` e `sql_mode` estrito globais, deixando o XAMPP `3306` 100% intocado para `proleite` e phpMyAdmin (requer restauração controlada do dump verificado de `seaf_gestao_functional` na nova porta).

---

## 4. FASE 4 — Minuta de Aceite S07 para Restauração de `trg_audit_events_append_only_update` em `seaf_gestao_functional` (`3306`) — ZERO DDL EXECUTADO

- **Ticket sugerido:** `ORIGINAL-AUDITORIA-3306-20261207`
- **Destino exclusivo:** `seaf_gestao_functional` em `127.0.0.1:3306` (`server_id = 1`, `10.11.16-MariaDB`, `datadir = C:\xampp\mysql\data\`)
- **Pré-requisitos obrigatórios:**
  1. Opção B (TLS em `3306`) aplicada e comprovada com handshake TLS 1.2/1.3 e recusa sem TLS na conta definidora.
  2. Quiescência total (`0` sessões em `PROCESSLIST`, incluindo HeidiSQL fechado; serviços `3010`/`5173` parados).
  3. Reconferência do backup pré-reparo (`fca15812001dd69494a663bb53dcf5397d3bc0ee545fab4be702446f26361710` — ou backup pós-contenção da FASE 2, se a FASE 2 rodar antes).
- **Operação autorizada (estritamente cirúrgica):**
  - Provisionar conta dedicada temporária `seaf_dev3306_audit_definer@127.0.0.1` com `REQUIRE SSL` e apenas `SELECT, TRIGGER ON seaf\_gestao\_functional.*` (sem privilégios globais, sem `CREATE`/`ALTER`/`DROP`, sem tocar em `_prisma_migrations`).
  - Executar com `SET SESSION sql_mode = 'IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION'` a instrução exata da baseline #2 (`20261111171000_add_integrity_constraints`, SHA-256 `0d8524e6a9a5043d5d535f88f63fdb8dec6a5bb4ce6cbbd594cd86ebc394da2c`):
    `CREATE TRIGGER trg_audit_events_append_only_update BEFORE UPDATE ON audit_events FOR EACH ROW BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit events are append-only'; END;`
  - **NÃO** adicionar 22ª migração em `_prisma_migrations` (permanece com as **21 migrações** originais).
  - Revogar `SELECT` e demais grants temporários da conta definidora, restringindo-a exclusivamente a `GRANT TRIGGER ON seaf_gestao_functional.audit_events` + `ALTER USER ... ACCOUNT LOCK` (comprovando rejeição `ER_ACCOUNT_HAS_BEEN_LOCKED`).
- **Critérios objetivos de validação pós-aplicação:**
  - `migrationsApplied = 21` (checksums inalterados).
  - `structureDigest = 64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` (inalterado).
  - Triggers: `37 → 38` (digest antes: `4da21645475f9f997f6382d3ca3541a30b87fb86d51d037f85b661d7b50bf111`; 37 triggers existentes preservados integralmente; novo trigger com `DEFINER = seaf_dev3306_audit_definer@127.0.0.1`).
  - `audit_events`: todos os 2.231 registros preexistentes preservados (contagem e hash intactos) e `0` órfãos em todas as 119 FKs.
  - Prova funcional em transação com `ROLLBACK` usando conta de runtime (`seaf_functional_run@127.0.0.1` via TLS): `INSERT` aceito, `UPDATE` bloqueado com `SQLSTATE 45000` (`Audit events are append-only`), `DELETE` bloqueado com `SQLSTATE 45000` (`Audit events are append-only`) e `ROLLBACK` sem resíduos.

---

## 5. FASE 5 — Integração Git Local em `C:\Projetos\Fluxo` e Validações Offline (CONCLUÍDA)

- **Tag de salvaguarda criada:** `backup/pre-bloco02-20261207` apontando para `dfd24ba03e1e6a9106488f1e3e193d33f6027e84`.
- **Merge controlado (`--no-ff`, zero conflitos):** `f338650` — `merge(bloco02): integra homologacao (SDD-HML-00 a 11) em feature/kanban-refactor`.
- **Promoção exclusiva das 7 migrações incrementais (14 → 21):** `90e6ac0` — `chore(prisma): promove as 7 migracoes incrementais (14->21) do Bloco 01 e Bloco 02`:
  1. `20261203150000_task_links`
  2. `20261204130000_task_deliberations`
  3. `20261204131000_administrative_catalog`
  4. `20261204132000_task_process_binding`
  5. `20261204133000_task_diligences`
  6. `20261204134000_administrative_leaves`
  7. `20261204135000_task_administrative_manifestations`
  - **Excluída conforme diretriz:** `20261207120000_restore_audit_update_guard` (restrita ao clone HML; ausente de `backend/prisma/migrations/`).
  - **Preservação de checksums/EOL:** `.gitattributes` atualizado para fixar `eol=lf` nas 6 migrações `15..20` e `eol=crlf` nas migrações `1..14` e `21`, restaurando na cópia de trabalho os fins de linha das 3 primeiras migrações da baseline sem alterar 1 único caractere do histórico Git. Verificação ao vivo contra `seaf_gestao_functional._prisma_migrations`: **`CHECKSUMS_EXACT=21/21`**.
- **Validações offline em `C:\Projetos\Fluxo` (100% APROVADAS):**
  - `npm run prisma:validate`: EXIT 0
  - `npm run prisma:generate`: EXIT 0
  - `npm run test:safe --workspace backend`: **700/700 aprovados, 0 falhas** (134 suítes)
  - `npm run test --workspace frontend`: **263/263 aprovados, 0 falhas** (29 arquivos)
  - `npm run lint`: EXIT 0 (0 erros, 7 avisos preexistentes no frontend)
  - `npm run build`: EXIT 0 (`tsc --noEmit && vite build`)
  - `git diff --check`: EXIT 0
- **Restrições preservadas:** serviços originais (`3010`/`5173`) parados, zero DDL na `3306`, zero `git push`.

---

## 6. FASE 6 — Diagnóstico do Banco Legado `seaf_gestao_test` e Alternativas (SOMENTE LEITURA CONCLUÍDA)

Inventário exato de `seaf_gestao_test._prisma_migrations` (9 linhas, Nov 11–13):
- Apenas **6 migrações únicas** (`init_persistence`, `add_integrity_constraints` ×4 — sendo 3 tentativas com `rolled_back_at` preenchido e 1 com `applied_steps_count = 0`, `calendar_history_guards`, `auth_mfa_sessions`, `retire_mfa_preserve_history`, `running_clock_attachments`), com checksums LF pré-finalização nas 3 primeiras (`e18d07a91d5f`, `1c1615c9d3b2`, `3a0f9dc20e03`) e **ausência das migrações 7 a 21** (apenas 31 tabelas, 20 triggers).

### Alternativa Recomendada (preserva integralmente a base legada)
1. **Preservar `seaf_gestao_test` sem `DROP`/sobrescrita/reconstrução** (aplicando apenas a contenção de credenciais/421 sessões da FASE 2).
2. **Criar novo schema isolado `seaf_gestao_test_v21`** (`utf8mb4_unicode_ci`) com conta dedicada de runtime TLS (`seaf_test_v21_run@127.0.0.1`, privilégios apenas DML no schema isolado) e aplicação limpa das 21 migrações via conta DDL temporária (posteriormente revogada/bloqueada com `ACCOUNT LOCK`).
3. Direcionar `TEST_DATABASE_URL` para `seaf_gestao_test_v21` para executar a campanha conectada completa da FASE 7 com zero risco ao legado `seaf_gestao_test` e ao banco principal `seaf_gestao_functional`.

---

## 7. Resumo dos Aceites Específicos Pendentes para Prosseguimento (FASE 2, 3, 4, 6 e 7)

1. **Aceite FASE 3 (Opção B-Isolado na `3306` — ou alternativa de instância dedicada `3308`):** autorizar backup de `my.ini`, geração de CA/certificados locais fora do Git, habilitação de TLS 1.2/1.3 opcional em `3306` (`bind-address=127.0.0.1`, sem `require_secure_transport=ON` global e sem alterar `sql_mode` global para preservar `proleite`/`pma`), aplicação de `REQUIRE SSL` nas contas SEAF, limpeza do grant wildcard redundante de `seaf_functional_run@127.0.0.1` e atualização de `.env` para `DB_TRANSPORT=tls`.
2. **Aceite FASE 2 (Contenção das 1.030 contas comprovadamente fictícias na `3306`):** autorizar backup prévio de `seaf_gestao_recovery` + rotação de senhas e revogação de sessões exclusivamente nas contas comprovadamente fictícias em `seaf_gestao_functional` (232 contas), `seaf_gestao_test` (376 contas, 421 sessões) e `seaf_gestao_recovery` (422 contas, 385 sessões), com prova final de `0` correspondências e `0` sessões válidas.
3. **Aceite FASE 4 (`ORIGINAL-AUDITORIA-3306-20261207`):** autorizar abertura da janela UTC de 8h e restauração S07 de `trg_audit_events_append_only_update` em `seaf_gestao_functional` (`127.0.0.1:3306`, `server_id = 1`, via TLS, com HeidiSQL fechado e 0 sessões), preservando 21 migrações e 2.231 `audit_events`, com definidor bloqueado (`ACCOUNT LOCK`) e prova funcional completa (`INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK`).
4. **Aceite FASE 6 + FASE 7:** autorizar criação do schema isolado `seaf_gestao_test_v21` (21 migrações, preservando o legado `seaf_gestao_test`), execução da campanha conectada completa e, somente após 0 bloqueadores, subida controlada de `C:\Projetos\Fluxo` (`3010`/`5173`) para smoke test funcional e conferência visual final.
