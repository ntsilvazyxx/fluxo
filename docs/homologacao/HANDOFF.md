# FLUXO — Bloco 01

## Retomada em 03/12/2026

Trabalho em `C:\Projetos\Fluxo-HML`, branch `homologacao`. O SDD-HML-00 está encerrado conforme orientação de Nathan. O diff anterior permanece como ponto de partida.

Ordem de entrega: anexos (SDD-HML-02), carga ativa (SDD-HML-03), links (SDD-HML-01) e migração incremental. As execuções em `seaf_gestao_hml_test` e `seaf_gestao_hml` aguardam autorizações distintas. Instância autorizada para as etapas futuras: `127.0.0.1:3307`, Server ID `330700`.

## Andamento

- SDD-HML-02: o frontend consulta o limite autorizado pela API de anexos. Foram adicionados metadados, indicação de verificação, visualização de imagens verificadas, remoção conforme autorização e contagem no Kanban. A publicação continua usando staging e a infraestrutura de armazenamento privado existente.
- SDD-HML-03: consulta oficial de responsáveis elegíveis e contagem por ciclo atual. Alerta não bloqueante a partir de seis atribuições ativas. Evento de outbox para os gestores ativos da equipe, apenas por notificação interna.
- SDD-HML-01: modelo Prisma `TaskLink`, DDL independente, criação e CRUD com auditoria, autorização e bloqueio em ciclo fechado. A URL é aberta pelo navegador em nova aba. Contagem no Kanban. O formulário só habilita links quando a tabela estiver disponível.
- B-1.1.0: plano offline validou as 14 migrações iniciais e identificou uma pendência de uma instrução. Guard de prefixo concluído, grants, evidência de teste, assinatura estrutural e referências por banco implementados.

## Arquivos

- Backend: `backend/prisma/schema.prisma`, `backend/prisma/hml-pending/20261203150000_task_links/migration.sql`, módulos `tasks`, `attachments` e `outbox`.
- Frontend: `TaskCreateModal.tsx`, `TaskDetailModal.tsx`, `TaskDetailShared.tsx`, `TaskDetailPage.tsx`, `TaskLinksPanel.tsx` e `task-ui.tsx`.
- Migração: `scripts/Invoke-HmlMigration.ps1`, `scripts/hml-incremental-plan.mjs`, `scripts/hml-migration-incremental.mjs`, `scripts/hml-migration-manifest-B-1.1.0.json` e `backend/src/infrastructure/database/hml-schema-versioned.js`. As entradas HML de backend, seed, bootstrap e integração usam o guard estrutural versionado.
- Testes: `backend/test/tasks/block01.test.js`, `backend/test/security/hml-incremental.test.mjs`, `backend/test/integration/tasks.test.js` e fixtures do frontend ajustadas para os contratos novos.

## Contratos e resultados de verificação

| Interface | Contrato |
| --- | --- |
| `GET /api/v1/task-uploads/config` | Limite técnico de anexos em bytes |
| `GET /api/v1/tasks/eligible-assignees?teamId=…` | Responsáveis ativos e elegíveis com `activeCount` e `overloaded` |
| `GET /api/v1/tasks/link-capability` | Disponibilidade da tabela de links |
| `GET/POST /api/v1/tasks/:id/links` e `PATCH/DELETE /api/v1/tasks/:id/links/:linkId` | Lista e CRUD com idempotência nas escritas |
| `POST /api/v1/tasks` | Criação com lista opcional `links` e IDs de anexos em staging |
| Listagens de tarefas | `attachmentCount` e `linkCount` |

- Backend offline: 671 testes passaram. Frontend: 261 testes passaram.
- Prisma Validate, Prisma Generate e build concluídos. ESLint sem erros, com sete avisos no frontend.
- Os testes offline da B-1.1.0 cobrem o prefixo, falha controlada simulada, lock, aprovação, concessões e execução de apenas uma instrução. Os testes conectados novos estão preparados. A execução com MariaDB real aguarda aprovação.
- Capturas de 1440 px e 390 px em `.artifacts/block01-visual/`, feitas com respostas interceptadas do frontend HML. O limite, a contagem e o link exibidos são de fixtures. A validação visual conectada e o scanner real deste bloco aguardam a próxima fase. A prévia integrada cobre imagens JPEG, PNG e WebP verificadas. PDF, DOC e DOCX continuam disponíveis para download autorizado.

