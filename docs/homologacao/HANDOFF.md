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
- Inventário: 60 tabelas, 236 índices distintos (344 componentes de índices), 279 constraints, 119 FKs, 37 triggers e 21 migrações.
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

### Retomada na máquina original — 07/12/2026

A [evidência de retomada](./BLOCO02-RETOMADA-20261207.md) registra o checkpoint, a contenção e a minuta de aceite S07. Após duas autorizações limitadas ao clone, 232 contas sintéticas vinculadas ao histórico foram rotacionadas. A verificação encontrou zero correspondências remanescentes nas suítes do clone. Em `seaf_gestao_hml_test`, a leitura encontrou 232 correspondências, 189 em contas ativas. Essa base aguarda autorização de contenção própria. A revisão permanece local, sem commit ou push.

No clone, a campanha conectada aprovou nove cenários e 88 verificações de HML-04 a HML-07. O defeito confirmado no relógio permitia que um afastamento de outra tarefa suspendesse a tarefa consultada. A correção restringe afastamentos à tarefa e devoluções ao seu ciclo corrente. A campanha retestou isolamento, sobreposição e retomada com saldo preservado. A conta temporária foi removida e as fixtures de acesso foram desativadas no encerramento.

Os seis checksums do lote conferem com o histórico do clone. A assinatura de tabelas, índices e constraints é a da qualificação anterior. O clone ainda aceita `UPDATE` na auditoria devido ao trigger ausente. A correção versionada foi preparada e testada offline, com aplicação pendente de qualificação autorizada. O próximo marco é obter aceite para o reparo do clone e para a contenção na base HML de testes, depois repetir a sonda de auditoria e reunir as evidências para a aprovação do lote em teste. Os cinco pontos normativos, o retroativo e a homologação permanente seguem pendentes.

### Contenção autorizada na base HML de testes — 07/12/2026

A autorização desta etapa cobriu exclusivamente fixtures comprovadas em `seaf_gestao_hml_test`, na 3307, Server ID 330700. A sessão negociou TLS 1.3. O inventário confirmou 232 correspondências e nenhuma de origem indeterminada. Foram rotacionadas 232 contas, preservando 189 ativas e 43 inativas. A operação registrou 232 eventos de auditoria, revogou 209 das 223 sessões associadas e confirmou que os sete tokens de recuperação já estavam consumidos. A leitura posterior encontrou zero correspondências com as senhas antigas, zero sessões relacionadas sem revogação e zero tokens relacionados sem consumo. O banco principal e a 3306 ficaram fora desta escrita. O histórico Git e o backup pré-contenção continuam protegidos pelas restrições da etapa.

### Preparação do reparo da auditoria e regressão direcionada — 07/12/2026

A [minuta S07 de auditoria](./BLOCO02-ACEITE-AUDITORIA-S07.md) vincula os hashes, o escopo, a conta definidora temporariamente habilitada, a recuperação e a prova de runtime. O executor da qualificação de tabelas é incompatível com o novo trigger. O executor separado valida offline a instrução original, os 21 registros esperados e o bloqueio sem aceite. A leitura em TLS 1.3 confirmou o mesmo modo SQL da baseline e 15 registros na base de testes. A janela, o backup pós-contenção e as referências oficiais de aceite técnico e operacional ainda devem ser formalizados. A prova conectada e o lote definitivo permanecem condicionados a esse aceite.

O runner de integração aceitou TLS estrito mantendo a validação de conta, schema, grants e identidade. Na base de 15 migrações, a regressão encontrou erro 500 ao solicitar prorrogação porque o cliente Prisma já continha o modelo de uma tabela do Bloco 02 ausente no banco. O código agora consulta a existência dessa tabela antes de usar as regras administrativas. Passaram novamente as suítes de solicitações, subtarefas, dashboard e tarefas/Kanban.

HML-08 manteve a confirmação de recebimento provada no clone e passou as verificações offline de e-mail simulado e recuperação, além da suíte conectada de e-mail e notificações. HML-09 corrigiu o consumidor que descartava os avisos de diligência vencida. A regressão comprova notificação interna sem duplicata e descarte de avisos desatualizados. HML-10 passou nas verificações de indicadores administrativos, dashboard, Kanban e permissões, com 48 testes de frontend focados. A homologação visual e integrada aguarda o lote autorizado no banco de testes.

As sete suítes que consumiam as credenciais anteriores passaram em 67 testes conectados, sem falhas ou ignorados nos resultados finais por suíte. Na suíte de imagens, a repetição foi precedida pela liberação de seis reservas expiradas da execução interrompida, com ausência dos arquivos físicos confirmada. A repetição passou com ClamAV ativo, inclusive no teste de 11 uploads concorrentes. A sonda posterior às campanhas continuou com zero correspondências. A evidência agregada ficou em `.artifacts/hml-mariadb/tls-staging/bloco02-contencao-test-20261207.json`, SHA-256 `47e4c72ed1f8e62d65adde7d3a83e9e53c581b3c77de0760c5e86710feb200b7`. Passaram também 694 testes offline do backend e `git diff --check`. O ESLint registrou zero erros e sete avisos. A revisão ficou local.

### Aceite consolidado e backup pós-contenção — 07/12/2026

Nathan declarou as responsabilidades de DBA e de operação como DBA e Desenvolvedor, com autoridade sobre o projeto e a HML. O [aceite consolidado](./BLOCO02-ACEITE-AUDITORIA-S07.md) foi submetido à confirmação final para restaurar apenas `trg_audit_events_append_only_update` em `seaf_hml_ref_block02`. A minuta protegida está com status pendente. A janela UTC começa no instante da confirmação e termina oito horas depois. O arquivo de aceite executável e as contas temporárias ainda não foram criados.

O backup pós-contenção foi gerado em `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-pre-reparo.sql`, SHA-256 `97e07867f64e925f6ee59523f13692e3db2a12695cab8481b88829bb6e639270`, com 8.667.621 bytes. Duas exportações independentes em TLS 1.3 tiveram o mesmo SHA-256. A inspeção verificou os hashes das 21 migrações, 37 triggers, 60 tabelas e 2.767 eventos de auditoria. A recuperação conectada permanece por ensaiar em escopo autorizado. O próximo passo é registrar a confirmação final, verificar a quiescência e provisionar as contas temporárias TLS da correção e da prova.

Nos SDDs 08 a 10, passaram 20 testes offline focados. O agendador de diligências agora reconhece a criação do mesmo aviso por outro worker e continua a rodada, com regressão para a colisão seguida da entrega do próximo aviso. O prazo-alvo permanece 08/12/2026, condicionado ao aceite e à prova da auditoria.

### Continuidade no Antigravity e conferência independente do aceite S07 — 07/12/2026

