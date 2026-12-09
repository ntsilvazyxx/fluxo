# FLUXO — Aceites S07 Definitivos (FASES 3 e 4 — Porta 3306)

Data: 07/12/2026\
Ambiente: `C:\Projetos\Fluxo` (`feature/kanban-refactor`) e MariaDB `127.0.0.1:3306` (`10.11.16-MariaDB`, `server_id = 1`, TLS 1.3 ativo)\
Autoridade técnica e operacional: Nathan (DBA e Desenvolvedor)\
Status: **AGUARDANDO CONFIRMAÇÃO FORMAL S07 ANTES DE QUALQUER DDL**

---

## 1. Pré-requisitos Concluídos e Comprovados (FASES 1 e 2)

### FASE 1 — Adequação TLS Opção B-Isolado na `3306` (CONCLUÍDA)
- **Backups preservados fora do Git** (`C:\Projetos\Fluxo-Backups-3306`, ACL restrita exclusivamente a `AGRICULTURA\nathansilva`, `BUILTIN\Administradores` e `AUTORIDADE NT\SISTEMA`):
  - `my.ini.pre-tls.bak`: 5.776 bytes, SHA-256 `e83d7ba587d35e5e2d1ca2342d7b625c2b7cbab09649244b7246befae0c9602e`.
  - `fluxo-env.pre-tls.bak`: 1.156 bytes, SHA-256 `745f9bad90162c336a7063958103c76cbf2b342a2af20b36cb9c9093b6f918d3`.
  - `fluxo-seaf-local-env.pre-tls.bak`: 801 bytes, SHA-256 `500557010304e1a4f8bd79ab603138b01c282de8296bc70bc40e5789812ba0d3`.
- **PKI local protegida** (`C:\Projetos\Fluxo-TLS-3306`, fora do Git, ACL restrita):
  - `ca.pem`: SHA-256 `1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44` (`CA:TRUE`, validade 1095d).
  - `server.pem`: SHA-256 `ca0d5faf05cd3811d6c72b3a6403e4a2980e784e9a25f646b2b32d7d66b6b751` (`SAN=IP:127.0.0.1, DNS:localhost`, validade 825d).
- **Configuração efetiva do MariaDB `3306`** (`my.ini` SHA-256 `f03f239e1525c70efd9e0222e0000e98b71ee800225aa086711c636fd00a2692`):
  - `bind_address = 127.0.0.1`, `have_ssl = YES`, `tls_version = TLSv1.2,TLSv1.3`, `require_secure_transport = OFF`, `sql_mode` global inalterado (`NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION`).
- **Preservação dos demais sistemas validada pós-reinício:**
  - `proleite`: 83 tabelas intactas, `proleite_consulta@127.0.0.1` inalterada (`ssl_type` vazio).
  - `phpmyadmin`: 19 tabelas intactas, `pma@localhost` inalterada, `config.inc.php` apontando para `127.0.0.1`.
  - `HeidiSQL` / `--host=localhost`: fallback TCP para `127.0.0.1:3306` validado (`localhost_ok=1`).
  - Todos os 18 bancos preservados.
