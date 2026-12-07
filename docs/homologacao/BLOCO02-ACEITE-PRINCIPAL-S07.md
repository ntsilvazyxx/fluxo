# Aceite Técnico e Operacional Consolidado S07 — Bloco 02 em `seaf_gestao_hml` (Banco Principal)

Status: **CONCLUÍDO E APROVADO (`BLOCO02-PRINCIPAL-20261207-R1` / `B-1.2.1`) em 07/12/2026.**  
Janela UTC registrada: `2026-12-07T14:05:00.198Z` a `2026-12-07T22:05:00.198Z`.  
Backup quiescente conferido sem deriva: `2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02` (`375.517` bytes, 636 linhas).  
Resultado: `Diagnosticar → Aplicar → Verificar` código `0`, 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers (`DEFINER=seaf_hml_ddl_app@127.0.0.1`), 0 órfãos, 636 linhas preexistentes preservadas (`f4a6d57b3b3fc91bddaf02a58cabcf2f5f168a9ff3213317607df8f164cdae9f`), auditoria append-only comprovada em runtime, 18 grants residuais restaurados e `ACCOUNT LOCK` confirmado (`ER_ACCOUNT_HAS_BEEN_LOCKED`), `.artifacts/hml-structure-seaf_gestao_hml.json` promovida e serviços HML reiniciados com HTTP 200 (`/health`, `/health/ready`, `/login`).

> **Registro de interrupção preventiva S07 (07/12/2026):** após a parada controlada dos serviços HML (`3011`/`5174`) e confirmação de quiescência (`0` sessões em `seaf_gestao_hml`), a conferência pré-DDL detectou 2 linhas novas gravadas antes da parada (`+1` em `audit_events` e `+1` em `user_sessions`, `634 → 636` linhas, zero alterações estruturais). Conforme determinação expressa de Nathan, a aplicação foi imediatamente interrompida antes de qualquer DDL ou alteração de grants (`seaf_hml_ddl_app@127.0.0.1` permaneceu bloqueada com seus 18 grants residuais). Os serviços HML foram mantidos parados (quiescentes) e foi gerado o backup quiescente atualizado por dupla exportação TLS 1.3 idêntica: SHA-256 `2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02` (`375.517` bytes). Todos os demais artefatos, hashes `B-1.2.1`, manifestos e 16 grants permanecem idênticos.  
Pré-requisitos concluídos:
- Prova de auditoria S07 aprovada no clone (`BLOCO02-AUDITORIA-20261207`).
- Lote `B-1.2.1` aplicado, verificado e aprovado nas 10 validações pós-aplicação e nas 14 suítes conectadas em `seaf_gestao_hml_test` (`BLOCO02-TESTE-20261207-R1`).

## 1. Responsabilidades e janela

- **Responsável DBA:** Nathan (DBA e Desenvolvedor) — autoridade declarada para administrar o projeto Fluxo e o ambiente de homologação.
- **Responsável Operação / Operador:** Nathan (DBA e Desenvolvedor).
- **Janela UTC pretendida:** **8 horas** a partir da confirmação formal (`from` = instante UTC da confirmação; `until` = `from + 08:00:00`). Não iniciada.
- **Escopo exclusivo:** parada controlada dos serviços HML (quiescência em `seaf_gestao_hml`), aplicação aditiva das 6 migrações do Bloco 02 (`15 → 21`) exclusivamente em `seaf_gestao_hml`, verificação, restauração dos 18 grants residuais + `ACCOUNT LOCK` em `seaf_hml_ddl_app@127.0.0.1`, promoção da referência estrutural `.artifacts/hml-structure-seaf_gestao_hml.json`, retomada dos serviços HML (`3011` e `5174`) e homologação funcional e visual conectada.
- **Fora de escopo:** projeto original `C:\Projetos\Fluxo`, porta `3306`, publicação das 5 divergências normativas, atualização retroativa, commit, push ou merge.

## 2. Destino, transporte TLS e estado atual verificados