- **Contexto recuperado:** `C:\Projetos\Fluxo-HML`, branch `homologacao` (`HEAD 17b0b25`, 1 commit à frente de `origin/homologacao`), alterações locais do Codex preservadas integralmente; `C:\Projetos\Fluxo` e porta `3306` intocados.
- **Serviços observados:** `Get-HmlHealth.ps1` confirmou MariaDB `127.0.0.1:3307`, backend `3011` (HTTP 200) e frontend `5174` (HTTP 200). As cinco conexões ativas no MariaDB apontam exclusivamente para `seaf_gestao_hml`; zero sessões no clone `seaf_hml_ref_block02`.
- **Conferência independente S07 (somente leitura via TLS 1.3 / `TLS_AES_256_GCM_SHA384`):**
  - CA PEM: SHA-256 `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`.
  - Instância: `127.0.0.1:3307`, `server_id=330700`, `10.11.16-MariaDB`, `log_bin=0`, `datadir=C:\Projetos\Fluxo-HML\.artifacts\hml-mariadb\data\`, `sql_mode=IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION`.
  - Backup pós-contenção: `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-pre-reparo.sql` (8.667.621 bytes, ACL restrita a `SYSTEM`, `Administradores` e `AGRICULTURA\nathansilva`), SHA-256 `97e07867f64e925f6ee59523f13692e3db2a12695cab8481b88829bb6e639270` confirmado contra `.sql.sha256` e estrutura SQL (60 tabelas, 37 triggers, 21 migrações, `-- Dump completed`).
  - Executor `scripts/hml-audit-repair.mjs` (`58c83d0a69f475d1278e549906cdf7bfa751c929b786c1b554bffc1fca2319f8`), migração `20261207120000_restore_audit_update_guard` (`0d8524e6a9a5043d5d535f88f63fdb8dec6a5bb4ce6cbbd594cd86ebc394da2c`), conjunto vinculado (`028b7980a44895ff59b49da2ed58cadf975bc05aacf9f37051c5f0b1321a6755`) e manifesto Bloco 02 (`91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5`) confirmados via `Get-FileHash` e `node scripts/hml-audit-repair.mjs Planejar`.
  - Estado ao vivo do clone `seaf_hml_ref_block02`: 21 migrações concluídas, estrutura `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`, 37 triggers (digest `5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f`, todos `DEFINER=root@127.0.0.1`), `trg_audit_events_append_only_update` ausente, `trg_audit_events_append_only_delete` presente, `audit_events` com 2.767 linhas e digest `14610981f1f3111134efc12b0ad6b3c4aeda1920412dedba32da350faa69cfd3`, nenhuma conta temporária existente.
  - Bases permanentes `seaf_gestao_hml_test` e `seaf_gestao_hml` inalteradas: 15 migrações, estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`, 38 triggers (digest `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`), ambos os triggers de auditoria presentes.
- **Validações offline atuais:** backend `test:safe` com 695/695 aprovados (133 suítes); frontend completo com 263/263 aprovados (29 arquivos); ESLint com 0 erros e 7 avisos; `git diff --check` aprovado.
- **Bloqueador atual:** aguarda confirmação formal final de Nathan para abrir a janela UTC de 8 horas, emitir `bloco02-auditoria-aprovacao.json`, provisionar as contas temporárias TLS, executar `Aplicar` e `Verificar` em `seaf_hml_ref_block02` e revogar/remover os privilégios temporários.
- **Próximo passo exato:** mediante confirmação formal de Nathan, registrar o aceite com janela UTC (`from` / `until`), executar o reparo e a prova funcional completa de auditoria no clone e seguir para a qualificação do lote de 6 migrações para `seaf_gestao_hml_test`.

### Reparo S07 de auditoria concluído e qualificação permanente do Bloco 02 — 07/12/2026

- **Aceite e execução S07 no clone (`BLOCO02-AUDITORIA-20261207`):**
  - Autorização formal registrada por Nathan em `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-aprovacao.json` (UTF-8, ACL restrita, SHA-256 `ad47cc1651d1d1d990194209564363020fee131e53a4e4089c8c46077fdf066c`), janela UTC `2026-12-07T13:23:19.185Z` a `2026-12-07T21:23:19.185Z`.
  - Recusa de conexões sem TLS comprovada para `seaf_hml_audit_definer@127.0.0.1` e `seaf_hml_ref_app_v2@127.0.0.1` (`ER_ACCESS_DENIED_ERROR`, errno `1045`, `SQLSTATE 28000`).
  - `node scripts/hml-audit-repair.mjs Aplicar` concluído (código 0): migração `20261207120000_restore_audit_update_guard` registrada (21 → 22), estrutura preservada (`64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`), triggers passaram a 38 (`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`), `trg_audit_events_append_only_update` com `DEFINER=seaf_hml_audit_definer@127.0.0.1` e demais 37 triggers preservados.
  - Restrição do definidor comprovada: grants temporários revogados, mantido apenas `GRANT TRIGGER ON seaf_hml_ref_block02.audit_events`, conta bloqueada com `ACCOUNT LOCK` e tentativa de login TLS rejeitada (`ER_ACCOUNT_HAS_BEEN_LOCKED`).
  - Prova funcional (`node scripts/hml-audit-repair.mjs Verificar`, código 0): `{"insertAccepted":true,"updateBlocked":true,"deleteBlocked":true,"rollbackVerified":true}` (`SQLSTATE 45000`, `Audit events are append-only`). `audit_events` preservado integralmente (2.767 linhas, SHA-256 `14610981f1f3111134efc12b0ad6b3c4aeda1920412dedba32da350faa69cfd3`).
  - Conta de prova `seaf_hml_ref_app_v2@127.0.0.1` revogada e removida (`DROP USER`). Journals arquivados em `.artifacts/hml-mariadb/logs/audit-repair-BLOCO02-AUDITORIA-20261207-9a290fec-2724-4897-8e91-e578678b0804.jsonl` e `audit-repair-BLOCO02-AUDITORIA-20261207-c83ebd26-346e-492f-ba0c-d5eed9fde14e.jsonl`.
  - Bases permanentes `seaf_gestao_hml_test` e `seaf_gestao_hml` confirmadas inalteradas (15 migrações, 38 triggers).
- **Qualificação das 6 migrações do Bloco 02 para aplicação permanente (`B-1.2.0`):**
  - Criado o executor permanente [scripts/hml-migration-block02.mjs](../../scripts/hml-migration-block02.mjs) (SHA-256 `b72b0714680218d9aabb90c832f2419fce69a495dda0c2dfa3d43e2551dfee85`, `routineSha256` `d46b9dc0ffc0598309cd4149f39822fab368fedc9af702d573c59401d8076ce2`), vinculado ao manifesto `scripts/hml-migration-manifest-BLOCO02-executor.json` (`91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5`), preservando as 15 migrações da `B-1.1.0` e excluindo explicitamente `20261207120000_restore_audit_update_guard`.
  - Estendido [backend/src/infrastructure/database/hml-schema-versioned.js](../../backend/src/infrastructure/database/hml-schema-versioned.js) para suportar independentemente por banco tanto `B-1.1.0` (15 migrações) quanto `BLOCO02-20261204` (21 migrações).
  - Adicionada suíte offline [backend/test/security/hml-migration-block02.test.mjs](../../backend/test/security/hml-migration-block02.test.mjs) (5 testes aprovados; 17/17 na bateria de segurança de migrações).
  - Inventário e backup pré-migração de `seaf_gestao_hml_test` verificados em TLS 1.3: 15 migrações, 46 tabelas, 86 FKs, 222 constraints, 190 índices, 38 triggers (`DEFINER=seaf_hml_ddl_test@127.0.0.1`, incluindo `UPDATE` e `DELETE` de auditoria), 0 órfãos, 17.570 linhas (2.765 em `audit_events`), 0 sessões ativas. Backup `.artifacts/hml-mariadb/tls-staging/bloco02-test-pre-migracao.sql` (7.894.055 bytes, dupla exportação TLS 1.3 idêntica, ACL restrita, SHA-256 `7352a568ca4cbbbbbb8dbbe4ef45f4d90718feb81e7488f5543ca6a764155147`).
  - Aceite consolidado para `seaf_gestao_hml_test` registrado em [BLOCO02-ACEITE-TESTE-S07.md](./BLOCO02-ACEITE-TESTE-S07.md).
- **Validações atuais:** backend `test:safe` **700/700 aprovados** (133 suítes); frontend completo **263/263 aprovados**; `git diff --check` aprovado.
- **Bloqueador atual:** aguarda confirmação formal de Nathan para aplicar o lote `B-1.2.0` (6 migrações, 15 → 21) exclusivamente em `seaf_gestao_hml_test` (`BLOCO02-TESTE-20261207`).
- **Próximo passo exato:** mediante aceite formal do lote de testes, aplicar `B-1.2.0` em `seaf_gestao_hml_test`, restaurar grants residuais e `ACCOUNT LOCK`, atualizar referência estrutural do banco de testes, executar testes conectados, validar auditoria/integridade e preparar aceite separado para `seaf_gestao_hml` (e avançar nos SDDs 08 a 10). Prazo-alvo mantido em 08/12/2026.

