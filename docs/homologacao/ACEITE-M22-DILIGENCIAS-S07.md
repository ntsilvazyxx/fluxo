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
