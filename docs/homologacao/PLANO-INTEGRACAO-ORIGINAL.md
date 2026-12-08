# Plano de Integração ao Projeto Original (`C:\Projetos\Fluxo`)

Data: 07/12/2026  
Status: **Planejamento concluído — nenhuma modificação executada em `C:\Projetos\Fluxo` ou na instância MariaDB `3306`.**  
Pré-requisito cumprido: homologação do Bloco 01 (`B-1.1.0`), Bloco 02 (`B-1.2.1`) e SDDs 00 a 11 concluída em `C:\Projetos\Fluxo-HML` (`seaf_gestao_hml_test` e `seaf_gestao_hml`).

---

## 1. Comparação entre branches e worktrees (inspeção somente leitura)

| Origem / Destino | Caminho | Branch | HEAD | Estado |
| --- | --- | --- | --- | --- |
| **Projeto original (destino)** | `C:\Projetos\Fluxo` | `feature/kanban-refactor` | `dfd24ba03e1e6a9106488f1e3e193d33f6027e84` | Worktree limpo, alinhado com `origin/feature/kanban-refactor` |
| **Ambiente HML (origem)** | `C:\Projetos\Fluxo-HML` | `homologacao` | `17b0b25dd32b336659596507cc9a2cac2166b509` + alterações locais não commitadas | 2 commits à frente de `dfd24ba` (`e7ca431`, `17b0b25`) + 36 arquivos modificados/novos locais (contenção, S07 auditoria, `B-1.2.1`, SDDs 08–10, testes e relatórios) |
| **Merge-base** | — | — | `dfd24ba03e1e6a9106488f1e3e193d33f6027e84` | **Zero commits divergentes** em `feature/kanban-refactor`; histórico linear sem conflito estrutural |

---

## 2. Inventário consolidado das alterações (`dfd24ba` → estado atual HML)

- **Escopo total rastreado vs `dfd24ba`:**
  - `backend/` (76 arquivos rastreados + 4 novos locais): novos módulos `deliberations`, `process-catalog`, `diligences`, `deadline/administrative-clock`, `leave`, `manifestation`, `tasks/task-links`, `tasks/task-administrative-indicators`; correções de isolamento do relógio, prorrogações, outbox/escalonamento de diligências vencidas, e-mail simulado, contenção de credenciais de fixture e 700 testes offline + 14 suítes de integração.
  - `frontend/` (25 arquivos): `TaskLinksPanel.tsx`, `TaskDeliberationsPanel.tsx`, `PendingDeliberationsPage.tsx`, `ProcessCatalogPage.tsx`, `TaskProcessFields.tsx`, `TaskDiligencesPanel.tsx`, `DiligencesPage.tsx`, `TaskAdministrativeOperationsPanel.tsx`, ajustes em `KanbanPage.tsx`, `TaskDetailModal.tsx`, `TaskDetailPage.tsx`, `TaskCreateModal.tsx`, `task-ui.tsx`, rotas e 263 testes Vitest.
  - `backend/prisma/schema.prisma`: **+271 inserções, 0 remoções** (100% aditivo).
  - `scripts/` (38 arquivos + 2 novos locais): executores S07 (`hml-migration-incremental.mjs`, `hml-migration-block02.mjs`, `hml-audit-repair.mjs`), planejadores e manifestos. **Nota de higiene na integração:** scripts auxiliares exclusivos do ambiente descartável HML (`scripts/hml-block02-*.mjs` de uso pontual em clone e `20261207120000_restore_audit_update_guard`) não devem ser promovidos como migração operacional do projeto original.
  - `docs/homologacao/` (17+ arquivos): relatórios S07, aceites, evidências e `HANDOFF.md`.
  - `.env.example`: **sem divergência** em relação a `C:\Projetos\Fluxo\.env.example`.

---

## 3. Migrações incrementais necessárias (somente 7 aditivas: 14 → 21)