## Migração, bloqueio e próximo passo

A B-1.1.0 foi qualificada em `seaf_hml_ref_block01` na 3307, Server ID 330700. Nathan autorizou exclusivamente essa qualificação. Janela registrada de 03/12/2026 às 17:51:35.2002243 UTC a 04/12/2026 às 01:51:35.2002243 UTC. Resultado verificado: 15 migrações, 46 tabelas, 86 FKs, 38 triggers, zero órfãos e 7.994 linhas preservadas. Assinatura final `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`.



O ensaio recuperou o estado de 14 migrações depois de uma falha controlada e aplicou somente o incremento no lote final. A conta temporária foi revogada e removida. Os dois bancos HML permaneceram iguais nas verificações por leitura. A instância 3306 e o projeto original ficaram fora da execução. Dezesseis testes locais focados passaram.



### 04/12/2026 — Aplicação no teste

Nathan concedeu os aceites técnico e operacional na mensagem “FLUXO — Aceite técnico e operacional da B-1.1.0”, anexo `7a52d7a5-6cbf-4d02-b82a-b1e9dd432345`. A aplicação ocorreu em `seaf_gestao_hml_test` na janela UTC de `2026-12-04T12:10:15.1496960Z` a `2026-12-04T20:10:15.1496960Z`. Passaram o diagnóstico de 14 migrações, a execução da única instrução incremental e a verificação de 15 migrações. As 8.002 linhas preexistentes e o prefixo de histórico foram preservados. Os grants temporários foram revogados, os grants originais da conta definidora foram restaurados e a conta voltou ao estado bloqueado.

A campanha final passou nos **112 testes reais de 13 suítes**, sem falhas ou casos ignorados. A checagem posterior confirmou 86 chaves estrangeiras, zero órfãos e estrutura, histórico e dados inalterados no banco principal.

Backend offline com 671 testes aprovados. Frontend com 262. Regressão focada com 16. Prisma Validate, Prisma Generate e build passaram. ESLint sem erros, com sete avisos.

### 04/12/2026 — Bloco 01 concluído

Nathan aceitou os resultados e autorizou a aplicação no principal. A janela registrada foi `2026-12-04T12:34:10.1591824Z` a `2026-12-04T20:34:10.1591824Z`. O diagnóstico, a aplicação da única instrução, a verificação estrutural e a revogação dos grants foram concluídos. A referência versionada de `seaf_gestao_hml` registra 15 migrações com assinatura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`.

SDD-HML-01 (links), SDD-HML-02 (anexos) e SDD-HML-03 (carga ativa) concluídos após homologação funcional e visual conectada no principal. Dados fictícios da equipe Bloco 01 e das tarefas #16 e #17 demonstram os fluxos. As capturas em `.artifacts/block01-visual-real/` incluem desktop e mobile, com registros de auditoria, permissões, deduplicação e integridade.

Frontend em `http://localhost:5174/login`, backend em `http://localhost:3011/api/v1` e MariaDB em `127.0.0.1:3307`. Health e readiness responderam 200. Após os ajustes de apresentação, 263 testes de frontend passaram, o build foi aprovado e o ESLint registrou zero erros e sete avisos. A campanha conectada do teste permaneceu em 112 de 112.

Para o próximo bloco, usar `C:\Projetos\Fluxo-HML`, branch `homologacao`, e o catálogo B-1.1.0 com 15 migrações em ambos os bancos. Os artefatos ficam no worktree e no diretório local de evidências. A [decisão técnica e operacional](./APROVACAO-BLOCO-01.md) e o [relatório de validação](./VALIDATION-REPORT.md) registram o ponto de partida. Nenhum commit, push ou merge realizado.

## Bloco 02 — implementação em andamento

A linha de base operacional continua no Bloco 01, com 15 migrações em cada banco HML. As quatro migrações candidatas do Bloco 02 estão em `backend/prisma/hml-candidates/`, fora da pasta do executor homologado. O manifesto operacional ficou intacto. Nenhuma migração candidata foi aplicada.

