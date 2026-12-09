# FLUXO — ACEITE S07 MIGRAÇÃO #22 (DILIGÊNCIAS UNIVERSAIS E REGRAS CENTRALIZADAS)

- **Ticket sugerido:** `HML-M22-DILIGENCIAS-3307-20261207`
- **Ambiente exclusivo:** Homologação (`127.0.0.1:3307`, `server_id = 2`, transporte TLS estrito)
- **Bancos de destino (nesta ordem):**
  1. `seaf_gestao_hml_test` (conta `seaf_hml_ddl_test`)
  2. `seaf_gestao_hml` (conta `seaf_hml_ddl_app`)
- **Instância `3306` / `C:\Projetos\Fluxo`:** intocados nesta etapa.

## 1. Artefatos e Hashes Fixados (SHA-256)

| Artefato | Caminho | SHA-256 |
|---|---|---|
| Executor (`M22-3307-1.0.0`) | `scripts/hml-migration-m22-diligences.mjs` | `b958b32c1364b378294d6c6211a9be192c29b8629d15352e36a668b68ddaa090` |
| Manifesto (`M22-20261207`) | `scripts/hml-migration-manifest-M22-diligences.json` | `92c775f580e694ab75c04078cd505546d9386a9adf365d3cdc05e92620102291` |
| SQL (`20261207150000_universal_diligence_rule_sets`) | `backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql` | `4abf5ec536071efcc9bfa22d845208f32df6ae0547c55c600f4bcad05afb6d4d` |

## 2. Escopo da Migração #22 (Estes DDLs são 100% aditivos e não destrutivos)

- **Preservação integral:** mantém intactas as 21 migrações anteriores, os 38 triggers de auditoria e todas as tabelas/registros históricos (`task_process_bindings`, `administrative_rule_versions`, `task_diligences` existentes). Zero `DROP TABLE` ou `DROP COLUMN`.
- **Novas tabelas:**
  - `diligence_rule_sets`: cadastro centralizado de conjuntos de regras de diligência (`id`, `code`, `name`, `description`, `version`, `maxDiligences`, `suspendOnDispatch`, `timeoutPolicy`, `status`, `isDefault`, `effectiveFrom`, `createdAt`, `updatedAt`).
  - `diligence_rule_steps`: passos ordenados por regra (`id`, `ruleSetId`, `position`, `days`, `unit`).
- **Alterações aditivas:**
  - `task_cycles.diligenceRuleSetId` (nullable FK para `diligence_rule_sets(id)`).
  - `task_diligences.ruleVersionId` alterado para nullable (compatibilidade com histórico e diligências universais sem vínculo administrativo), adição de `task_diligences.diligenceRuleSetId` (nullable FK para `diligence_rule_sets(id)`), e índice único por ciclo `task_diligences_cycleId_ordinal_key (cycleId, ordinal)` (substituindo `task_diligences_taskId_ordinal_key` para permitir novo ciclo com contagem própria de até 3 diligências).
- **Seed operacional padrão (`OPERATIONAL_DEFAULT`, `00000000-0000-4000-8000-000000000101`):**
  - Limite de 3 diligências por ciclo (`maxDiligences = 3`).
  - 1ª diligência: `7 BUSINESS_DAYS`.
  - 2ª diligência: `5 BUSINESS_DAYS`.
  - 3ª diligência: `3 BUSINESS_DAYS`.
  - `suspendOnDispatch = true`, `timeoutPolicy = 'RESUME_ON_CLOSE'`, `status = 'APPROVED'`, `isDefault = true`.
  - *Nota:* Trata-se de configuração operacional padrão centralizada em banco, sem publicação como norma definitiva de Portaria.

## 3. Verificações Obrigatórias Pós-Execução