A base original em `C:\Projetos\Fluxo\backend\prisma\migrations\` possui as mesmas **14 migrações iniciais** (198 instruções) presentes em HML. **Nenhuma das 14 migrações aplicadas deve ser editada.**

Somente as **7 migrações aditivas** abaixo (15 instruções `CREATE TABLE`, zero `ALTER`, `DROP`, `TRIGGER` ou `INSERT` normativo) devem ser promovidas para `backend/prisma/migrations/` no momento autorizado da integração:

| Ordem | Migração | Bloco | Tabelas criadas (`CREATE TABLE`) | SHA-256 |
| --- | --- | --- | --- | --- |
| 15 | `20261203150000_task_links` | Bloco 01 | `task_links` (1) | `5d59cbf14861c52c285f63fc72a4a443028870a2e32a2c223fc9e30f08f9affe` |
| 16 | `20261204130000_task_deliberations` | Bloco 02 | `task_deliberations`, `task_deliberation_events`, `task_deliberation_attachments` (3) | `deb98ba65151dd224f2d734284076862562c275556440e742199dccd172e9b82` |
| 17 | `20261204131000_administrative_catalog` | Bloco 02 | `process_categories`, `process_types`, `administrative_actions`, `administrative_rule_versions`, `administrative_diligence_steps` (5) | `0bb7e5ad351356e81ecaeef100c5424cf39534b65b7ca5c10b8a04e5a391fabe` |
| 18 | `20261204132000_task_process_binding` | Bloco 02 | `task_process_bindings` (1) | `d271010c25890fad40792cb22fae154ece5bb3bb5d1c61bd8a9cfaacda38bea1` |
| 19 | `20261204133000_task_diligences` | Bloco 02 | `task_diligences`, `task_diligence_events`, `task_diligence_attachments` (3) | `0bea3efa8b3cb3b344782c1e71e38e04151cb02ad8d3712cc9c5181f87d86cc0` |
| 20 | `20261204134000_administrative_leaves` | Bloco 02 | `task_administrative_leaves` (1) | `07248b9c3532b9d729f98a236c42beb76f0d363304a5dca4af1c6a624cbd3d53` |
| 21 | `20261204135000_task_administrative_manifestations` | Bloco 02 | `task_administrative_manifestations` (1) | `f708552105138778daae3110ca5f92e43c64acf430cbeb167312c29057ffe9f8` |

**Explicitamente excluída:** `20261207120000_restore_audit_update_guard` (reparo pontual exclusivo do clone descartável `seaf_hml_ref_block02`).

---

## 4. Compatibilidade com a estrutura atual da base original (`3306`)

Antes de qualquer DDL na instância `3306` (mediante autorização separada):

1. Conferir via consulta somente leitura que a base DEV/original na `3306` possui exatamente as **14 migrações iniciais** concluídas (`_prisma_migrations`), charset `utf8mb4` / collation `utf8mb4_unicode_ci`, **45 tabelas**, **85 FKs**, **38 triggers** (incluindo `trg_audit_events_append_only_update` e `trg_audit_events_append_only_delete`) e **0 órfãos**.
2. Caso a base `3306` já possua alguma tabela ou divergência estrutural, interromper e reconciliar antes de prosseguir.
3. Como todas as 7 migrações são exclusivamente `CREATE TABLE` aditivos sem alteração em tabelas existentes, dados, índices ou triggers preexistentes são 100% preservados.

---

## 5. Backup e recuperação (pré-requisito obrigatório na `3306`)

1. Parar o backend DEV conectado à `3306` e confirmar **0 sessões ativas** no schema alvo.
2. Gerar dupla exportação idêntica via `mariadb-dump` (`--single-transaction --quick --skip-lock-tables --skip-add-locks --hex-blob --triggers --routines --events --skip-dump-date`, senha apenas via `MYSQL_PWD`, ACL restrita fora do Git) e registrar tamanho e SHA-256 em `.sql.sha256`.
3. Validar contagem de tabelas, triggers e rodapé `-- Dump completed` antes de aplicar qualquer DDL.
4. Em caso de falha parcial (considerando commit implícito de DDL no MariaDB), interromper imediatamente, revogar privilégios temporários, preservar logs e histórico parcial, e não executar restauração ou reaplicação automática sem decisão expressa do DBA.

---

## 6. Configurações de ambiente

- `.env.example` não sofreu alterações incompatíveis; os valores de `C:\Projetos\Fluxo\.env` (porta da API `3010`, frontend `5173`, `DB_TRANSPORT` conforme `.seaf-local.env` / política S07, armazenamento privado S04 e ClamAV) permanecem preservados.
- **Manter `MAIL_ENABLED=0`** até aprovação operacional específica de SMTP institucional.
- Não copiar arquivos `.artifacts/`, `.env` ou certificados de `Fluxo-HML` para `C:\Projetos\Fluxo`.

---

## 7. Verificação obrigatória das credenciais expostas (pré-condição para `push`)

Antes de qualquer `git push` para o remoto público:

1. **Contenção já concluída:** `seaf_hml_ref_block02` (232 contas, 0 remanescentes), `seaf_gestao_hml_test` (232 contas, 209 sessões revogadas, 0 remanescentes) e `seaf_gestao_hml` (0 correspondências em 9 contas). As 7 suítes de integração em `backend/test/integration/` já foram corrigidas para gerar senhas aleatórias por execução.
2. **Verificação pendente obrigatória antes de push/integração:** executar sonda somente leitura na base real da instância **`3306`** (mediante autorização específica) para comprovar **0 correspondências** com as duas senhas históricas de fixture dos commits `090b203e`, `1013cc62` e `eebf2c73`. Se houver qualquer correspondência na `3306`, executar contenção/rotação autorizada antes de liberar o `push`.
3. **Varredura de segredos no diff:** confirmar zero credenciais, chaves JWT/AES, dumps SQL ou arquivos `.artifacts/` no índice Git antes do commit.

---

## 8. Estratégia de integração Git (somente após autorização)

1. Em `C:\Projetos\Fluxo-HML` (`homologacao`), organizar os commits locais de forma limpa (separando: contenção de segurança, correções funcionais/SDDs 08–10, executor S07 `B-1.2.1` e documentação de homologação), mantendo `.artifacts/` fora do versionamento.
2. Promover os 7 arquivos `migration.sql` validados (`20261203150000_task_links` + 6 do Bloco 02) para `backend/prisma/migrations/` na etapa de integração controlada (preservando os hashes exatos), mantendo `20261207120000_restore_audit_update_guard` fora de `migrations/`.
3. Em `C:\Projetos\Fluxo`, criar tag/branch de salvaguarda pré-integração (ex.: `backup/pre-bloco02-20261208`) sobre `dfd24ba` antes de qualquer merge.
4. Integrar via merge `--no-ff` (ou fast-forward autorizado) em `feature/kanban-refactor` (e posteriormente `main`, somente com autorização explícita).
5. Executar `git push` **somente** após confirmação da contenção de credenciais em todos os ambientes relevantes (incluindo a sonda na `3306`) e autorização expressa de Nathan.

---

## 9. Testes pós-integração em `C:\Projetos\Fluxo`

1. `npm.cmd ci` (ou verificação do `package-lock.json`), `npm.cmd run prisma:validate`, `npm.cmd run prisma:generate`.
2. Aplicação autorizada das 7 migrações incrementais na base alvo (14 → 21), seguida da validação estrutural (21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers, 0 órfãos, dados preservados, prova de auditoria append-only).
3. Suíte offline completa do backend (`npm.cmd run test:safe --workspace backend` — 700+ testes), suíte completa do frontend (`npm.cmd run test --workspace frontend` — 263+ testes), `npm.cmd run lint` (0 erros) e `npm.cmd run build`.
4. Smoke test conectado na base DEV atualizada (login, `/health`, `/health/ready`, Kanban, catálogo, deliberações, diligências, dashboard, links, anexos/ClamAV, sem e-mail real).

---

## 10. Critérios objetivos de aceitação da integração

- `git status` limpo em `C:\Projetos\Fluxo`, sem artefatos locais ou segredos versionados.
- 21 migrações concluídas sem rollback, 38 triggers intactos, 0 órfãos e 100% dos registros preexistentes preservados.
- 0 correspondências de senhas históricas de fixture na base `3306`.
- 100% dos testes offline (backend + frontend), Prisma Validate/Generate, lint (0 erros) e build aprovados.
- Serviços DEV operacionais com `/health` e `/health/ready` HTTP 200 e regressão funcional aprovada.
- As 5 divergências normativas e a atualização retroativa permanecem preservadas como pendências institucionais (sem publicação provisória como definitiva).

---

## 11. Plano de reversão

- **Código Git:** em caso de regressão crítica pós-merge, reverter imediatamente `C:\Projetos\Fluxo` para a tag/branch de salvaguarda `backup/pre-bloco02-20261208` (`dfd24ba`) via `git revert` (se já publicado) ou retorno de branch local (se ainda não publicado).
- **Banco de dados (`3306`):** parar o backend, preservar logs e estado observado para análise do DBA e, somente mediante autorização expressa de restauração, restaurar o backup pré-integração verificado por SHA-256 e reconferir 14 migrações, 45 tabelas, 38 triggers e contagem original de registros.

## Atualização após aprovação pessoal — 08/12/2026

O destino indicado é `C:\Projetos\Fluxo`. Esse checkout não existe nesta máquina. `C:\fluxo` está em `homologacao`, com alterações locais, e não foi adotado como substituto. A referência remota `feature/kanban-refactor` permanece em `dfd24ba03e1e6a9106488f1e3e193d33f6027e84`. Os estados e quantitativos dos capítulos anteriores são históricos.

A instância local 3306 contém um schema chamado `seaf_gestao_functional`, com MariaDB 10.11.16, server ID 1, TLS desabilitado, 33 tabelas, 19 triggers, 54 chaves estrangeiras e zero referências órfãs. O histórico tem oito migrações concluídas e um registro anterior revertido. Há 9 usuários, 15 tarefas e 111 eventos de auditoria. Ambos os triggers de bloqueio de alterações na auditoria estão presentes. Esses dados divergem da origem documentada, com 21 migrações, 60 tabelas e 18.338 linhas. A sonda local não reproduziu as correspondências históricas de credenciais nessa base homônima. A contenção no ambiente de origem permanece sem verificação nesta máquina.

Foi gerado backup de segurança exclusivamente da base local homônima, por loopback na configuração existente e com zero sessões no schema. Duas exportações de 217.514 bytes incluíram 33 tabelas e 19 triggers e produziram o mesmo SHA-256 `79f1ba546e54b8b688835074ae0679499e7ce12a3bb507077edc944efcfd25b2`. Os arquivos estão fora do Git e sob ACL local em `.artifacts/original-3306-preflight`. Este backup serve para a instância inspecionada.

### Execução na máquina de origem

1. Identificar o checkout real, confirmar branch, HEAD, alterações locais e a ancestralidade de `feature/kanban-refactor`. Registrar uma referência de recuperação antes de integrar o código e preservar a configuração e o armazenamento existentes. Usar a referência homologada publicada em `origin/homologacao`; a `main` fica fora da integração.
2. Confirmar a identidade do servidor e a cadeia de migrações com os checksums registrados. Inventariar triggers, linhas e órfãos. Verificar as credenciais históricas em memória e os sete arquivos físicos na origem. Se a base não estiver no prefixo íntegro de 21 migrações, preparar um plano separado para os itens faltantes e reconciliar o histórico antes de qualificar M22.
3. Gerar dois backups quiescentes da base real, verificar SHA-256 e qualificá-los para recuperação isolada. Em falha parcial, preservar logs e estado, revogar os grants temporários e usar os backups somente mediante decisão do responsável. Manter o armazenamento original.
4. Reaproveitar os modos Diagnosticar, Aplicar e Verificar do executor S07 em uma revisão específica qualificada contra uma cópia isolada da origem. O executor homologado `M22-3307-1.0.3` protege a porta, o diretório, o server ID e os schemas de HML. O plano deve vincular a identidade real e o TLS estrito, os hashes da baseline e dos triggers, a CA, o backup, o novo executor e os grants mínimos. Bloquear a conta DDL e restaurar os grants residuais ao término.
5. Vincular a M22 `20261207150000_universal_diligence_rule_sets` ao SQL homologado SHA-256 `b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0`. O manifesto HML SHA-256 `ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b` serve como referência de comparação. O executor e manifesto específicos da origem ainda dependem dessa qualificação. Preservar os arquivos das migrações já aplicadas. Solicitar aceite S07 do destino antes do DDL.
6. Após o DDL autorizado, comparar dados preexistentes, validar 22 migrações e auditoria append-only, rodar as suítes offline e conectadas em base isolada e validar TLS, ClamAV, quatro perfis e os fluxos no Chrome.