- **SDD-HML-04:** `backend/src/modules/deliberations/`, `TaskDeliberationsPanel.tsx` e `PendingDeliberationsPage.tsx`. Encaminhamento com anexo, decisão fundamentada, complementação, histórico e outbox interno implementados; falta homologar os cenários conectados. A decisão preserva status, prazo e versão operacional do ciclo.
- **SDD-HML-05:** `backend/src/modules/process-catalog/`, `ProcessCatalogPage.tsx` e `TaskProcessFields.tsx`. Catálogo relacional, rascunhos, aprovações fictícias e vínculo da versão à tarefa. Permanecem pendentes as regras oficiais, o procedimento excepcional de atualização retroativa e o registro do marco de envio pelo analista.
- **SDD-HML-06:** `backend/src/modules/diligences/`, `TaskDiligencesPanel.tsx` e `DiligencesPage.tsx`. Rascunho, envio, recebimento, resposta, fechamento e cancelamento, eventos, anexos, caixa do destinatário e acompanhamento. Pendentes acompanhamento programado de vencimentos, escalonamento e mais filtros na UI.
- **SDD-HML-07:** `backend/src/modules/deadline/administrative-clock.js`. Calendário versionado, saldo administrativo e vigência independentes, suspensão por diligência e retomada implementados no código. Pendentes afastamentos, redistribuição excepcional, prorrogação administrativa, registro de manifestação e integração com as pausas operacionais da devolução.

Ajustes transversais em `backend/prisma/schema.prisma`, `backend/src/routes/index.js`, serviços de tarefas, tempo, notificações e anexos, navegação, modal de criação e detalhes de tarefa. A correção do frontend usa instante fixado na montagem para calcular a apresentação da vigência. Os testes offline incluem transições, competência por perfil, histórico da deliberação, saldo de 11 dias e soma sem duplicar suspensões sobrepostas.

O [inventário do Bloco 02](./BLOCO-02.md) registra os endpoints, os hashes das migrações e as cinco divergências da minuta ainda sem validação institucional. Próximo passo exato: completar as operações administrativas e os testes pendentes; integrar o manifesto candidato à próxima versão do executor sem alterar o catálogo ativo; consolidar e solicitar autorização de qualificação em schema descartável. Testes e aplicação conectados requerem os aceites específicos previstos no pedido.

Os listeners HML do Bloco 01 em 3011, 5174 e 3307 foram observados durante a implementação. Nenhum serviço foi reiniciado para implantar o Bloco 02. O projeto original, a porta 3306 e as migrações anteriores permaneceram fora do escopo das alterações.

### Checkpoint — 04/12/2026

- **SDD atual:** HML-07, com lacunas reais dos SDD-HML-04, 05 e 06 preservadas para homologação.
- **Concluído nesta etapa:** integração offline dos afastamentos, retorno efetivo, redistribuição excepcional autorizada e registro de manifestação de vigência; prorrogações passam a respeitar limite e adicional parametrizados quando houver vínculo processual.
- **Arquivos principais:** `backend/src/modules/deadline/leave.policy.js`, `leave.routes.js`, `manifestation.routes.js`, `TaskAdministrativeOperationsPanel.tsx`, migrações candidatas `20261204134000_administrative_leaves` e `20261204135000_task_administrative_manifestations`.
- **Migrações candidatas:** seis lote aditivo, todas fora do executor aplicado; nenhum banco recebeu DDL.
- **Manifesto candidato:** `scripts/hml-migration-manifest-BLOCO02-candidate.json`, SHA-256 `1154bb0bf5a54d03814a2864cd0abbe65d14f4c69ab408bb5e0f0439cb42a384`.
- **Validações realizadas:** Prisma Validate/Generate e 12 testes focados do relógio, diligências, deliberações e lote candidato passaram. Prorrogação, redistribuição e manifestação ainda dependem de testes de serviço/UI mais completos.
- **Frontend:** build aprovado; 263 testes Vitest aprovados; ESLint sem erros e sete avisos preexistentes/fast-refresh.
- **Estado dos bancos:** 15 migrações na referência do Bloco 01; candidatos não aplicados em `seaf_gestao_hml_test` e `seaf_gestao_hml`; porta 3306 e projeto original preservados.
- **Bloqueadores:** migração conectada não autorizada; divergências normativas continuam pendentes; aplicação, testes MariaDB e homologação visual aguardam autorização específica.

### Qualificação estrutural conectada autorizada — 04/12/2026