- **Segurança TLS do FLUXO validada:**
  - `seaf_functional_run@127.0.0.1`: grant wildcard não escapado removido; mantido apenas `` SELECT, INSERT, UPDATE, DELETE ON `seaf\_gestao\_functional`.* `` + `REQUIRE SSL`.
  - Conexão sem TLS rejeitada (`ER_ACCESS_DENIED_ERROR`); CA não confiável rejeitada (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`); identidade divergente rejeitada (`ERR_TLS_CERT_ALTNAME_INVALID`).
  - `PrismaClient` (`backend/src/infrastructure/database/prisma.js`) conectado em `TLSv1.3` / `TLS_AES_256_GCM_SHA384` com `initSql` aplicando `STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION` por sessão.
  - `.env` e `.seaf-local.env` atualizados para `DB_TRANSPORT=tls` e `DB_TLS_CA_FILE=C:/Projetos/Fluxo-TLS-3306/ca.pem`.

### FASE 2 — Contenção das 1.030 Credenciais Históricas Fictícias (CONCLUÍDA)
- **Backups quiescentes verificados antes da contenção** (`C:\Projetos\Fluxo-Backups-3306`):
  - `seaf_gestao_functional-pre-integracao-20261207.sql`: SHA-256 `fca15812001dd69494a663bb53dcf5397d3bc0ee545fab4be702446f26361710`.
  - `seaf_gestao_test-pre-integracao-20261207.sql`: SHA-256 `199369ee7b2c7fdf693a323ffdd3996ffb81840a26e3a508e77ce5924c50713c`.
  - `seaf_gestao_recovery-pre-contencao-20261207.sql`: 9.894.943 bytes, dupla exportação TLS 1.3 idêntica, 31 tabelas, 19 triggers, SHA-256 `4610a5b06637418998d64f7771b274c7dbcba6edfb032efb81b4c7acf8386392`.
- **Execução transacional em TLS 1.3** (`correlationId = 820010b8-e9b1-4df5-bf71-d00c0d57f8e2`, 0 sessões concorrentes, senhas individuais aleatórias de 32 bytes em Argon2id sem reutilização e sem exposição):
  - `seaf_gestao_functional`: **232** contas rotacionadas (189 ativas / 43 inativas preservadas), `0` sessões pendentes, `0` tokens, `+232` registros em `audit_events` (`2.231 → 2.463`).
  - `seaf_gestao_test`: **376** contas rotacionadas (354 ativas / 22 inativas preservadas), **421 sessões revogadas**, `0` tokens, `+376` registros em `audit_events` (`2.335 → 2.711`).
  - `seaf_gestao_recovery`: **422** contas rotacionadas (361 ativas / 61 inativas preservadas), **385 sessões revogadas**, `0` tokens, `+422` registros em `audit_events` (`4.761 → 5.183`).
- **Nova varredura integral dos 11 schemas `seaf_*`** (2.353 contas varridas): **`0` correspondências remanescentes**; `0` sessões relacionadas não revogadas; `0` tokens pendentes.
- **`git push` mantido bloqueado** até revisão final de segurança (incluindo histórico Git) e autorização explícita.

---

## 2. ACEITE S07 DEFINITIVO — FASE 3 (`ORIGINAL-AUDITORIA-3306-20261207`)

### Identificação e Escopo Exclusivo
- **Ticket:** `ORIGINAL-AUDITORIA-3306-20261207-R1`
- **Destino exclusivo:** `seaf_gestao_functional` em `127.0.0.1:3306`, `server_id = 1`, `10.11.16-MariaDB`, `datadir = C:\xampp\mysql\data\`
- **Objeto único autorizado:** restauração do trigger `trg_audit_events_append_only_update` (pertencente à migração #2 `20261111171000_add_integrity_constraints`, **sem criar 22ª migração** e **sem reaplicar migrações existentes**)
- **Janela UTC:** 8 horas a contar da confirmação formal

### Hashes Definitivos (Pós-FASE 1 e Pós-FASE 2)
| Artefato | Caminho / Referência | SHA-256 Definitivo |
| --- | --- | --- |
| Executor S07 (`A-3306-1.0.1`) | `scripts/original-audit-repair-3306.mjs` | `08521a331d5f68994bdbaa63ab59294bcb58fc39cd1fc04a61d0f9abe7c203cb` |
| Manifesto das 21 migrações | `backend/prisma/migrations/` (1..21) | `645d7bfc8d6c652b700c903bd2a119d6fd9724892dbbc070398d65ec017feedd` |
| SQL exato do trigger (baseline #2) | `CREATE TRIGGER trg_audit_events_append_only_update ...` | `a3bc4e487d2be826ae9dbdee62b0b6880ee7a1f000af7cc7bec23b51e3cdcd4f` |
| CA TLS 3306 | `C:\Projetos\Fluxo-TLS-3306\ca.pem` | `1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44` |
| Backup quiescente pós-contenção | `C:\Projetos\Fluxo-Backups-3306\seaf_gestao_functional-pos-contencao-pre-auditoria-20261207.sql` (7.947.326 bytes, dupla exportação TLS 1.3 idêntica, 60 tabelas, 37 triggers, `-- Dump completed`) | `fcdb7e9a122fe033415d3503414f220912abfdfc1df0accbb650c2550ca214b7` |
| Estrutura esperada (antes e depois) | 60 tabelas, 119 FKs, 279 constraints, 236 índices | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` |
| Digest de triggers (antes: 37, corpo SQL real) | `seaf_gestao_functional` | `5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f` |
| Digest de triggers (depois: 38, corpo SQL real) | `seaf_gestao_functional` (idêntico à HML) | `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` |
| Digest de `audit_events` pré-reparo | 2.463 registros históricos preservados | `4f947a0f38bd61e4dd3d323bd70751734e8f6495328c50439175f2cc5d89eec2` |

### Contas, Privilégios e Critérios de Validação
- **Conta definidora temporária:** `seaf_dev3306_audit_definer@127.0.0.1` (`REQUIRE SSL`, grant temporário único: `SELECT,TRIGGER ON seaf\_gestao\_functional.*`; recusa sem TLS comprovada antes do DDL).
- **Restrição pós-reparo obrigatória:** revogação de `SELECT,TRIGGER ON seaf\_gestao\_functional.*`, manutenção exclusiva do grant residual `TRIGGER ON seaf_gestao_functional.audit_events` + `ACCOUNT LOCK` (comprovando `ER_ACCOUNT_HAS_BEEN_LOCKED`).
- **Prova funcional (`Verificar`):** executada com a conta de runtime `seaf_functional_run@127.0.0.1` via TLS 1.3 comprovando `INSERT` aceito, `UPDATE` bloqueado (`SQLSTATE 45000`), `DELETE` bloqueado (`SQLSTATE 45000`), `ROLLBACK` sem resíduos, `2.463` registros de `audit_events` com digest idêntico (`4f947a0f...`), `21` migrações intactas, `38` triggers (`fa5c7c3e...`) e `0` órfãos nas `119` FKs.
- **Recuperação:** restauração validada do dump pós-contenção `fcdb7e9a...` em `C:\Projetos\Fluxo-Backups-3306`.

---

## 3. ACEITE S07 DEFINITIVO — FASE 4 (`ORIGINAL-TEST-V21-3306-20261207`)

### Identificação e Escopo Exclusivo
- **Ticket:** `ORIGINAL-TEST-V21-3306-20261207-R1`
- **Destino exclusivo:** criação do novo schema isolado **`seaf_gestao_test_v21`** (`utf8mb4_unicode_ci`) em `127.0.0.1:3306`, `server_id = 1`, `datadir = C:\xampp\mysql\data\`
- **Preservação absoluta:** `seaf_gestao_test` legado, `seaf_gestao_functional`, `seaf_gestao_recovery`, `proleite` e `phpmyadmin` permanecem 100% intocados
- **Janela UTC:** 8 horas a contar da confirmação formal

### Hashes Definitivos
| Artefato | Caminho / Referência | SHA-256 Definitivo |
| --- | --- | --- |
| Executor S07 (`T-3306-1.0.1`) | `scripts/original-test-v21-provision-3306.mjs` | `c8316ede8b11ad0bb90d0ae51571c810fa81f8deb970a64d15ef046f700ab35f` |
| Manifesto das 21 migrações | `backend/prisma/migrations/` (1..21) | `645d7bfc8d6c652b700c903bd2a119d6fd9724892dbbc070398d65ec017feedd` |
| CA TLS 3306 | `C:\Projetos\Fluxo-TLS-3306\ca.pem` | `1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44` |
| Estrutura esperada pós-21 migrações | 60 tabelas, 119 FKs, 279 constraints, 236 índices | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` |
| Digest esperado de 38 triggers (corpo SQL real) | `seaf_gestao_test_v21` (`DEFINER=seaf_test_v21_ddl@127.0.0.1`) | `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` |

### Contas Exclusivas (Proibição de `root`), Isolamento e Atualização de `.env`
- **Conta DDL temporária:** `seaf_test_v21_ddl@127.0.0.1` (`REQUIRE SSL`, credencial aleatória gerada em memória, grant restrito a `ALTER,CREATE,DROP,INDEX,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE ON seaf\_gestao\_test\_v21.*`). Após aplicar as 21 migrações e validar estrutura/triggers, revogar privilégios temporários mantendo apenas grants residuais `TRIGGER` nas tabelas com triggers + `ACCOUNT LOCK`.
- **Conta exclusiva de execução de testes (NÃO `root`):** `seaf_test_v21_run@127.0.0.1` (`REQUIRE SSL`, credencial aleatória segura de 32 bytes gravada apenas no `.env` local fora do Git, grant estritamente DML `DELETE,INSERT,SELECT,UPDATE ON seaf\_gestao\_test\_v21.*`).
- **Validações obrigatórias (`Verificar`):** recusa sem TLS nas duas contas; isolamento comprovado (`SHOW DATABASES` enxerga apenas `information_schema` e `seaf_gestao_test_v21`); 21/21 migrações aplicadas; estrutura `64263e75...`; 38 triggers (`fa5c7c3e...`); `0` dados reais; prova append-only (`INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK`).
- **Atualização de configuração local:** após `Verificar` aprovado, atualizar exclusivamente `TEST_DATABASE_URL` em `C:\Projetos\Fluxo\.env` para `seaf_test_v21_run` em `seaf_gestao_test_v21` (preservando integralmente todas as demais variáveis locais) e prosseguir imediatamente para a FASE 5 (campanha conectada de 14 suítes + subida controlada `3010`/`5173` + smoke/validação visual em navegador real) e FASE 6 (relatório final de entrega).