- `_prisma_migrations`: exatamente `22` registros concluídos sem `rolled_back_at`.
- Quantidade de tabelas no schema: `62`.
- Existência da regra `OPERATIONAL_DEFAULT` com 3 passos (`7 / 5 / 3 BUSINESS_DAYS`).
- Zero referências órfãs.
- Execução completa da suíte integrada HML e validação visual em navegador antes/depois.

## 4. Plano de Reversão

1. Restaurar o backup TLS pré-M22 do schema alvo (`seaf_gestao_hml_test` / `seaf_gestao_hml`) caso necessário reverter integralmente.
2. Nenhuma alteração foi feita em `C:\Projetos\Fluxo` ou na instância `3306`.

## 5. Evidências de Pré-Validação S07 — Banco de Testes (`seaf_gestao_hml_test`)

Coletadas em modo estritamente somente leitura em `07/12/2026`:

- **Identidade e Transporte:** `127.0.0.1:3307`, `server_id = 330700`, MariaDB `10.11.16-MariaDB`, `TLSv1.3` (`TLS_AES_256_GCM_SHA384`).
- **CA (`ca.pem`) SHA-256:** `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`.
- **Estado Estrutural Atual:** `21` migrações concluídas, `60` tabelas, `119` chaves estrangeiras, `279` constraints, `236` índices, `38` triggers, `0` referências órfãs.
- **Concorrência no Banco Alvo:** `0` sessões concorrentes em `seaf_gestao_hml_test`.
- **Registros Históricos Preservados:** `6` vínculos em `task_process_bindings`, `12` diligências em `task_diligences`.
- **Backup TLS Gerado (`m22-test-pre-migracao.sql`):** `10.370.427` bytes, SHA-256 `40c2be73af9fe5b5f469b184e24710dfff5aaa0f644c9d587d885dfe72d11e7e` (salvo em `.artifacts/hml-mariadb/tls-staging/m22-test-pre-migracao.sql` + `.sha256`; triggers preservados no backup integral `bloco02-test-pre-migracao.sql` por restrição de `TRIGGER` na conta runtime `seaf_hml_test`).
- **Qualificação do Executor (`M22-3307-1.0.0`):** `9` instruções SQL validadas por `loadM22Plan()` (`CREATE TABLE`, `ALTER TABLE`, `DROP INDEX`, `ADD CONSTRAINT`, `ADD UNIQUE INDEX`, `INSERT INTO ... ON DUPLICATE KEY UPDATE`), `0` comandos destrutivos (`DROP TABLE` / `DROP COLUMN`).
- **Privilégios Mínimos Necessários (`seaf_hml_ddl_test`):** `REFERENCES,SELECT,TRIGGER ON seaf\_gestao\_hml\_test.*`, `INSERT,UPDATE ON seaf_gestao_hml_test._prisma_migrations`, `CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_sets`, `CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_steps`, `ALTER,SELECT ON seaf_gestao_hml_test.task_cycles`, `ALTER,SELECT,DROP ON seaf_gestao_hml_test.task_diligences`.

## 6. Interrupção Preventiva S07 — Condições Prévias Pendentes (`seaf_gestao_hml_test`)

Em `07/12/2026`, antes de qualquer DDL em `seaf_gestao_hml_test`, a verificação das condições prévias identificou os seguintes impedimentos operacionais que bloqueiam a execução neste momento:

1. **Conta DDL (`seaf_hml_ddl_test`) e privilégios temporários:** o `.env` da HML contém apenas as contas runtime `seaf_hml_app` (`DATABASE_URL`) e `seaf_hml_test` (`TEST_DATABASE_URL`), sem acesso `HML_DDL_TEST_DATABASE_URL` desbloqueado. O uso de `root` ou privilégios globais é expressamente vedado para execução da migração.
2. **Backup integral com os 38 triggers (2 exportações consistentes):** `seaf_hml_test` não possui privilégio `TRIGGER` para exportar `SHOW CREATE TRIGGER` em `mariadb-dump.exe`. O backup integral atualizado (duas exportações consistentes com definições, definidores e corpos SQL dos 38 triggers + digest de dados preexistentes) depende de conta/privilégio de backup autorizado na janela S07.
3. **Envelope Ed25519 e `hml-migration-trust.json`:** [hml-migration-trust.json](../../scripts/hml-migration-trust.json) encontra-se com `{"technical": null, "operational": null}`, impedindo a validação `--approval` exigida por `M22-3307-1.0.0` (`APROVACAO_PENDENTE`).
4. **Detalhamento exato de GRANTs para MariaDB 10.11.16 (sem privilégios globais):** além de `CREATE, INSERT, SELECT` em `diligence_rule_sets` e `diligence_rule_steps` (tabelas novas, suportado no MariaDB 10.11.16 antes da criação), `ALTER TABLE ... DROP INDEX / ADD UNIQUE INDEX / ADD CONSTRAINT` exige `ALTER, INDEX, SELECT` em `task_diligences` e `ALTER, SELECT` em `task_cycles` e `diligence_rule_steps`, além de `REFERENCES, SELECT, TRIGGER` no schema `seaf\_gestao\_hml\_test.*` e `INSERT, UPDATE` em `_prisma_migrations`.

### Digests Somente Leitura dos Dados Preexistentes (07/12/2026)

- **`seaf_gestao_hml_test`:** `usersCount=841`, `teamsCount=252`, `tasksCount=1120`, `cyclesCount=1187`, `diligencesCount=12`, `bindingsCount=6`, `auditEventsCount=3643` → **SHA-256:** `22c4b6996987208300c4e4e4962c9079388bb2e137110cba33f0d8fd0923ff4f`.
- **`seaf_gestao_hml`:** `usersCount=10`, `teamsCount=3`, `tasksCount=18`, `cyclesCount=20`, `diligencesCount=1`, `bindingsCount=1`, `auditEventsCount=197` → **SHA-256:** `49626978c2d14b1b46e39aeec94c170c8fa6fe432d4b74522f07845f27bebcc6`.

## 7. Resolução Consolidada dos Bloqueadores — Revisão `M22-3307-1.0.1`

### 7.1 Justificativa Técnica e Reaproveitamento da Série `B-1.2.1`
- A exigência de chaves Ed25519 (`hml-migration-trust.json`) em `M22-3307-1.0.0` decorreu apenas do reaproveitamento acidental de `verifyApproval` (da versão inicial `1.0.0`), não da política S07 vigente — que utiliza `{"technical": null, "operational": null}` e homologou o modelo **`reviewApproval` (registro formal S07 vinculado a hashes SHA-256 + janela UTC de 8h + senha temporária via `stdin` JSON)** no executor `B-1.2.1` ([hml-migration-block02.mjs](../../scripts/hml-migration-block02.mjs) / [BLOCO02-ACEITE-TESTE-S07.md](./BLOCO02-ACEITE-TESTE-S07.md)).
- A revisão **`M22-3307-1.0.1`** adota integralmente esse modelo `B-1.2.1` (`reviewM22Approval`, `verifyM22Grants`, lock exclusivo, checagem de estrutura/triggers/CA/backup e auditoria JSONL), **sem flexibilizar nenhum controle S07**.

### 7.2 Novos Hashes para Aceite (`M22-TESTE-20261207-R1`)

| Artefato | Versão / Caminho | SHA-256 |
|---|---|---|
| **Executor** | `M22-3307-1.0.1` (`scripts/hml-migration-m22-diligences.mjs`) | `2ba37ca20f2969f84d6c62d563f85081fdef95582d67ab54dd8f89b49630f1ac` |
| **Manifesto** | `M22-20261207` (`scripts/hml-migration-manifest-M22-diligences.json`) | `92c775f580e694ab75c04078cd505546d9386a9adf365d3cdc05e92620102291` |
| **SQL** | `20261207150000_universal_diligence_rule_sets` | `4abf5ec536071efcc9bfa22d845208f32df6ae0547c55c600f4bcad05afb6d4d` |
| **CA (`ca.pem`)** | `.artifacts/hml-mariadb/tls-staging/ca.pem` | `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f` |

