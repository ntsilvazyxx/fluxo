# Aceite Técnico e Operacional Consolidado S07 — Bloco 02 em `seaf_gestao_hml_test`

Status: **CONCLUÍDO E APROVADO (`BLOCO02-TESTE-20261207-R1` / `B-1.2.1`) em 07/12/2026.**  
Janela UTC registrada: `2026-12-07T13:39:29.376Z` a `2026-12-07T21:39:29.376Z`.  
Evidência estrutural: `.artifacts/hml-mariadb/logs/bloco02-permanente-teste-validado.json` (SHA-256 `338f3a612761b5e4f4e4d6601749ff63e3f0998e8d9a43afc4b7f67a88c6e0bf`).  
Evidência integrada: `.artifacts/hml-mariadb/logs/bloco02-permanente-integracao.log` (SHA-256 `3b9cc135cf05f37978f5e2a1fb76f4d787b1a89448e05a91dcf38d014a258b05`, 14/14 suítes conectadas aprovadas, 0 órfãos pós-campanha, auditoria append-only comprovada, `seaf_hml_ddl_test@127.0.0.1` restaurada com 18 grants residuais e `ACCOUNT LOCK`).  
Próxima etapa: aceite separado para o banco principal em [BLOCO02-ACEITE-PRINCIPAL-S07.md](BLOCO02-ACEITE-PRINCIPAL-S07.md).