| Item | Valor verificado |
| --- | --- |
| **Schema exclusivo** | `seaf_gestao_hml` |
| **Instância** | `127.0.0.1:3307`, `server_id = 330700`, `10.11.16-MariaDB`, `log_bin = 0`, datadir `C:\Projetos\Fluxo-HML\.artifacts\hml-mariadb\data\` |
| **SQL Mode** | `IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION` |
| **TLS / CA** | `TLSv1.3`, cifra `TLS_AES_256_GCM_SHA384`; CA `.artifacts/hml-mariadb/tls-staging/ca.pem`, SHA-256 `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f` |
| **Quiescência operacional** | **Serviços HML (`3011`/`5174`) já parados; 0 sessões ativas** em `seaf_gestao_hml` confirmadas em `information_schema.PROCESSLIST` (mantidos parados até a conclusão da aplicação para impedir nova deriva). |
| **Baseline verificada** | **15 migrações** concluídas (`B-1.1.0`), **46 tabelas**, **86 FKs**, **222 constraints**, **190 índices distintos**, **38 triggers** (todos `DEFINER=seaf_hml_ddl_app@127.0.0.1`), **0 órfãos**, **636 linhas** (141 em `audit_events`) |
| **Assinatura inicial** | Estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`; triggers `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (`trg_audit_events_append_only_update` e `trg_audit_events_append_only_delete` presentes) |

## 3. Evidências obrigatórias do banco de testes (`seaf_gestao_hml_test`)

| Evidência vinculada | Arquivo / SHA-256 |
| --- | --- |
| **Ticket de teste aprovado** | `BLOCO02-TESTE-20261207-R1` (`B-1.2.1`, janela `2026-12-07T13:39:29.376Z` a `21:39:29.376Z`) |
| **Verificação estrutural do teste** | `.artifacts/hml-mariadb/logs/bloco02-permanente-teste-validado.json`, SHA-256 `338f3a612761b5e4f4e4d6601749ff63e3f0998e8d9a43afc4b7f67a88c6e0bf` |
| **Log consolidado das 14 suítes conectadas** | `.artifacts/hml-mariadb/logs/bloco02-permanente-integracao.log`, SHA-256 `3b9cc135cf05f37978f5e2a1fb76f4d787b1a89448e05a91dcf38d014a258b05` (`Integração concluída.`, 14/14 suítes aprovadas: SDDs 00 a 10 + ClamAV) |
| **Integridade pós-campanha no teste** | 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers (`DEFINER=seaf_hml_ddl_test@127.0.0.1`), **0 órfãos** em 23.277 linhas, prova funcional de auditoria aprovada (`INSERT`/`UPDATE`/`DELETE`/`ROLLBACK`) e `seaf_gestao_hml` inalterado (15 migrações, 634 linhas) |

## 4. Artefatos, hashes aferidos e backup pré-migração do principal

| Artefato | Identificador / SHA-256 |
| --- | --- |
| **Executor permanente (`B-1.2.1`)** | `scripts/hml-migration-block02.mjs` (`mariadb@3.5.4`), SHA-256 `326c9dba15d797600fb3af831d1799171f7d91ccfd295ab1ac58e9e8383a0497` |
| **Rotina vinculada (`routineSha256`)** | `1d4673c7f94d13d45585452b7c984230c63225b7e13fec4650f0adb412e8ab66` |
| **Manifesto Bloco 02 (`BLOCO02-20261204`)** | `scripts/hml-migration-manifest-BLOCO02-executor.json`, SHA-256 `91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5` |
| **Manifesto baseline (`B-1.1.0`)** | `scripts/hml-migration-manifest-B-1.1.0.json`, SHA-256 `2341aa0d5e8b5333b0ee0c30e65a9d5331fef5f0446e2932c3a4ca7a7f8af9e4` |
| **Backup pré-migração (`seaf_gestao_hml`)** | `.artifacts/hml-mariadb/tls-staging/bloco02-main-pre-migracao.sql` — 375.517 bytes, dupla exportação TLS 1.3 idêntica em estado quiescente (`2026-12-07T14:00:25.492Z` a `14:00:26.472Z`, 0 sessões), ACL restrita, SHA-256 `2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02` (46 tabelas, 38 triggers, 636 linhas, `-- Dump completed`) |
| **Estrutura final esperada (21 migrações)** | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b` (60 tabelas, 119 FKs, 279 constraints, 236 índices distintos) |
| **Triggers finais esperados** | `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (**38 triggers preservados**, todos `DEFINER=seaf_hml_ddl_app@127.0.0.1`) |
| **Correção do clone excluída** | `20261207120000_restore_audit_update_guard` explicitamente bloqueada pelo executor permanente |

### Lote aditivo de 6 migrações (14 instruções `CREATE TABLE`, idêntico ao aprovado no teste)

1. `20261204130000_task_deliberations` (`deb98ba65151dd224f2d734284076862562c275556440e742199dccd172e9b82`, 3 tabelas)
2. `20261204131000_administrative_catalog` (`0bb7e5ad351356e81ecaeef100c5424cf39534b65b7ca5c10b8a04e5a391fabe`, 5 tabelas)
3. `20261204132000_task_process_binding` (`d271010c25890fad40792cb22fae154ece5bb3bb5d1c61bd8a9cfaacda38bea1`, 1 tabela)
4. `20261204133000_task_diligences` (`0bea3efa8b3cb3b344782c1e71e38e04151cb02ad8d3712cc9c5181f87d86cc0`, 3 tabelas)
5. `20261204134000_administrative_leaves` (`07248b9c3532b9d729f98a236c42beb76f0d363304a5dca4af1c6a624cbd3d53`, 1 tabela)
6. `20261204135000_task_administrative_manifestations` (`f708552105138778daae3110ca5f92e43c64acf430cbeb167312c29057ffe9f8`, 1 tabela)

## 5. Privilégios temporários e restauração da conta definidora

Conta dedicada: `seaf_hml_ddl_app@127.0.0.1` (`REQUIRE SSL`), atualmente bloqueada (`ACCOUNT LOCK`) com 18 grants residuais de definidor dos 38 triggers.

Durante a janela autorizada:

1. Parar backend/frontend HML (`3011`/`5174`), confirmar **0 sessões** em `seaf_gestao_hml` e reconferir o backup pré-migração.
2. Registrar snapshot exato dos 18 grants residuais de `seaf_hml_ddl_app@127.0.0.1`.
3. Conceder exclusivamente os **16 grants mínimos** do executor `B-1.2.1` restritos a `seaf_gestao_hml`:
   - `REFERENCES,SELECT,TRIGGER ON seaf\_gestao\_hml.*`
   - `INSERT,UPDATE ON seaf_gestao_hml._prisma_migrations`
   - `CREATE` exclusivamente nas 14 novas tabelas do lote
4. Validar que `seaf_hml_ddl_app@127.0.0.1` enxerga apenas `seaf_gestao_hml` (+ schemas de sistema) e executar `Diagnosticar → Aplicar → Verificar` (credencial entregue somente via `stdin` JSON).
5. Revogar imediatamente os 16 grants temporários, restaurar exatamente os 18 grants residuais de definidor, rotacionar a senha efêmera e aplicar `ACCOUNT LOCK`.
6. Validar os 10 critérios pós-aplicação (21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers preservados, 0 órfãos, 634 linhas preservadas, prova funcional de auditoria com rollback e conta bloqueada).
7. Promover `.artifacts/hml-structure-seaf_gestao_hml.json` para `BLOCO02-20261204` (21 migrações, `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`), reiniciar backend/frontend HML, validar `/api/v1/health` e `/api/v1/health/ready` (HTTP 200) e realizar a homologação funcional e visual.

## 6. Recuperação e pendências institucionais

- Backup protegido `bloco02-main-pre-migracao.sql` (`2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02`) conferido antes de `Aplicar`. Em falha parcial, interromper imediatamente, revogar grants temporários, restaurar `ACCOUNT LOCK` e preservar logs `.jsonl` e histórico parcial sem reaplicação nem restauração automática.
- As 5 divergências normativas e a atualização retroativa permanecem preservadas como pendências institucionais.