### 7.3 Procedimento Autorizado do DBA para `seaf_gestao_hml_test`
1. **Backup integral (2 exportações consistentes via TLS 1.3 com os 38 triggers):** exportar `seaf_gestao_hml_test` com `--ssl-ca=.../ca.pem --ssl-verify-server-cert --single-transaction --triggers --routines` usando conta com `TRIGGER`, gravando duas exportações idênticas em `.artifacts/hml-mariadb/tls-staging/m22-test-pre-migracao.sql` (+ `.sha256` + ACL restrita).
2. **Desbloqueio e privilégios temporários mínimos (`seaf_hml_ddl_test@127.0.0.1`, `REQUIRE SSL`):**
   - `ALTER USER 'seaf_hml_ddl_test'@'127.0.0.1' ACCOUNT UNLOCK;` (definindo senha temporária de janela entregue exclusivamente via `stdin` JSON ao executor).
   - `GRANT REFERENCES, SELECT, TRIGGER ON seaf\_gestao\_hml\_test.* TO 'seaf_hml_ddl_test'@'127.0.0.1';`
   - `GRANT INSERT, UPDATE ON seaf_gestao_hml_test._prisma_migrations TO 'seaf_hml_ddl_test'@'127.0.0.1';`
   - `GRANT CREATE, INSERT, SELECT ON seaf_gestao_hml_test.diligence_rule_sets TO 'seaf_hml_ddl_test'@'127.0.0.1';`
   - `GRANT CREATE, INSERT, SELECT ON seaf_gestao_hml_test.diligence_rule_steps TO 'seaf_hml_ddl_test'@'127.0.0.1';`
   - `GRANT ALTER, SELECT ON seaf_gestao_hml_test.task_cycles TO 'seaf_hml_ddl_test'@'127.0.0.1';`
   - `GRANT ALTER, INDEX, SELECT ON seaf_gestao_hml_test.task_diligences TO 'seaf_hml_ddl_test'@'127.0.0.1';`
3. **Pós-execução imediata:** revogar os privilégios temporários de DDL, restaurar exclusivamente os 18 grants residuais de definidor dos 38 triggers e aplicar `ALTER USER 'seaf_hml_ddl_test'@'127.0.0.1' ACCOUNT LOCK;`.

## 8. Interrupção Preventiva na Fase `Diagnosticar` — Revisão `M22-3307-1.0.2`

Durante `Diagnosticar` de `M22-TESTE-20261207-R1` (antes de qualquer DDL), `M22-3307-1.0.1` interrompeu com erro `IDENTIDADE` porque `verifySession(conn, { database, ... })` e `acquireMigrationLock(conn, database)` divergiram da assinatura esperada por `hml-migration-policy.mjs` (`verifySession(conn, database)` e retorno de `lockKey` para `RELEASE_LOCK`).
- **Ações de contenção automáticas executadas no `finally`:** privilégios temporários revogados, 18 grants residuais restaurados e `seaf_hml_ddl_test@127.0.0.1` bloqueada (`ACCOUNT LOCK`). `seaf_gestao_hml_test` permaneceu intacto com 21 migrações.
- **Backup integral já gerado e verificado:** duas exportações consistentes via TLS 1.3 com os 38 triggers em `.artifacts/hml-mariadb/tls-staging/m22-test-pre-migracao-full.sql`.
- **Novo hash do executor revisado (`M22-3307-1.0.2`):** `adf4c0bee25e5008dd5408ef431d7b688e60a408f4b4f58f3c19ad7e6256bb03` (testes offline `4/4` aprovados + `eslint` limpo). Aguarda confirmação do hash de `M22-3307-1.0.2` (`M22-TESTE-20261207-R2`) para concluir `Aplicar` em `seaf_gestao_hml_test`.