- **Destino exclusivo:** `seaf_hml_ref_block02` na instância `127.0.0.1:3307`, Server ID `330700`.
- **Banco permanente principal:** não alterado.
- **Banco permanente de testes:** não alterado.
- **Projeto original:** não alterado.
- **Docker:** não utilizado.
- **Manifesto específico:** `scripts/hml-migration-manifest-BLOCO02-executor.json`.
- **SHA-256 do manifesto:** `91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5`.
- **Aprovação:** `tls-staging/bloco02-qualificacao-autorizacao.json`, ticket `BLOCO02-QUALIFICACAO-20261204`.
- **Resultado:** seis migrações aplicadas em uma única execução aditiva no schema descartável.
- **Baseline:** 46 tabelas, 86 FKs, 222 constraints, 190 índices, 38 triggers e 15 migrações.
- **Final descartável:** 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers e 21 migrações.
- **Preservação:** 14.344 linhas preexistentes preservadas; hash dos dados preexistentes `cb6c3ad16bd43a8a88edea7a8439b65edaf4ee1cfcd2fdd9e67d5d48f275b30c`.
- **Estrutura final:** `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`.
- **Triggers:** assinatura `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`, sem alteração.
- **Backup descartável:** SHA-256 `c343e8af884fc4982ca28318c592013f909ec8721ab1ace5eb8448d888eae8f3`.
- **Conta temporária:** revogada e removida após a aplicação.
- **Testes conectados sintéticos:** 14 tabelas presentes, catálogo, vínculo processual, deliberação, diligência, afastamento/retorno, manifestação, rollback atômico, lock, ausência de órfãos e preservação dos bancos permanentes aprovados.

Pendências adicionais:

- HML-05: confirmar o processo administrativo de publicação normativa e atualização retroativa.
- HML-06: confirmar agendamento, escalonamento e filtros finais.
- HML-07: integrar devolução sobreposta às suspensões sem recontar período paralelo.

Nenhum banco permanente recebeu migração nesta etapa.

### Execução efetiva da próxima etapa — 04/12/2026

#### Ambiente efetivamente usado

- Backend temporário em `http://127.0.0.1:3011/api/v1`.
- Frontend temporário em `http://localhost:5174`.
- Banco exclusivo: `seaf_hml_ref_block02`.
- MariaDB exclusivo: `127.0.0.1:3307`, Server ID `330700`.
- Transporte: TLS com CA local.
- Conta temporária exclusiva do schema descartável: `seaf_hml_ref_app@127.0.0.1`.
- Nenhuma alteração foi feita na porta 3306, no projeto original ou nos bancos permanentes.

#### Novos avanços funcionais

- Conexões auxiliares dos scripts de qualificação e validação funcional foram encerradas explicitamente.
- Backend temporário iniciou e respondeu readiness HTTP 200 usando somente `seaf_hml_ref_block02`.
- Login real HTTP realizado para os quatro perfis fictícios.
- `/auth/me`, Kanban, catálogo, deliberações, diligências e painéis administrativos foram exercitados pelas rotas reais.
- Secretário criou categoria sintética pela API.
- Gestor teve a criação de categoria negada.
- Técnico recebeu a visão pessoal do Kanban, sem virar gestor.
- Afastamento sintético foi criado pela API.
- Manifestação e diligência sem vínculo processual foram negadas corretamente.
- Devolução aprovada, diligência e afastamento agora compõem o conjunto de suspensões administrativas sobrepostas no cálculo administrativo.
- O worker do outbox passou a gerar lembrete/escalonamento para diligências intermediárias vencidas e para a última diligência vencida.
- HML-05 ganhou ação técnica de aprovação normativa, separada da aprovação fictícia da HML. Os valores normativos continuam bloqueados.
- Homologação visual Playwright executada com Chrome instalado:
  - quatro perfis em desktop;
  - Secretário em processos, diligências e deliberações;
  - Gestor no detalhe administrativo;
  - Mobile 390 px sem overflow horizontal.

#### Evidências

- API: `.artifacts/hml-mariadb/tls-staging/bloco02-api-homologacao.json`
- Homologação visual: `.artifacts/hml-mariadb/block02-visual/`
- Resultado estrutural: `.artifacts/hml-mariadb/tls-staging/bloco02-qualificacao-resultado.json`
- Resultado funcional: `.artifacts/hml-mariadb/tls-staging/bloco02-funcional-conectado.json`

#### Correções desta etapa