### Interrupção controlada S07 (`B-1.2.0`) e revisão `B-1.2.1` — 07/12/2026

- **Bloqueador real detectado em MariaDB 10.11.16:** após confirmação de `BLOCO02-TESTE-20261207`, durante o provisionamento temporário de `seaf_hml_ddl_test@127.0.0.1` (antes de qualquer DDL), os 14 `GRANT CREATE` em tabelas futuras foram aceitos, mas `GRANT REFERENCES ON seaf_gestao_hml_test.administrative_actions` retornou `ERROR 1146 (42S02): Table 'seaf_gestao_hml_test.administrative_actions' doesn't exist`.
- **Contenção imediata:** execução interrompida antes de qualquer DDL; arquivo temporário `bloco02-permanente-aprovacao.json` removido; os 18 grants residuais originais e `ACCOUNT LOCK` de `seaf_hml_ddl_test@127.0.0.1` restaurados e verificados; `seaf_gestao_hml_test` confirmado intocado (15 migrações, estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`, 17.570 linhas).
- **Correção offline (`B-1.2.1`):** [scripts/hml-migration-block02.mjs](../../scripts/hml-migration-block02.mjs) atualizado para `B-1.2.1` (`executorSha256` `326c9dba15d797600fb3af831d1799171f7d91ccfd295ab1ac58e9e8383a0497`, `routineSha256` `1d4673c7f94d13d45585452b7c984230c63225b7e13fec4650f0adb412e8ab66`), exigindo os 16 grants mínimos compatíveis com MariaDB 10.11.16 (`REFERENCES,SELECT,TRIGGER ON seaf\_gestao\_hml\_test.*`, `INSERT,UPDATE ON _prisma_migrations` e `CREATE` exclusivamente nas 14 novas tabelas). Manifestos, 6 SQLs, backup (`7352a568ca4cbbbbbb8dbbe4ef45f4d90718feb81e7488f5543ca6a764155147`) e assinaturas estruturais permanecem inalterados.
- **Bloqueador atual:** aguarda reconfirmação formal S07 de Nathan para os novos hashes `B-1.2.1` e conjunto de 16 grants (`BLOCO02-TESTE-20261207-R1`) em [BLOCO02-ACEITE-TESTE-S07.md](./BLOCO02-ACEITE-TESTE-S07.md).
- **Próximo passo exato:** mediante reconfirmação de `B-1.2.1`, executar `Diagnosticar → Aplicar → Verificar` em `seaf_gestao_hml_test`, validar os 10 critérios pós-aplicação, rodar a campanha conectada dos SDDs 00 a 10 e preparar o aceite separado de `seaf_gestao_hml`. Prazo-alvo mantido em 08/12/2026.

### Aplicação autorizada do Bloco 02 (`B-1.2.1`) em `seaf_gestao_hml_test` — 07/12/2026

- **Aceite formal:** ticket `BLOCO02-TESTE-20261207-R1`, arquivo `.artifacts/hml-mariadb/tls-staging/bloco02-permanente-aprovacao.json` (SHA-256 `6dca590481cceba1864992fe2e84dd95524cce637326f8b2ccd06385c3d6939e`), janela UTC `2026-12-07T13:39:29.376Z` a `2026-12-07T21:39:29.376Z`.
- **Isolamento de grants comprovado antes do DDL:** `seaf_hml_ddl_test@127.0.0.1` enxergou apenas `information_schema` e `seaf_gestao_hml_test`, com os exatos 16 grants autorizados.
- **Execução `B-1.2.1` (`Diagnosticar → Aplicar → Verificar`):** código `0` nas três etapas; evidência `.artifacts/hml-mariadb/logs/bloco02-permanente-teste-validado.json`, SHA-256 `338f3a612761b5e4f4e4d6601749ff63e3f0998e8d9a43afc4b7f67a88c6e0bf`.
- **10 validações pós-aplicação aprovadas:** 21 migrações concluídas, 60 tabelas, 119 FKs, 279 constraints, 236 índices distintos, 38 triggers preservados (`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`, todos `DEFINER=seaf_hml_ddl_test@127.0.0.1`), 0 órfãos, 17.570 linhas preexistentes preservadas com SHA-256 idêntico (`1c9407c461570c0b90fa3126005b1aa9f488c670c6320d73093a87c7eff8c7f5`), prova funcional de auditoria aprovada com conta de runtime (`insertAccepted`, `updateBlocked`, `deleteBlocked`, `rollbackVerified`), 16 grants temporários revogados, 18 grants residuais originais restaurados e `ACCOUNT LOCK` verificado (`ER_ACCOUNT_HAS_BEEN_LOCKED`).
- **Referência estrutural:** `.artifacts/hml-structure-seaf_gestao_hml_test.json` atualizada para `BLOCO02-20261204` (21 migrações, `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`). `seaf_gestao_hml` confirmado intocado (15 migrações, 38 triggers).
- **Em execução:** campanha conectada completa dos SDDs 00 a 10 em `seaf_gestao_hml_test` e preparação do aceite separado de `seaf_gestao_hml`.

### Campanha conectada de 14 suítes (SDDs 00 a 10) aprovada e aceite de `seaf_gestao_hml` pronto — 07/12/2026

- **Arquivos adicionados/ajustados para cobertura conectada em 21 migrações:**
  - Criada [backend/test/integration/bloco02-sdd04-10.test.js](../../backend/test/integration/bloco02-sdd04-10.test.js) cobrindo integralmente no MariaDB real: SDD-HML-04 (deliberações, complementação, reencaminhamento, decisões, isolamento, auditoria), SDD-HML-05 (catálogo processual, versão fictícia futura, preservação de vínculo e bloqueio normativo 409), SDD-HML-06/07 (diligências 1–3, bloqueio da 4ª, isolamento do relógio, sobreposição com afastamento e devolução, prorrogação concorrente idempotente, redistribuição excepcional sem reinício, manifestação), SDD-HML-08 (caixa do destinatário `/diligences/inbox`, confirmação de recebimento `RECEIVE` e recuperação de senha com transporte simulado sem SMTP real), SDD-HML-09 (agendamento de diligências vencidas intermediária/última, deduplicação e descarte de aviso obsoleto) e SDD-HML-10 (Kanban com `deliberationPending` e `diligence`, dashboard e overview administrativo).
  - Ajustada [backend/test/integration/auth-stabilization.test.js](../../backend/test/integration/auth-stabilization.test.js) para validar a cadeia de checksums contra `resolveApprovedPlanForVersion(approved.version)` (15 ou 21 migrações conforme o catálogo aprovado de cada banco).
- **Campanha conectada consolidada (`npm run test:integration` em `seaf_gestao_hml_test`):**
  - **14/14 suítes aprovadas** (`INTEGRATION_EXIT=0`, `Integração concluída.`), incluindo todas as regressões SDDs 00 a 03, ClamAV (`phase6`), segurança/autorização e a nova suíte SDDs 04 a 10.
  - Log oficial: `.artifacts/hml-mariadb/logs/bloco02-permanente-integracao.log`, SHA-256 `3b9cc135cf05f37978f5e2a1fb76f4d787b1a89448e05a91dcf38d014a258b05`.
  - Verificação pós-campanha em `seaf_gestao_hml_test`: 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers (`DEFINER=seaf_hml_ddl_test@127.0.0.1`), **0 órfãos** em 23.277 linhas, prova funcional de auditoria aprovada (`insertAccepted`, `updateBlocked`, `deleteBlocked`, `rollbackVerified`).
  - Isolamento pós-campanha confirmado em `seaf_gestao_hml`: 15 migrações, 46 tabelas, 86 FKs, 38 triggers (`DEFINER=seaf_hml_ddl_app@127.0.0.1`), **0 órfãos**, 634 linhas inalteradas.
- **Validações offline e build atualizadas:** backend `test:safe` **700/700** (134 suítes), frontend completo **263/263** (29 arquivos), Prisma Validate/Generate OK, ESLint **0 erros** (0 backend / 7 avisos preexistentes frontend), build OK, `git diff --check` OK.
- **Preparação do aceite separado para `seaf_gestao_hml`:**
  - Backup pré-migração TLS 1.3 (dupla exportação idêntica, ACL restrita): `.artifacts/hml-mariadb/tls-staging/bloco02-main-pre-migracao.sql` (375.046 bytes, SHA-256 `62a5ff5188d410b193dc9d663212317f329f09d75cba97ec4e0ff08128ae8718`, 46 tabelas, 38 triggers, `-- Dump completed`).
  - Aceite consolidado registrado em [BLOCO02-ACEITE-PRINCIPAL-S07.md](./BLOCO02-ACEITE-PRINCIPAL-S07.md) (referência `BLOCO02-PRINCIPAL-20261207`, vinculado a `BLOCO02-TESTE-20261207-R1`).
- **Bloqueador atual:** aguarda confirmação formal separada de Nathan para parada controlada dos serviços HML (`3011`/`5174`), aplicação do lote `B-1.2.1` (15 → 21) exclusivamente em `seaf_gestao_hml`, promoção de `.artifacts/hml-structure-seaf_gestao_hml.json`, retomada dos serviços e homologação funcional e visual.
- **Pendências institucionais preservadas:** as 5 divergências normativas e o procedimento excepcional de atualização retroativa permanecem pendentes de decisão institucional.
- **Próximo passo exato:** mediante confirmação formal de `BLOCO02-PRINCIPAL-20261207`, aplicar `B-1.2.1` em `seaf_gestao_hml`, validar os 10 critérios pós-aplicação, reiniciar serviços HML, realizar a homologação funcional/visual conectada e avançar para o SDD 11 e integração autorizada ao projeto original até 08/12/2026.

### Interrupção preventiva por deriva de backup em `seaf_gestao_hml` — 07/12/2026

- **Parada controlada e detecção:** após o aceite `BLOCO02-PRINCIPAL-20261207`, os serviços HML (`3011`/`5174`) foram parados e a quiescência (`0` sessões em `seaf_gestao_hml`) foi confirmada. A reconferência do dump antes de qualquer DDL detectou 2 novas linhas gravadas antes da parada (`+1` em `audit_events` e `+1` em `user_sessions`, `634 → 636` linhas; estrutura inalterada em `5d592aab...`).
- **Contenção imediata:** aplicação interrompida antes de qualquer DDL ou alteração de grants (`seaf_hml_ddl_app@127.0.0.1` manteve seus 18 grants residuais e `ACCOUNT LOCK`). Serviços mantidos parados (quiescência garantida).
- **Backup quiescente atualizado:** `.artifacts/hml-mariadb/tls-staging/bloco02-main-pre-migracao.sql` (`375.517` bytes, dupla exportação TLS 1.3 idêntica em `2026-12-07T14:00:25.492Z` a `14:00:26.472Z`, ACL restrita, 46 tabelas, 38 triggers, 636 linhas, `-- Dump completed`), SHA-256 `2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02`.
- **Bloqueador atual:** aguarda reconfirmação formal de Nathan do checksum atualizado do backup quiescente (`2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02`) para prosseguir imediatamente com `B-1.2.1` em `seaf_gestao_hml`, homologação funcional/visual, SDD-HML-11 e plano de integração para `C:\Projetos\Fluxo`.

### Aplicação autorizada do Bloco 02 (`B-1.2.1`) em `seaf_gestao_hml` — 07/12/2026

- **Aceite formal:** `BLOCO02-PRINCIPAL-20261207-R1` (`bloco02-permanente-aprovacao.json`, SHA-256 `337e9ba0b88bf084e49981dc2ed7c811d034e355cc3e3be8810525156e2b51b8`), janela UTC `2026-12-07T14:05:00.198Z` a `2026-12-07T22:05:00.198Z`.
- **Quiescência e backup sem deriva:** 0 sessões ativas; dump ao vivo idêntico ao backup aprovado (`2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02`).
- **Isolamento de grants e execução `B-1.2.1`:** `seaf_hml_ddl_app@127.0.0.1` enxergou apenas `information_schema` e `seaf_gestao_hml` com 16 grants; `Diagnosticar → Aplicar → Verificar` aprovados (código `0`).
- **10 validações pós-aplicação aprovadas:** 21 migrações concluídas, 60 tabelas, 119 FKs, 279 constraints, 236 índices distintos, 38 triggers preservados (`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`, todos `DEFINER=seaf_hml_ddl_app@127.0.0.1`), 0 órfãos, 636 registros preexistentes preservados com SHA-256 idêntico (`f4a6d57b3b3fc91bddaf02a58cabcf2f5f168a9ff3213317607df8f164cdae9f`), auditoria append-only comprovada em runtime (`insertAccepted`, `updateBlocked`, `deleteBlocked`, `rollbackVerified`), 16 grants temporários revogados, 18 grants residuais restaurados e `ACCOUNT LOCK` verificado (`ER_ACCOUNT_HAS_BEEN_LOCKED`).
- **Promoção e serviços:** `.artifacts/hml-structure-seaf_gestao_hml.json` atualizada para `BLOCO02-20261204` (21 migrações, `64263e75...`); serviços HML reiniciados via `Start-Hml.ps1` com `Get-HmlHealth.ps1` OK e HTTP 200 em `/api/v1/health`, `/api/v1/health/ready` e `http://localhost:5174/login`.
- **Em execução:** homologação funcional e visual em navegador real, SDD-HML-11 e preparação do plano de integração para `C:\Projetos\Fluxo`.

### Homologação funcional/visual no principal, SDD-HML-11 e plano de integração — 07/12/2026

- **Homologação funcional e visual em navegador real (`http://localhost:5174` / `seaf_gestao_hml`):**
  - Tarefa sintética `#18` (`51d3c8b3-a4a0-4c66-825d-8118e72c08a3`, `Homologação Bloco 02 HML-mxdcm09f`) criada com regra fictícia versionada (bloqueio normativo 409 e RBAC 403 ao Gestor comprovados), link vinculado, 3 anexos verificados pelo ClamAV (deliberação, abertura e resposta de diligência), deliberação deferida + segunda pendente, diligência 1 com confirmação de recebimento clicada pelo Técnico em `/diligencias`, afastamento sobreposto com retomada de saldo preservado, prorrogação dentro do limite + bloqueio 409 da 2ª prorrogação e manifestação independente.
  - **20/20 capturas visuais** geradas em `.artifacts/hml-mariadb/block02-visual-principal/` (`homologacao-principal.json`), cobrindo `ADMIN_MASTER`, `SECRETARY`, `MANAGER` e `TECHNICIAN` em **Desktop (`1440×900`)**, **Tablet (`768×1024`)** e **Mobile (`390×844`)**, com **0 overflow horizontal**, **0 `pageerror`** e **0 HTTP 500**.
  - **0 e-mails reais enviados** (`MAIL_ENABLED=0`, `email_deliveries.sentAt IS NOT NULL = 0`).
- **SDD-HML-11 — Homologação integrada concluída:**
  - Relatório consolidado em [RELATORIO-HOMOLOGACAO-INTEGRADA-SDD11.md](./RELATORIO-HOMOLOGACAO-INTEGRADA-SDD11.md) com status individual dos 12 SDDs (SDD-HML-00 a SDD-HML-11).
  - Latências medidas no principal (TLS 1.3): `/health` 1 ms, `/health/ready` 2 ms, `/kanban` 22 ms, `/dashboard` 19 ms, `/process-catalog` 16 ms, `/diligences/overview` 10 ms, `/deliberations/pending` 14 ms, `/tasks/:id` 38 ms, login Argon2id 86 ms.
  - Integridade pós-campanha em `seaf_gestao_hml`: 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers, **0 órfãos**, 194 eventos em `audit_events`, prova append-only (`INSERT`/`UPDATE`/`DELETE`/`ROLLBACK`) novamente aprovada.
- **Plano de integração ao projeto original (`C:\Projetos\Fluxo`):**
  - Inspeção estritamente somente leitura de `C:\Projetos\Fluxo` (`feature/kanban-refactor` em `dfd24ba`, merge-base limpo, 14 migrações iniciais, `.env.example` compatível).
  - Plano completo em [PLANO-INTEGRACAO-ORIGINAL.md](./PLANO-INTEGRACAO-ORIGINAL.md) cobrindo comparação de branches, inventário, 7 migrações incrementais aditivas (excluindo o reparo do clone), compatibilidade `3306`, backup/recuperação, ambiente, verificação obrigatória de credenciais expostas antes do `push`, estratégia Git, testes pós-integração, critérios de aceitação e plano de reversão.
- **Restrições preservadas:** `C:\Projetos\Fluxo` e porta `3306` intocados; nenhum commit, push ou merge executado; 5 divergências normativas e atualização retroativa preservadas como pendências institucionais; serviços HML ativos em `:3011` e `:5174`.
- **Bloqueador / próxima autorização necessária:** aguarda autorização específica de Nathan para (a) organizar os commits locais em `Fluxo-HML`, (b) executar inspeção somente leitura na instância `3306` (estrutura + verificação de credenciais históricas de fixture) e (c) executar a integração controlada em `C:\Projetos\Fluxo` e aplicação das 7 migrações incrementais conforme [PLANO-INTEGRACAO-ORIGINAL.md](./PLANO-INTEGRACAO-ORIGINAL.md). Prazo-alvo 08/12/2026 no cronograma.

### Fase 1–6 da integração controlada: diagnóstico 3306, commits locais e aceite consolidado — 07/12/2026

- **Diagnóstico somente leitura da base original (`127.0.0.1:3306`, MariaDB `10.11.16`, `server_id = 1`, `have_ssl = DISABLED`, `DB_TRANSPORT = loopback`, portas `3010`/`5173` paradas):**
  - `seaf_gestao_functional` (`DATABASE_URL` de `C:\Projetos\Fluxo`): **já possui as 21 migrações concluídas** (checksums 100% idênticos às 14 iniciais + `task_links` + 6 do Bloco 02), 60 tabelas, 119 FKs, 279 constraints, 236 índices, estrutura `64263e75...`, 0 órfãos e 18.338 linhas (2.231 `audit_events`, 572 usuários, 0 `@*.mt.gov.br`). **Defeitos críticos detectados:** (a) **37 triggers** — `trg_audit_events_append_only_update` está **ausente**; (b) **232 contas** correspondem às credenciais históricas de fixture (189 ativas, 43 inativas, 0 sessões sem revogação, 0 tokens sem consumo).
  - `seaf_gestao_test` (`TEST_DATABASE_URL`): estado legado parcial (9 registros em `_prisma_migrations`, 31 tabelas, 19 triggers, 12.698 linhas) e **376 correspondências** de credenciais históricas (354 ativas, 22 inativas, **421 sessões sem revogação**, **12 válidas**, 0 tokens sem consumo).
  - Outros schemas legados `seaf_*` mapeados em [ACEITE-INTEGRACAO-ORIGINAL-3306.md](./ACEITE-INTEGRACAO-ORIGINAL-3306.md).
- **Commits locais organizados em `C:\Projetos\Fluxo-HML` (`homologacao`, sem `push`):**
  - `0e28a1b` `fix(security): remove credenciais fixas das suites de integracao e reforca guard HML TLS`
  - `35aed03` `fix(bloco02): corrige relogio administrativo, prorrogacoes, escalonamento e cobertura SDD 04-10`
  - `5385292` `feat(hml): adiciona executores S07 de reparo de auditoria e Bloco 02 permanente (B-1.2.1)`
  - Commit 4 de documentação (`docs/homologacao/*.md`, incluindo [ACEITE-INTEGRACAO-ORIGINAL-3306.md](./ACEITE-INTEGRACAO-ORIGINAL-3306.md)).
- **Auditoria pré-commit:** 0 segredos, 0 chaves privadas, 0 dumps, `.artifacts/` fora do Git, 14 migrações iniciais + 7 aditivas íntegras.
- **Restrições preservadas:** `C:\Projetos\Fluxo` (`dfd24ba`), porta `3306` e remoto Git intocados; 5 divergências normativas e atualização retroativa preservadas.
- **Bloqueador / próxima autorização necessária:** aguarda decisão de Nathan sobre os itens do [ACEITE-INTEGRACAO-ORIGINAL-3306.md](./ACEITE-INTEGRACAO-ORIGINAL-3306.md): (1) backup + contenção de credenciais na `3306`, (2) restauração S07 de `trg_audit_events_append_only_update` em `seaf_gestao_functional` (Opção A loopback controlado vs Opção B TLS prévio) e (3) integração Git com tag de salvaguarda + promoção dos 7 SQLs para `C:\Projetos\Fluxo\backend\prisma\migrations\`. Prazo-alvo 08/12/2026.

### Integração final (FASE 1, FASE 5 e diagnósticos FASE 2, 3, 4 e 6) em `C:\Projetos\Fluxo` — 07/12/2026

- **FASE 1 (Backups quiescentes e preservação — concluída):**
  - Diretório externo ao Git `C:\Projetos\Fluxo-Backups-3306` com ACL restrita exclusivamente a `AGRICULTURA\nathansilva`, `BUILTIN\Administradores` e `AUTORIDADE NT\SISTEMA` (herança desabilitada).
  - `seaf_gestao_functional-pre-integracao-20261207.sql`: 7.831.936 bytes, dupla exportação idêntica, 60 tabelas, 37 triggers, `-- Dump completed`, SHA-256 `fca15812001dd69494a663bb53dcf5397d3bc0ee545fab4be702446f26361710`.
  - `seaf_gestao_test-pre-integracao-20261207.sql`: 6.628.540 bytes, dupla exportação idêntica, 31 tabelas, 20 triggers, `-- Dump completed`, SHA-256 `199369ee7b2c7fdf693a323ffdd3996ffb81840a26e3a508e77ce5924c50713c`.
  - `INNODB_TRX = 0` antes e depois; 1 conexão ociosa `Sleep` do `HeidiSQL` (`PID 27308`, `::1:51569`) registrada sem mutação (será exigido fechá-lo antes de qualquer escrita/DDL na `3306`).
  - Artefatos locais preservados intactos: `.env` (`745f9bad...`), `.seaf-local.env` (`50055701...`) e `backend\storage` (4 arquivos).
- **FASE 2 (Classificação sanitizada completa na `3306` — somente leitura concluída):**
  - Varredura em todos os 11 schemas `seaf_*`: **1.030 correspondências no total**, **100% comprovadamente fictícias de testes** (`fase3..8.test`, `teste.seaf.local`), **0 reais**, **0 incertas**: `seaf_gestao_functional` (232 contas, 0 sessões pendentes), `seaf_gestao_test` (376 contas, 421 sessões não revogadas / 12 válidas) e `seaf_gestao_recovery` (422 contas, 385 sessões não revogadas / 0 válidas). Demais 8 schemas com 0 correspondências.
- **FASE 3 (Diagnóstico de impacto Opção B na `3306` — sem alterar `my.ini`):**
  - `C:\xampp\mysql\bin\my.ini` (`e83d7ba5...`), `10.11.16-MariaDB`, suporte nativo a `TLSv1.2,TLSv1.3`, OpenSSL disponível, `0` usuários remotos.
  - **Dependência crítica não-SEAF detectada:** banco `proleite` (83 tabelas, `proleite_consulta@127.0.0.1`), `pma@localhost` e `HeidiSQL` via `::1`. Recomendada **Opção B-Isolado** (TLS opcional em `3306` + `bind-address=127.0.0.1` + `REQUIRE SSL` exclusivo nas contas SEAF + `sql_mode` estrito por sessão, mantendo `proleite` e `pma` 100% intactos) ou alternativa de instância MariaDB dedicada (`3308`).
- **FASE 4 (Minuta S07 de auditoria na `3306` — zero DDL):**
  - Preparado aceite `ORIGINAL-AUDITORIA-3306-20261207` para restaurar exclusivamente `trg_audit_events_append_only_update` (`0d8524e6...`) em `seaf_gestao_functional` (`37 → 38` triggers, preservando 21 migrações, `64263e75...` e 2.231 `audit_events`, sem 22ª migração, com definidor dedicado em `ACCOUNT LOCK` e prova `INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK`).
- **FASE 5 (Integração Git local e validações offline em `C:\Projetos\Fluxo` — concluída):**
  - Tag de salvaguarda `backup/pre-bloco02-20261207` (`dfd24ba`), merge `--no-ff` `f338650`, promoção exclusiva das 7 migrações incrementais (`90e6ac0`, 14 → 21, sem `20261207120000_restore_audit_update_guard`), `.gitattributes` ajustado para fixar `eol=lf`/`eol=crlf` exatos (`CHECKSUMS_EXACT=21/21` contra `seaf_gestao_functional._prisma_migrations`).
  - Validações offline 100% aprovadas: `prisma:validate` OK, `prisma:generate` OK, backend `test:safe` **700/700** (134 suítes), frontend **263/263** (29 arquivos), `lint` 0 erros (7 avisos), `build` OK, `git diff --check` OK.
- **FASE 6 (Diagnóstico `seaf_gestao_test`):**
  - Confirmado histórico legado parcial (9 registros em `_prisma_migrations`, apenas 6 migrações de Nov 11–13, faltando 7–21). Recomendado preservar `seaf_gestao_test` (com contenção de credenciais) e provisionar schema isolado `seaf_gestao_test_v21` (21 migrações) para FASE 7.
- **Consolidado e bloqueadores atuais:** registrados em [INTEGRACAO-FINAL-3306-S07.md](./INTEGRACAO-FINAL-3306-S07.md). Serviços originais (`3010`/`5173`) parados, zero escrita/DDL na `3306`, `my.ini` intocado, `git push` bloqueado até contenção comprovada. Aguarda aceites de Nathan para FASE 3 (Opção B-Isolado ou `3308`), FASE 2 (contenção das 1.030 contas fictícias + backup prévio de `seaf_gestao_recovery`), FASE 4 (`ORIGINAL-AUDITORIA-3306-20261207`) e FASE 6/7 (`seaf_gestao_test_v21` + campanha conectada + smoke/visual). Prazo-alvo 08/12/2026.

### FASE 1 (Opção B-Isolado TLS na 3306), FASE 2 (Contenção 1.030 contas) e Aceites S07 Definitivos (FASES 3 e 4) — 07/12/2026

- **FASE 1 — Adequação TLS Opção B-Isolado na `3306` (CONCLUÍDA):**
  - Backups pré-intervenção preservados em `C:\Projetos\Fluxo-Backups-3306` (ACL restrita): `my.ini.pre-tls.bak` (`e83d7ba5...`), `fluxo-env.pre-tls.bak` (`745f9bad...`) e `fluxo-seaf-local-env.pre-tls.bak` (`50055701...`).
  - PKI local protegida fora do Git em `C:\Projetos\Fluxo-TLS-3306` (ACL restrita): `ca.pem` (`1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44`) e `server.pem` (`ca0d5faf05cd3811d6c72b3a6403e4a2980e784e9a25f646b2b32d7d66b6b751`, `SAN=IP:127.0.0.1, DNS:localhost`).
  - `C:\xampp\mysql\bin\my.ini` atualizado (`f03f239e...`) com `bind-address=127.0.0.1`, `ssl-ca`, `ssl-cert`, `ssl-key` e `tls-version=TLSv1.2,TLSv1.3`, mantendo `require_secure_transport=OFF` e `sql_mode` global inalterado. Reinício gracioso validado (`PID 24476`, `have_ssl=YES`).
  - Compatibilidade comprovada: `proleite` (83 tabelas, `proleite_consulta@127.0.0.1` intocado), `phpmyadmin` (19 tabelas, `pma@localhost` intocado), fallback `--host=localhost` OK (`localhost_ok=1`), 18 bancos preservados.
  - `seaf_functional_run@127.0.0.1` endurecido: grant wildcard removido, mantido apenas `` `seaf\_gestao\_functional`.* `` + `REQUIRE SSL`; recusa sem TLS (`ER_ACCESS_DENIED_ERROR`), recusa de CA não confiável (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) e recusa de identidade inválida (`ERR_TLS_CERT_ALTNAME_INVALID`) comprovadas.
  - `backend/src/infrastructure/database/prisma.js` atualizado com `initSql` aplicando `sql_mode` estrito por sessão; `.env` e `.seaf-local.env` atualizados para `DB_TRANSPORT=tls` + `DB_TLS_CA_FILE=C:/Projetos/Fluxo-TLS-3306/ca.pem`. `PrismaClient` validado em `TLSv1.3` (`TLS_AES_256_GCM_SHA384`).
- **FASE 2 — Contenção das 1.030 credenciais históricas fictícias na `3306` (CONCLUÍDA):**
  - Backup quiescente TLS 1.3 de `seaf_gestao_recovery` gerado (`9.894.943` bytes, dupla exportação idêntica, SHA-256 `4610a5b06637418998d64f7771b274c7dbcba6edfb032efb81b4c7acf8386392`) e backups anteriores de `seaf_gestao_functional` (`fca15812...`) e `seaf_gestao_test` (`199369ee...`) revalidados com `0` sessões concorrentes.
  - Contenção transacional executada em TLS 1.3 (`correlationId = 820010b8-e9b1-4df5-bf71-d00c0d57f8e2`, senhas individuais aleatórias em Argon2id, sem exposição): `seaf_gestao_functional` (232 contas, 189/43 preservadas, `+232` auditorias → `2.463`), `seaf_gestao_test` (376 contas, 354/22 preservadas, **421 sessões revogadas**, `+376` auditorias → `2.711`), `seaf_gestao_recovery` (422 contas, 361/61 preservadas, **385 sessões revogadas**, `+422` auditorias → `5.183`).
  - Nova varredura integral dos 11 schemas `seaf_*` (2.353 contas): **`0` correspondências remanescentes**, `0` sessões pendentes, `0` tokens não consumidos. `git push` mantido bloqueado.
- **FASES 3 e 4 — Executores S07 offline prontos e backup pós-contenção gerado (ZERO DDL executado):**
  - Backup quiescente pós-contenção de `seaf_gestao_functional`: `C:\Projetos\Fluxo-Backups-3306\seaf_gestao_functional-pos-contencao-pre-auditoria-20261207.sql` (7.947.326 bytes, dupla exportação TLS 1.3 idêntica, 60 tabelas, 37 triggers, 2.463 `audit_events` digest `4f947a0f...`, 119 FKs / 0 órfãos), SHA-256 `fcdb7e9a122fe033415d3503414f220912abfdfc1df0accbb650c2550ca214b7`.
  - Executor FASE 3 [scripts/original-audit-repair-3306.mjs](../../scripts/original-audit-repair-3306.mjs) (`A-3306-1.0.0`, SHA-256 `736d8d3503ee060cf34043897b1f48253a9a6a9d792572d26d44156f485cf052`) e executor FASE 4 [scripts/original-test-v21-provision-3306.mjs](../../scripts/original-test-v21-provision-3306.mjs) (`T-3306-1.0.0`, SHA-256 `def9d0d60b0e09c98c2dbb36343833c75fc673b849e32d01f255b333229a74ee`) testados offline (`backend/test/security/original-3306-s07.test.mjs`, `test:safe` **702/702**, `lint` 0 erros).
- **Bloqueador atual:** aguarda confirmação formal S07 de Nathan sobre os dois aceites definitivos consolidados em [ACEITES-S07-DEFINITIVOS-3306.md](./ACEITES-S07-DEFINITIVOS-3306.md) — `ORIGINAL-AUDITORIA-3306-20261207` (FASE 3) e `ORIGINAL-TEST-V21-3306-20261207` (FASE 4) — antes de executar qualquer DDL e prosseguir para FASE 5 (14 suítes conectadas + subida controlada `3010`/`5173` + smoke/visual) e FASE 6 (relatório final de entrega). Prazo-alvo 08/12/2026.

### Interrupção preventiva S07 por divergência de isolamento de privilégios (`mysql.db`) na porta `3306` — 07/12/2026

- **Evento:** durante o pré-voo de `ORIGINAL-AUDITORIA-3306-20261207` (`A-3306-1.0.0`, `736d8d35...`), antes de qualquer DDL, o executor abortou preventivamente com `AUDIT_3306: ESCOPO_GRANTS`.
- **Causa raiz comprovada:** a tabela `mysql.db` do XAMPP contém as duas regras anônimas padrão (`Host='%'`, `User=''`, `Db='test'` e `Db='test\_%'`, com `Select_priv=Y, Insert_priv=Y, Create_priv=Y, Drop_priv=Y`), fazendo com que **todas** as contas MariaDB da `3306` (incluindo `seaf_functional_run`, `seaf_dev3306_audit_definer` e as contas de `seaf_gestao_test_v21`) herdem privilégios de escrita/DDL no schema `test` (0 tabelas) e em `test_*`, violando o isolamento estrito entre schemas (`SHOW DATABASES` exibiu `test` além do schema autorizado).
- **Contenção imediata:** nenhum DDL foi executado; arquivo temporário de aprovação removido; conta temporária `seaf_dev3306_audit_definer@127.0.0.1` removida (`DROP USER`); `seaf_gestao_functional` confirmado 100% intocado (`37` triggers, `21` migrações, `2.463` `audit_events`); `seaf_gestao_test_v21` não criado (`v21Exists=0`).
- **Bloqueador atual:** aguarda autorização específica de Nathan para remover exclusivamente as duas linhas anônimas (`User=''`) de `mysql.db` (`DELETE FROM mysql.db WHERE Host='%' AND User='' AND Db IN ('test','test\\_%'); FLUSH PRIVILEGES;`, sem excluir o banco `test` e sem afetar `proleite`, `pma` ou `root`), restaurando o isolamento real de schemas e permitindo prosseguir imediatamente com os exatos hashes já aprovados de `ORIGINAL-AUDITORIA-3306-20261207` e `ORIGINAL-TEST-V21-3306-20261207`. Prazo-alvo 08/12/2026.

### Hardening de `mysql.db` concluído e revisão R1 dos digests reais de triggers (`A-3306-1.0.1` / `T-3306-1.0.1`) — 07/12/2026

- **Isolamento de schemas comprovado na `3306`:** removidas as 2 linhas anônimas (`User=''`) de `mysql.db` (`remAnon=0`, `proleite` 83 tabelas intacto, banco `test` preservado); `SHOW DATABASES` em `seaf_functional_run@127.0.0.1` agora exibe exclusivamente `information_schema,seaf_gestao_functional`.
- **Interrupção preventiva antes do DDL (`TRIGGERS_ANTES`) e correção offline (`R1`):** o digest inicial `4da21645...` havia sido calculado sob conta de runtime sem privilégio `TRIGGER` (onde o MariaDB mascara `ACTION_STATEMENT` como `NULL`). Sob a conta definidora (com privilégio `TRIGGER`), o digest real dos 37 triggers em `seaf_gestao_functional` é o canônico `5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f` e o alvo pós-reparo de 38 triggers é o canônico `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (idêntico à HML).
- **Executores revisados e testados offline (`2/2` aprovados, zero DDL executado, `seaf_gestao_functional` intacto com `37` triggers e `2.463` `audit_events`, `seaf_gestao_test_v21` não criado):**
  - `A-3306-1.0.1` (`ORIGINAL-AUDITORIA-3306-20261207-R1`): SHA-256 `08521a331d5f68994bdbaa63ab59294bcb58fc39cd1fc04a61d0f9abe7c203cb`.
  - `T-3306-1.0.1` (`ORIGINAL-TEST-V21-3306-20261207-R1`): SHA-256 `c8316ede8b11ad0bb90d0ae51571c810fa81f8deb970a64d15ef046f700ab35f`.
- **Bloqueador atual:** aguarda reconfirmação formal S07 dos hashes revisados `R1` em [ACEITES-S07-DEFINITIVOS-3306.md](./ACEITES-S07-DEFINITIVOS-3306.md) antes do DDL (backup `fcdb7e9a...`, SQL `a3bc4e48...`, manifesto `645d7bfc...` e CA `1449f759...` inalterados). Prazo-alvo 08/12/2026.

### Conclusão da Entrega Final do FLUXO (Aceites S07 R1, 14 Suítes Conectadas e Validação Real `:3010`/`:5173`) — 07/12/2026

- **Aceite S07 `ORIGINAL-AUDITORIA-3306-20261207-R1` (`A-3306-1.0.1`, `08521a33...`) CONCLUÍDO:**
  - Janela UTC `2026-12-07T15:14:18.727Z` a `23:14:18.727Z`; `Aplicar` + `Verificar` aprovados em TLS 1.3 (`TLS_AES_256_GCM_SHA384`).
  - `trg_audit_events_append_only_update` restaurado exclusivamente em `seaf_gestao_functional` (`37 → 38` triggers, digest `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`), preservando `21` migrações, `64263e75...`, `2.463` `audit_events` (`4f947a0f...`) e `0` órfãos nas `119` FKs.
  - `seaf_dev3306_audit_definer@127.0.0.1` restrita a `GRANT TRIGGER ON seaf_gestao_functional.audit_events` + `REQUIRE SSL` + `ACCOUNT LOCK` (`ERROR 4151`); prova funcional (`insertAccepted`, `updateBlocked 45000`, `deleteBlocked 45000`, `rollbackVerified`) aprovada com `seaf_functional_run@127.0.0.1`.
- **Aceite S07 `ORIGINAL-TEST-V21-3306-20261207-R1` (`T-3306-1.0.1`, `c8316ede...`) CONCLUÍDO:**
  - Janela UTC `2026-12-07T15:15:16.462Z` a `23:15:16.462Z`; `seaf_gestao_test_v21` provisionado com `21/21` migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices e 38 triggers (`105daee8...`), 0 dados reais, `seaf_test_v21_ddl@127.0.0.1` com 18 grants residuais + `ACCOUNT LOCK` (`ERROR 4151`), `seaf_test_v21_run@127.0.0.1` (não `root`) com `REQUIRE SSL`, DML exclusivo e isolamento `SHOW DATABASES`; `TEST_DATABASE_URL` atualizada no `.env` preservando o legado `seaf_gestao_test`.
- **Validação final completa em `C:\Projetos\Fluxo`:**
  - **14/14 suítes conectadas (116/116 testes, 0 falhas, 0 ignorados)** em `seaf_gestao_test_v21` com TLS 1.3 e ClamAV ativo (`C:\Projetos\Fluxo-ClamAV-DB`, base `03/12/2026`); `seaf_gestao_functional` comprovadamente intocado (`4f947a0f...`), `0` órfãos em ambos os schemas.
  - Prisma Validate/Generate OK (`21/21` checksums), backend `test:safe` **702/702**, frontend **263/263**, ESLint `0` erros (7 avisos), build OK (`649 ms`), `git diff --check` OK.
- **Serviços originais ativos e homologação funcional/visual em navegador real:**
  - Volume S04 de anexos (`fluxo-original-task-files-3306`) inicializado em `backend/storage/attachments/s04` preservando os 4 arquivos legados.
  - Serviços ativos: backend `http://127.0.0.1:3010/api/v1` (HTTP 200), frontend `http://127.0.0.1:5173` (HTTP 200), MariaDB `127.0.0.1:3306` (TLS 1.3), `MAIL_ENABLED=0`, ClamAV ativo.
  - **14/14 capturas em Google Chrome real** (`C:\Projetos\Fluxo-Backups-3306\validacao-visual-original-20261207\`) nos 4 perfis e 3 viewports (`1440×900`, `768×1024`, `390×844`) com **0 overflow**, **0 `pageerror`**, **0 HTTP 500**, upload ClamAV real (`prova-clamav-final.pdf`), deliberação, RBAC 403 e bloqueio normativo 409 comprovados; contas sintéticas `@validacao-final.test` desativadas e sessões revogadas (`activeSynth=0`, `unrevSynth=0`).
- **Relatório definitivo de entrega:** [RELATORIO-FINAL-ENTREGA-FLUXO.md](./RELATORIO-FINAL-ENTREGA-FLUXO.md) e [VALIDATION-REPORT.md](./VALIDATION-REPORT.md).
- **Situação final:** **ENTREGA CONCLUÍDA LOCALMENTE EM 07/12/2026** (prazo-alvo 08/12/2026 atendido). `git push` mantido bloqueado até revisão/autorização expressa de Nathan; 5 divergências normativas e atualização retroativa preservadas como pendências institucionais.

## Integração do checkpoint M22 ao original — 09/12/2026

O checkpoint de homologação `5ff9692a35b55c7a10b28d30ad378ac082de87c2` foi integrado na branch `feature/kanban-refactor`, após a aprovação pessoal em 08/12. As entregas acima descrevem a base histórica de 21 migrações. Após o aceite específico, a origem chegou à M22 e a API 3010 e o frontend 5173 voltaram a operar. O [aceite S07 da M22 no original](ACEITE-M22-ORIGINAL-3306.md) consolida a janela UTC, os hashes, a preservação dos dados e a investigação dos anexos.

Para iniciar a aplicação, usar `iniciar_seaf.bat` com o perfil local existente. Para novas campanhas conectadas de M22, provisionar uma instância descartável com TLS estrito em `127.0.0.1:3313`, ID `331300`, datadir protegido e schema `seaf_gestao_test_v22`. Importar a estrutura, o histórico Prisma e as linhas de referência da M22 e inicializar `task_file_gate`. Usar a conta DML dedicada `seaf_v22_run` com `REQUIRE SSL` e URLs de teste idênticas. O guard valida identidade, escopo, estrutura, 22 checksums e recusas de acesso a outros schemas. O banco funcional e os bancos de teste anteriores permanecem fora da campanha.

A auditoria de encerramento bloqueou a publicação por senhas de fixture alcançáveis no histórico do checkpoint `e7ca431`. O diagnóstico dos 32 anexos confirmou a trilha de publicação, porém a associação das cópias encontradas a suas chaves originais continua sem prova. O [relatório de encerramento](RELATORIO-FINAL-ENTREGA-FLUXO.md#18-verificação-de-encerramento--09122026) registra os procedimentos de saneamento e recuperação e as pendências institucionais.

### Candidato saneado e validação autenticada

A validação autenticada dos quatro perfis no original foi executada com contas temporárias auditadas. Administrador e Secretário baixaram os três anexos sintéticos com SHA-256 conferido. Gestor e Técnico receberam as recusas previstas pelo escopo. Ao encerrar, as contas foram desativadas e as sessões revogadas. O candidato local foi reconstruído a partir da ponta remota da feature, sem trazer como ancestrais os commits contaminados. Consulte o relatório final para a decisão de publicação e pendências.

### Retomada Antigravity e Contenção Final HML — 09/12/2026

- **Checkpoint recuperado do Codex:** candidato limpo `saneamento/fluxo-20261209` (`4bc1c6428a8addd5119cf711981726068cb7e5b0`, fast-forward sobre `dfd24ba`), referência privada preservada em `refs/backup/private/fluxo-pre-saneamento-20261209` (`20204f56bdeac481bda043156c7d5471514590be`), evidências em `C:\Projetos\Fluxo-Backups-3306\m22-original-20261209-124337` e `C:\Projetos\Fluxo-Backups-3306\m22-original-20261209-141708`.
- **Contenção das 17 contas anteriores (Codex, `3306`):** `7` em `seaf_gestao_functional`, `9` em `seaf_gestao_recovery` e `1` em `seaf_gestao_test_v21`, com `8` sessões revogadas e `0` correspondências remanescentes.
- **Contenção das 20 contas HML (Antigravity, `3307`, `correlationId=6ded4fbd-b6a6-414e-b055-235752513cfb`):**
  - Backups pré-saneamento gerados sob TLS 1.3 (`seaf_gestao_hml_test-pre-saneamento.sql` `11.809.961` bytes SHA-256 `2f2db324e8cdb11467bc466c725f6da9063665960cb1c4e3d90ecedcb0f8fd56`; `seaf_hml_ref_block02-pre-saneamento.sql` `8.672.151` bytes SHA-256 `ba7bb2b409473c22673115fbd8be8d42f8b08949c36b6a8959cd0b1c55e2c592`).
  - `seaf_gestao_hml_test`: `13` contas sintéticas rotacionadas (Argon2id CSPRNG), `13` sessões revogadas, `0` tokens ativos, `13` eventos `SECURITY_CREDENTIAL_ROTATED`.
  - `seaf_hml_ref_block02`: `7` contas sintéticas rotacionadas, `0` sessões, `0` tokens, `7` eventos `SECURITY_CREDENTIAL_ROTATED`.
  - `seaf_gestao_hml` (principal): intocado (`0` correspondências).
  - **Revalidação pós-rotação:** `0` correspondências em `seaf_gestao_hml` (10 contas), `seaf_gestao_hml_test` (953 contas) e `seaf_hml_ref_block02` (611 contas); `0` sessões órfãs. Instância `3307` encerrada ao término.
- **Validação autenticada original (`encerramento-original-autenticado.json`):** concluída pelo Codex nos 4 perfis (`ADMIN_MASTER`, `SECRETARY`, `MANAGER`, `TECHNICIAN`), incluindo os 3 anexos físicos válidos e desativação integral das contas temporárias (`active=0`, `activeSessions=0`, `activeResetTokens=0`).
- **Anexos históricos e pendências institucionais:** `35` anexos ativos publicados (`3` objetos físicos validados, `32` pendentes de recuperação do storage histórico, `7` objetos históricos HML preservados separadamente); `5` divergências normativas e atualização retroativa permanecem como pendências institucionais.