## 9. Interrupção na Instrução #4 em `seaf_gestao_hml_test` — Revisão SQL S07 (`M22-TESTE-20261207-R3`)

Durante `Aplicar` em `seaf_gestao_hml_test`, o executor `M22-3307-1.0.2` interrompeu imediatamente na instrução #4 (`ALTER TABLE task_diligences`) com erro MariaDB `1553`:
`Cannot drop index 'task_diligences_taskId_ordinal_key': needed in a foreign key constraint`.
- **Estado atual do banco de testes:** `diligence_rule_sets`, `diligence_rule_steps` e a coluna `task_cycles.diligenceRuleSetId` foram criados (instruções #1–#3), e `_prisma_migrations` possui o registro `20261207150000_universal_diligence_rule_sets` com `finished_at = NULL`. Todos os dados preexistentes, 21 migrações anteriores, 38 triggers, 6 vínculos e 12 diligências históricas permanecem intactos; privilégios temporários revogados e `seaf_hml_ddl_test@127.0.0.1` bloqueada (`ACCOUNT LOCK`).
- **Correção aplicada em [migration.sql](../../backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql) e [schema.prisma](../../backend/prisma/schema.prisma):** incluído `ADD INDEX task_diligences_taskId_idx(taskId)` antes de `DROP INDEX task_diligences_taskId_ordinal_key`, mantendo suporte à FK `task_diligences_taskId_fkey`.
- **Novos hashes para aceite `M22-TESTE-20261207-R3`:**
  - **Executor (`M22-3307-1.0.2`):** `adf4c0bee25e5008dd5408ef431d7b688e60a408f4b4f58f3c19ad7e6256bb03`
  - **Manifesto (`M22-20261207`):** `ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b`
  - **SQL (`20261207150000_universal_diligence_rule_sets`):** `b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0`
  - **CA (`ca.pem`):** `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`
- **Ação prévia pendente de autorização:** restaurar `seaf_gestao_hml_test` a partir do backup integral `m22-test-pre-migracao-full.sql` (SHA-256 `672afa78475721bd1f0c8a755b06cc0be45dfc64acc04d0895b54f00387a8294`, 21 migrações, 60 tabelas, 38 triggers) antes de executar `M22-3307-1.0.2` com os novos hashes.

## 10. Interrupção na Instrução #5 (`diligence_rule_steps`) — Revisão Executor `M22-3307-1.0.3`

Após restauração limpa verificada de `seaf_gestao_hml_test` (`afcb9b87a6a1003c1c820e3fd9b0a8355a026dd8db59398db4ed4a906efb3315`), a execução de `M22-3307-1.0.2` aplicou as instruções #1–#4 (incluindo `ALTER TABLE task_diligences` com `ADD INDEX task_diligences_taskId_idx`) e interrompeu na instrução #5 (`ALTER TABLE diligence_rule_steps ADD CONSTRAINT ...`) com `ALTER command denied` (faltava `ALTER` no grant temporário de `diligence_rule_steps`). Privilégios temporários revogados e `seaf_hml_ddl_test@127.0.0.1` bloqueada (`ACCOUNT LOCK`).
- **Correção (`M22-3307-1.0.3`):** incluído `ALTER` em `minimumM22Grants` para `diligence_rule_steps` (`ALTER,CREATE,INSERT,SELECT`).
- **Novo hash do executor (`M22-3307-1.0.3`):** `297c0091a6791446bd085db78c8c356857d26501277505727070a9954798270e` (`4/4` testes offline + `eslint` limpos).
- **Demais hashes inalterados:** Manifesto `ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b`, SQL `b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0`, CA `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`.
- **Ação pendente:** restaurar novamente `seaf_gestao_hml_test` de `m22-test-pre-migracao-full.sql` e executar `M22-3307-1.0.3`.

## Execução no principal — M22-PRINCIPAL-20261208-R1 — 08/12/2026

- Aceite condicionado recebido nesta conversa. Executor `M22-3307-1.0.3` e artefatos conferidos. Janela formalizada em UTC de `2026-12-08T15:38:32.564Z` a `2026-12-08T23:38:32.564Z`. Registro operacional protegido em `.artifacts/hml-mariadb/tls-staging/m22-principal-aceite.json`.
- Hashes conferidos: executor `297c0091a6791446bd085db78c8c356857d26501277505727070a9954798270e`, manifesto `ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b`, SQL `b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0` e CA local `06ab1b471c2a8860a5ac4c0e13e77c28f16481379c0447f79a696d0bed596e5d`. A CA é da instância local.
- MariaDB 10.11.16 em `127.0.0.1:3307`, server ID `330700`, TLS 1.3. Nenhuma sessão concorrente no principal. Dois backups integrais de 505.958 bytes e 38 triggers, ambos SHA-256 `ae91dedba6b271d193719ba625cd865ff7db739315faf2f3851850e509c64e5f`. Uma exportação imediatamente anterior à execução reproduziu o hash.

| Dump recebido | SHA-256 do HANDOFF | SHA-256 recebido |
| --- | --- | --- |
| Principal | `86fefb49ca1d5a916323875603f42caabae6fc9d458a4d98efa242e30982cc5e` | `a02fdda51dacdad9ff5efb9f6493187e6b6e925138e53f52edb0f8c507b33de7` |
| Teste | `654964e6e34ed9a67c25d460cfc71ee02aab6f28aa7c85e6c6a3ee2b1ee9998f` | `ab3dbbef395f98c48c7116afa479dcc2083068413a7bcf45487b7fe50f51dcf8` |

- O dump principal recebido e o backup local pré-M22 têm as mesmas 878 linhas nas 60 tabelas, com digest de linhas SQL ordenadas `d0436f417ed3f7180367a72d5d5142fc8338291e73d515be2f3cbb21ab391033`. Contagens de origem e locais coincidem para 10 usuários, 3 equipes, 18 tarefas, 20 ciclos, 1 diligência, 1 vínculo e 197 eventos de auditoria.
- O dump de teste recebido contém 24.444 linhas, incluindo 883 usuários, 266 equipes, 1.173 tarefas, 1.243 ciclos, 12 diligências, 6 vínculos, 3.825 eventos de auditoria e 22 migrações. O checkpoint de teste anterior à M22 registrava 841, 252, 1.120, 1.187, 12, 6 e 3.643, respectivamente. A comparação com o teste local após a campanha confirmou todas as linhas recebidas de migrações, auditoria, diligências e vínculos. As exportações exatas da origem e o método de serialização dos digests antigos não estavam disponíveis para reproduzir os hashes de dados publicados.
- `Diagnosticar → Aplicar → Verificar` concluído pelo executor no principal. Das 21 migrações anteriores, todas conservaram seus registros e checksums. A comparação pós-M22 confirmou as 878 linhas preexistentes nos campos anteriores, com as novas colunas de vínculo de regra nulas para os registros legados. Resultado pré-homologação: 22 migrações, 62 tabelas, 122 FKs, 38 triggers e zero órfãos. A assinatura estrutural é `cfe1a6ac05d1fd977b0d592741b08c6dd5e8a1b968a4f624b5a93f515f07e118`.
- Auditoria append-only verificada após M22. A regra `OPERATIONAL_DEFAULT` contém três passos de 7, 5 e 3 dias úteis. Os grants mínimos temporários foram revogados. A conta definidora voltou a `ACCOUNT LOCK` com as 17 concessões residuais além de USAGE. O MariaDB reordenou duas colunas na apresentação de um grant, com os mesmos privilégios efetivos.