- Encoding e escape corrigidos nos scripts de qualificação.
- Conexões auxiliares agora são encerradas no `finally`.
- Definidores dos triggers foram ajustados somente no schema descartável para a conta temporária.
- Bateria HTTP passou a usar Bearer e o hostname autorizado `localhost:5174`.
- Script visual passou a usar o Chrome instalado.
- O limite de login foi elevado somente em memória no backend temporário para permitir a bateria.

#### Resultados da regressão

- Backend: 685 testes aprovados, 0 falhas.
- Frontend: 263 testes aprovados.
- Prisma Validate e Generate: aprovados.
- Frontend build: aprovado.
- ESLint frontend: zero erros e sete avisos.
- `git diff --check`: aprovado.

#### Pendências reais restantes

- Aprovação institucional dos cinco valores normativos divergentes.
- Procedimento institucional de atualização retroativa de tarefas já vinculadas.
- Homologação visual permanente do catálogo, diligências e afastamentos no banco permanente.
- Aplicação posterior do lote nas bases permanentes mediante autorização específica.

### Consolidação completa — 04/12/2026

- Backend completo: Prisma Validate/Generate aprovados; suíte `test:safe` com **684 testes aprovados, 0 falhas**.
- Frontend completo: **263 testes aprovados** em 29 arquivos.
- Frontend build: aprovado.
- ESLint frontend: zero erros e sete avisos.
- Integridade do manifesto: candidato com seis migrações aditivas aprovado pelo teste do lote.
- Git diff check: aprovado.
- Nenhuma execução conectada foi realizada.
- Nenhum Dockerfile, Compose, container ou dependência Docker foi criado.
- Plano único conectado registrado em [BLOCO-02-HOMOLOGATION-PLAN.md](./BLOCO-02-HOMOLOGATION-PLAN.md).

### Consolidação de segurança e preparação permanente — 04/12/2026

- Chaves JWT e de criptografia temporárias foram substituídas por novos valores hexadecimais protegidos fora da árvore Git.
- Sessões sintéticas do schema descartável foram revogadas: 407 sessões, respeitando a constraint de revogação.
- O limite de login voltou a 10 tentativas conforme o valor original.
- Tentativas excessivas foram bloqueadas pela API com HTTP 429 durante o teste com o limite original.
- A conta `seaf_hml_ref_app@127.0.0.1` recebeu apenas `SELECT, INSERT, UPDATE, DELETE, TRIGGER` no schema descartável.
- Os 37 triggers presentes no clone foram definidos pela conta descartável e nenhum definidor externo permaneceu.
- Privilégios estruturais como `CREATE`, `ALTER`, `DROP`, `REFERENCES`, `GRANT OPTION`, `SUPER` e `FILE` não foram encontrados na conta descartável.
- Os processos temporários foram encerrados pelos PIDs exatos.
- A conta temporária foi revogada e removida do MariaDB.
- Os arquivos locais da senha temporária e das novas chaves de processo foram excluídos.
- `.env` permanece protegido por `.gitignore`; o arquivo não foi reutilizado como evidência de relatório.
- A chave de criptografia de processo substituída pode tornar ilegíveis somente dados de autenticação sellados com a chave antiga; os dados institucionais reais não foram alterados.
- Nenhum segredo novo foi registrado em commits, logs sanitizados ou relatórios.

Funcionalidades complementares comprovadas:

- Login real dos quatro perfis.
- Controle de tentativas excessivas.
- Aprovação fictícia futura sem publicar norma oficial.
- Criação de tarefa processual com vigência.
- Estruturação de afastamento, retorno, manifestação e diligência.

Limites comprovados nesta etapa:

- Parte da bateria de transições processuais avançadas encontrou 400/422 por validade/escopo e não foi considerada homologada por inferência.
- Redistribuição excepcional e prorrogação dentro/fora do limite possuem implementações ou testes unitários, mas ainda aguardam campanha conectada completa.
- Criação/conclusão completa de diligências, complementação/reencaminhamento e concorrência real exigem uma bateria específica após provisionamento final.
- Os cinco pontos normativos permanecem pendentes e não foram publicados.

Procedimento permanente preparado:

- [BLOCO02-PERMANENT-APPLICATION.md](./BLOCO02-PERMANENT-APPLICATION.md).
- Primeiro destino: `seaf_gestao_hml_test`, mediante aprovação específica.
- Segundo destino: `seaf_gestao_hml`, somente após aceite separado do banco de testes.
- Nenhuma migração permanente foi aplicada.

Validação final:

- Backend: 685 testes aprovados.
- Frontend: 263 testes aprovados.
- Build: aprovado.
- ESLint: zero erros e sete avisos.
- Prisma: aprovado.

### Exportacao para outra maquina — 04/12/2026

- Backup: `C:\Projetos\Fluxo-Transferencia\seaf_hml_ref_block02.sql`
- Tamanho: 7.831.732 bytes.
- SHA-256: `51e661529cf5bcad6cb3d6b1ece99b7de6c5d95c7b62318ade9021a138efee66`
- Utilitario: `C:\xampp\mysql\bin\mariadb-dump.exe`.
- Inventario: 60 tabelas, 344 índices, 279 constraints, 119 FKs, 37 triggers, 21 migrações.
- Charset: `utf8mb4`; collation `utf8mb4_unicode_ci`.
- Rotinas: nenhuma.
- Eventos: nenhum.
- Definidor dos triggers: `root@127.0.0.1`.
- Estrutura exportada: apenas dados sintéticos conhecidos; nenhum e-mail institucional real ou chave privada foi encontrado no dump.
- Divergencia documentada: 37 triggers no schema exportado, enquanto referências anteriores informaram 38.
- Nenhuma conta temporária de runtime foi incluída no dump.
- Nenhuma restauração foi executada nesta etapa; o arquivo aguarda schema descartável na outra maquina ou autorização S07 posterior.

### Campanha independente de resolução — 04/12/2026

- A causa dos avisos de chave duplicada no Kanban foi investigada; a frontend já deduplica por ID e agora usa chave composta por status e tarefa.
- Foram preparados cenários independentes para HML-04, HML-05, HML-06 e HML-07.
- HML-05 aprovado: Secretário criou categoria via API; Gestor recebeu HTTP 403.
- Cenários HML-04, HML-06 e HML-07 iniciaram com ausência inicial de tarefa em andamento.
- Foi corrigida a criação de fixture em estado em andamento com atribuição ao Técnico fictício.
- A inspeção de payload mostrou que criação/detalhe usam `data.task`; o script dependente foi corrigido.
- Os 37 triggers do clone foram verificados e seus definidores foram migrados de `seaf_hml_ref_app` para `root@127.0.0.1`.
- A conta temporária v2 foi criada somente com DML no schema descartável e depois removida.
- Nenhum serviço temporário permaneceu ativo ao fim da rodada.
- Arquivos protegidos de credenciais temporárias das contas v1 e v2 foram removidos.

Situação não encerrada:

- Deliberação, complementação, reencaminhamento e anexos exigem nova campanha independente após a fixture em andamento.
- Limite sequencial das diligências 1/2/3 e bloqueio da quarta ainda não foram comprovados em campanha completa.
- Redistribuição excepcional, prorrogação dentro/acima do limite e sobreposição real ainda aguardam cenários separados.
- Os 400/422 observados em tentativas anteriores não são classificados como homologação aprovada.
- Os cinco pontos normativos permanecem bloqueados institucionalmente.

### Transferência do checkpoint — 04/12/2026

O [guia de transferência](../../TRANSFERENCIA.md) reúne instalação, configuração HML, restauração pelo HeidiSQL e a sequência de continuidade. O dump externo de `seaf_hml_ref_block02` foi conferido por reexportação independente em TLS 1.3. O histórico ao vivo tem 21 migrações com checksums conferidos. O comparativo com o snapshot de 38 triggers identificou a ausência de `trg_audit_events_append_only_update` no clone atual, com 37. O ensaio autorizado de restauração permanece em aberto.

Validação atual com Prisma Validate/Generate, 685 testes offline do backend, 263 do frontend, build de produção e ESLint com zero erros e sete avisos no frontend. A campanha conectada avançada segue pendente. O próximo ensaio deve reconciliar o trigger de auditoria e começar com a fixture em andamento para completar HML-04, HML-06 e HML-07 no descartável. Os cinco pontos normativos e o procedimento retroativo aguardam decisão institucional.

O checkpoint `e7ca431623aba5e4f1bf411880d027c81262e9b0` foi encontrado no remoto público durante a execução. A auditoria confirmou que uma senha de fixture presente no histórico corresponde a 21 hashes do snapshot, com 14 contas ativas. A revisão final permanece local. Antes de habilitar o runtime restaurado, confirme a classificação dos dados, trate as credenciais de fixture e revogue as sessões por procedimento autorizado.