> **Registro de interrupção S07 da revisão `B-1.2.0` (07/12/2026):** durante o provisionamento dos grants temporários de `seaf_hml_ddl_test@127.0.0.1` antes de qualquer DDL, o MariaDB `10.11.16` aceitou todos os 14 `GRANT CREATE` em tabelas ainda inexistentes, mas rejeitou `GRANT REFERENCES ON seaf_gestao_hml_test.administrative_actions` com `ERROR 1146 (42S02): Table 'seaf_gestao_hml_test.administrative_actions' doesn't exist` (o MariaDB não admite `GRANT REFERENCES` por tabela para tabelas ainda não criadas no mesmo lote). A execução foi imediatamente interrompida sem nenhum DDL; os 18 grants residuais e `ACCOUNT LOCK` de `seaf_hml_ddl_test@127.0.0.1` foram restaurados e `seaf_gestao_hml_test` permaneceu intocado (15 migrações, estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`). A revisão `B-1.2.1` ajusta exclusivamente o conjunto mínimo de grants para `REFERENCES,SELECT,TRIGGER ON seaf\_gestao\_hml\_test.*` + `INSERT,UPDATE ON _prisma_migrations` + `CREATE` restrito às 14 tabelas novas (mesmo padrão aprovado na qualificação descartável). Todos os 6 SQLs, manifestos, backup e assinaturas estruturais permanecem inalterados.

## 1. Responsabilidades e janela

- **Responsável DBA:** Nathan (DBA e Desenvolvedor) — autoridade declarada para administrar o projeto Fluxo e o ambiente de homologação.
- **Responsável Operação / Operador:** Nathan (DBA e Desenvolvedor).
- **Janela UTC pretendida:** **8 horas** a partir da confirmação formal (`from` = instante UTC da confirmação; `until` = `from + 08:00:00`). Não iniciada.
- **Escopo exclusivo:** aplicação aditiva das 6 migrações do Bloco 02 (`15 → 21`) exclusivamente em `seaf_gestao_hml_test`. O banco principal `seaf_gestao_hml`, a porta `3306` e o projeto original `C:\Projetos\Fluxo` permanecem fora desta autorização.

## 2. Destino, transporte TLS e isolamento verificados

| Item | Valor verificado |
| --- | --- |
| **Schema exclusivo** | `seaf_gestao_hml_test` |
| **Instância** | `127.0.0.1:3307`, `server_id = 330700`, `10.11.16-MariaDB`, `log_bin = 0`, datadir `C:\Projetos\Fluxo-HML\.artifacts\hml-mariadb\data\` |
| **SQL Mode** | `IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION` |
| **TLS / CA** | `TLSv1.3`, cifra `TLS_AES_256_GCM_SHA384`; CA `.artifacts/hml-mariadb/tls-staging/ca.pem`, SHA-256 `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f` |
| **Quiescência** | Zero sessões ativas em `seaf_gestao_hml_test` confirmadas em `information_schema.PROCESSLIST` |
| **Baseline verificada** | **15 migrações** concluídas (`B-1.1.0`), **46 tabelas**, **86 FKs**, **222 constraints**, **190 índices distintos**, **38 triggers** (todos `DEFINER=seaf_hml_ddl_test@127.0.0.1`), **0 órfãos**, **17.570 linhas** (2.765 em `audit_events`) |
| **Assinatura inicial** | Estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`; triggers `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (`trg_audit_events_append_only_update` e `trg_audit_events_append_only_delete` presentes) |

## 3. Artefatos e hashes aferidos (executor `B-1.2.1`)

| Artefato | Identificador / SHA-256 |
| --- | --- |
| **Executor permanente** | `scripts/hml-migration-block02.mjs` (`B-1.2.1`, `mariadb@3.5.4`), SHA-256 `326c9dba15d797600fb3af831d1799171f7d91ccfd295ab1ac58e9e8383a0497` |
| **Rotina vinculada (`routineSha256`)** | `1d4673c7f94d13d45585452b7c984230c63225b7e13fec4650f0adb412e8ab66` |
| **Manifesto Bloco 02 (`BLOCO02-20261204`)** | `scripts/hml-migration-manifest-BLOCO02-executor.json`, SHA-256 `91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5` |
| **Manifesto baseline (`B-1.1.0`)** | `scripts/hml-migration-manifest-B-1.1.0.json`, SHA-256 `2341aa0d5e8b5333b0ee0c30e65a9d5331fef5f0446e2932c3a4ca7a7f8af9e4` |
| **Backup pré-migração (`seaf_gestao_hml_test`)** | `.artifacts/hml-mariadb/tls-staging/bloco02-test-pre-migracao.sql` — 7.894.055 bytes, dupla exportação TLS 1.3 idêntica, ACL restrita, SHA-256 `7352a568ca4cbbbbbb8dbbe4ef45f4d90718feb81e7488f5543ca6a764155147` (46 tabelas, 38 triggers, `-- Dump completed`) |
| **Estrutura final esperada (21 migrações)** | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` (60 tabelas, 119 FKs, 279 constraints, 236 índices distintos) |
| **Triggers finais esperados** | `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (**38 triggers preservados**, todos `DEFINER=seaf_hml_ddl_test@127.0.0.1`) |
| **Correção do clone excluída** | `20261207120000_restore_audit_update_guard` explicitamente bloqueada pelo executor permanente (trigger já presente em `seaf_gestao_hml_test`) |

### Lote aditivo de 6 migrações (14 instruções `CREATE TABLE`, zero `ALTER`/`DROP`/`TRIGGER`/`INSERT`)

| # | Migração | Instruções | Tabelas criadas | SHA-256 |
| --- | --- | ---: | --- | --- |
| 16 | `20261204130000_task_deliberations` | 3 | `task_deliberations`, `task_deliberation_events`, `task_deliberation_attachments` | `deb98ba65151dd224f2d734284076862562c275556440e742199dccd172e9b82` |
| 17 | `20261204131000_administrative_catalog` | 5 | `process_categories`, `process_types`, `administrative_actions`, `administrative_rule_versions`, `administrative_diligence_steps` | `0bb7e5ad351356e81ecaeef100c5424cf39534b65b7ca5c10b8a04e5a391fabe` |
| 18 | `20261204132000_task_process_binding` | 1 | `task_process_bindings` | `d271010c25890fad40792cb22fae154ece5bb3bb5d1c61bd8a9cfaacda38bea1` |
| 19 | `20261204133000_task_diligences` | 3 | `task_diligences`, `task_diligence_events`, `task_diligence_attachments` | `0bea3efa8b3cb3b344782c1e71e38e04151cb02ad8d3712cc9c5181f87d86cc0` |
| 20 | `20261204134000_administrative_leaves` | 1 | `task_administrative_leaves` | `07248b9c3532b9d729f98a236c42beb76f0d363304a5dca4af1c6a624cbd3d53` |
| 21 | `20261204135000_task_administrative_manifestations` | 1 | `task_administrative_manifestations` | `f708552105138778daae3110ca5f92e43c64acf430cbeb167312c29057ffe9f8` |

## 4. Privilégios temporários e restauração da conta definidora

Conta dedicada: `seaf_hml_ddl_test@127.0.0.1` (`REQUIRE SSL`), atualmente bloqueada (`ACCOUNT LOCK`) com 18 grants residuais de definidor dos 38 triggers.

Durante a janela autorizada (com quiescência em `seaf_gestao_hml_test`):

1. Registrar o snapshot exato dos 18 grants residuais atuais da conta.
2. Desbloquear temporariamente `seaf_hml_ddl_test@127.0.0.1` com senha efêmera entregue apenas por `stdin` JSON ao executor (sem argumentos de linha de comando, logs ou arquivos).
3. Conceder exclusivamente o conjunto mínimo conferido pelo executor `B-1.2.1` (`minimumBlock02Grants`, 16 grants compatíveis com MariaDB 10.11.16, sem `ALTER`/`DROP`/`DELETE`/`DML` em tabelas de dados e sem `WITH GRANT OPTION`):
   - `REFERENCES,SELECT,TRIGGER ON seaf\_gestao\_hml\_test.*` (schema literal escapado; necessário porque o MariaDB 10.11.16 rejeita `GRANT REFERENCES` por tabela para tabelas ainda inexistentes que o próprio lote cria e referencia)
   - `INSERT,UPDATE ON seaf_gestao_hml_test._prisma_migrations`
   - `CREATE` exclusivamente nas 14 tabelas novas do lote (`administrative_actions`, `administrative_diligence_steps`, `administrative_rule_versions`, `process_categories`, `process_types`, `task_administrative_leaves`, `task_administrative_manifestations`, `task_deliberation_attachments`, `task_deliberation_events`, `task_deliberations`, `task_diligence_attachments`, `task_diligence_events`, `task_diligences`, `task_process_bindings`)
4. Executar em sequência: `Diagnosticar` → `Aplicar` → `Verificar`.
5. Imediatamente após `Verificar`: revogar todos os grants temporários do lote, restaurar integralmente os 18 grants residuais originais de definidor, rotacionar/descartar a senha efêmera e aplicar `ACCOUNT LOCK` em `seaf_hml_ddl_test@127.0.0.1`.
6. Atualizar `.artifacts/hml-structure-seaf_gestao_hml_test.json` para `BLOCO02-20261204` (21 migrações, `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`), mantendo `.artifacts/hml-structure-seaf_gestao_hml.json` inalterado em `B-1.1.0` (15 migrações).
7. Executar os testes conectados em `seaf_gestao_hml_test`, validar integridade referencial (0 órfãos), auditoria (`INSERT` permitido, `UPDATE`/`DELETE` bloqueados com `SQLSTATE 45000`, rollback limpo) e confirmar preservação integral de `seaf_gestao_hml`.

## 5. Procedimento de recuperação

- Backup íntegro pré-migração disponível em `.artifacts/hml-mariadb/tls-staging/bloco02-test-pre-migracao.sql`, SHA-256 `7352a568ca4cbbbbbb8dbbe4ef45f4d90718feb81e7488f5543ca6a764155147`, conferido pelo executor antes de abrir a conexão de `Aplicar`.
- O executor bloqueia a sessão com `GET_LOCK`, valida grants e sessão antes de cada migração e interrompe no primeiro erro preservando o log `.jsonl` e o registro parcial em `_prisma_migrations`.
- Como `CREATE TABLE` pode gerar commit implícito no MariaDB, havendo falha parcial não há reaplicação nem restauração automática: revogam-se os grants temporários, restaura-se o bloqueio da conta e preservam-se todas as evidências para decisão expressa do DBA.
- Os cinco pontos normativos divergentes e o procedimento excepcional de atualização retroativa permanecem pendentes de decisão institucional e **não** serão publicados neste lote.
