# FLUXO — Bloco 01

## Estado final para transferência — 08/12/2026

- **Homologação técnica e aprovação pessoal concluídas.** A campanha conectada em `seaf_gestao_hml_test` aprovou **14 suítes e 117 testes**. A última execução offline aprovou **972 testes** (709 no backend e 263 no frontend), além do build e da validação Prisma.
- **M22 concluída nos dois bancos HML** da instância dedicada 3307. `seaf_gestao_hml` e `seaf_gestao_hml_test` têm **22 migrações concluídas**. O aceite do principal está documentado em [ACEITE-M22-DILIGENCIAS-S07.md](ACEITE-M22-DILIGENCIAS-S07.md).
- **Integração ao projeto original e M22 na instância original pendentes.** Na máquina de origem, obtenha `origin/homologacao` e siga a seção **Execução na máquina de origem** do [plano de integração](PLANO-INTEGRACAO-ORIGINAL.md#execução-na-máquina-de-origem). Identifique o checkout e a base reais, confira o histórico, preserve configuração e armazenamento e valide os backups. Qualifique o executor para o destino e obtenha o aceite S07 específico antes de qualquer DDL. A ramificação `main` fica fora da integração.
- **Sete anexos históricos pendentes.** Recupere os objetos físicos na origem e preserve os metadados. Configurações locais, credenciais, chaves TLS privadas, arquivos de armazenamento, dumps e evidências em `.artifacts/` ficam fora do Git. Se precisar transportar o runtime HML, use um canal protegido para o material necessário. O armazenamento HML incompleto fica separado do armazenamento original.

As seções abaixo registram checkpoints históricos, incluindo estados intermediários anteriores à aprovação e à aplicação no principal.


## Retomada na nova máquina — 05/12/2026

O checkpoint transferido é `e7ca431623aba5e4f1bf411880d027c81262e9b0`, branch `homologacao`. HML-00 e Bloco 01 foram encerrados na origem, com 15 migrações nos dois destinos e aceite no [registro do Bloco 01](APROVACAO-BLOCO-01.md). O ponto de retomada é a campanha independente dos HML-04 a 07, com foco no HML-07. As seis migrações candidatas do Bloco 02 foram qualificadas apenas na referência descartável. Prazo-alvo informado: 07/12/2026.

### Inventário offline e limites

- Dump da referência `seaf_hml_ref_block02`, MariaDB 10.11.16. Tamanho de 7.831.732 bytes e SHA-256 `51e661529cf5bcad6cb3d6b1ece99b7de6c5d95c7b62318ade9021a138efee66`, idêntico ao registro da transferência. Original preservado.
- O SQL contém 60 tabelas, 236 declarações de índices incluindo chaves primárias, 119 FKs, 37 cláusulas CHECK e 37 triggers com definer `root@127.0.0.1`. O inventário histórico cita 279 constraints e diverge na contagem de índices. Charset padrão `utf8mb4` e collation `utf8mb4_unicode_ci`. Ausência de `USE`, DDL de banco e referências explícitas a outros schemas. Há 60 `DROP TABLE IF EXISTS`, locks e desativação temporária de verificações de FK e unicidade. Qualquer restauração futura exige destino vazio e verificação explícita de órfãos. A diferença entre 37 gatilhos exportados e 38 previstos no plano permanente permanece aberta.
- As 21 entradas concluídas e sem rollback correspondem às 14 migrações base, ao incremental de links e às seis candidatas de deliberações, catálogo, vínculo processual, diligências, afastamentos e manifestações. Todos os checksums conferem com conteúdo local literal ou equivalente após ajuste de finais de linha. Nove comparações de bytes no checkout inicial exigiram LF ou CRLF, incluindo três hashes do histórico em CRLF. Manifestos e executor exigem os bytes fixados em cada pacote. Preservar checksums e históricos originais.
- As tabelas mapeadas no schema Prisma estão presentes e os campos dos 57 modelos gerados têm colunas correspondentes. A tabela de histórico, objetos ignorados pelo Client, colunas auxiliares e triggers exigem validação estrutural própria. A comparação offline não certifica comportamento, tipos em execução ou integridade dos registros.
- O dump preserva 720 tarefas, 167 equipes, 12 links, 2.231 eventos de auditoria e dados administrativos. Há 572 usuários de aplicação, sendo 529 ativos e 43 inativos. Os quatro perfis são Admin Master (93), Gestor (208), Secretário (86) e Técnico (185). Há registros de sessões, tokens de recuperação, notificações, entregas e outbox. Preservar a referência sem iniciar workers ou reaproveitar autenticação antiga. Usar credenciais e chaves novas para as fixtures, com `MAIL_ENABLED=0`.
- Os metadados incluem 133 arquivos de tarefa, 98 registros de imagens, 35 anexos legados e 49 uploads em staging, com possível sobreposição. Nenhuma chave inventariada foi localizada nas raízes candidatas consultadas. O SQL não entrega os binários do armazenamento privado, as chaves antigas, os backups autônomos dos dois bancos, nem o estado particular de cada um na origem.

### Ambiente e decisão

- A restauração de referência ocorreu na interação anterior em `127.0.0.1:3307`, Server ID `330700`, com TLS validado pelo cliente MariaDB. Foram observadas 21 migrações, 60 tabelas, 119 FKs e 37 triggers. O datadir está vinculado ao checkout `C:\fluxo`. Nenhuma restauração, conexão SQL ou DDL foi executada nesta etapa offline. Os bancos permanentes não foram recuperados e a porta 3306 segue separada.
- O clone dedicado em `C:\Projetos\Fluxo-HML` parte do mesmo commit. Os arquivos não rastreados `fix_args.ps1`, `gen_iniciar.cmd`, o SQL antigo e o stash anterior permanecem em `C:\fluxo`. Node 24.16.0, npm 11.13.0, Prisma 7.10.1, conector MariaDB 3.5.4 e MariaDB 10.11.16 instalados. Configuração Vite isolada em 5174, com proxy planejado para 3011. Backend e frontend HML não foram publicados. ClamAV e base de assinaturas local ainda não foram localizados e requerem qualificação antes de validar anexos.
- O guard compara o datadir com o caminho do checkout e aceita TLS no modo descartável. Nos destinos permanentes, o código atual exige `loopback`. Revisar a compatibilidade com TLS validado e o datadir em uma etapa offline antes da campanha permanente. Manter verificação de identidade, grants, privacidade do volume, RBAC, auditoria e bloqueio ao Prisma CLI conectado.
- Adotar B como recuperação dos destinos permanentes, com C para fixtures novas e A como fonte de comparação estrutural e funcional no descartável existente. Reconstituir primeiro a baseline 14 e o Bloco 01 até 15 em teste mediante executor e artefatos revisados e renovação das aprovações. Usar a referência para comparar estruturas e cenários, sem copiar o estado de autenticação, a fila de e-mails ou registrar migrações por inferência. Após testes e recuperação ensaiada, preparar aceite separado para o principal. Submeter o Bloco 02 como lote distinto.

### Estado por SDD

| SDD | Evidência e ponto de retomada |
| --- | --- |
| 00 Ambiente | Encerrado na origem. Reconstrução e readiness pendentes nesta máquina. |
| 01 Links | Bloco 01 homologado na origem. Regressão após recuperar a baseline. |
| 02 Anexos | Bloco 01 homologado na origem. Regressão com ClamAV, volume privado e novos arquivos sintéticos. |
| 03 Carga ativa | Bloco 01 homologado na origem. Revalidar elegibilidade, alerta e outbox interno. |
| 04 Deferimento | Implementado e parcialmente exercitado. Falta campanha independente de deliberação, complementação, reencaminhamento e anexos. |
| 05 Catálogo | Catálogo e vínculo implementados. Criação pelo Secretário e 403 para Gestor registrados. Cinco valores normativos, publicação oficial e atualização retroativa pendentes. |
| 06 Diligências | Fluxo base implementado. Campanha 1–3 com bloqueio da quarta, anexos, vencimento e escalonamento pendentes. |
| 07 Prazos | Relógio, suspensão e retomada implementados, com afastamentos e manifestação no candidato. Falta provar sobreposição, devolução, redistribuição e limites de prorrogação. |
| 08 E-mails e recebimento | Infraestrutura de e-mail/outbox e recebimento parcial no fluxo base. Sem aceite específico; entrega real desativada. |
| 09 Notificações e vencimentos | Notificações internas existentes. Agendamento e escalonamento de vencimentos pendentes. |
| 10 Kanban e dashboard | Kanban/dashboard existentes e correção de chave no checkpoint. Sem aceite do SDD completo. |
| 11 Homologação integrada | Campanhas anteriores parciais e Bloco 01 aceito. Regressão integral na nova máquina e aceite final pendentes. |

### Validação executada nesta máquina

- A leitura offline das tuplas e a checagem das 119 FKs exportadas encontraram zero referências órfãs e nenhuma tupla com quantidade de campos divergente. A verificação conectada após recuperação continua pendente.
- O ajuste local de finais de linha no clone dedicado fez os bytes corresponderem aos manifestos sem editar hashes ou conteúdo lógico. O `npm run check` passou com 685 testes de backend e 263 de frontend, build, Prisma Generate/Validate e lint com sete avisos. O Vite retornou HTTP 200 em `http://localhost:5174/login` em uma execução temporária. Backend, prontidão, login real e fluxos conectados não foram executados.
- Os planos locais `.artifacts/hml-recovery-baseline-plan.json` e `.artifacts/hml-recovery-block01-plan.json` foram gerados pelo executor em modo `Planejar` para o banco de testes. A baseline tem 14 migrações e 198 instruções. O Bloco 01 acrescenta uma migração. Esses planos servem à revisão, sem assinatura de autorização.

### Próximo passo

Revisar a compatibilidade TLS/guard e o datadir da instância para o clone dedicado. Submeter os planos gerados para `seaf_gestao_hml_test` ao DBA e à operação para autorização específica de destino, instância, cliente TLS, privilégios temporários e janela UTC, incluindo recuperação e revogação. O aceite de teste não libera o principal. Depois da autorização, verificar histórico, assinatura estrutural, FKs e órfãos antes de autenticação/RBAC, health/readiness, Kanban, links, anexos, carga ativa, deferimento, catálogo, diligências, suspensão e retomada. Registrar o resultado real antes de solicitar o aceite separado do principal ou do Bloco 02.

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

### Desacoplamento das Diligências, Extinção da Modalidade da Tarefa e Otimização Visual (HML) — 07/12/2026

- **Sincronização `e4a9903` no `C:\Projetos\Fluxo-HML` (`homologacao`):**
  - `AdvancedColorPicker.tsx` com largura responsiva `w-[min(270px,calc(100vw-1rem))]` e `max-h-[calc(100vh-1rem)]`.
  - `task-ui.tsx` com Paleta Personalizada renderizada via `createPortal(..., document.body)` (`z-[70]`) e clamp de viewport, além de compactação visual do cartão Kanban.
  - `TaskDetailModal.tsx` e `TaskDetailPage.tsx` com chaves únicas nos painéis (`links-${task.id}`, `deliberations-${task.id}`), eliminação da duplicação de `Links vinculados`, e remoção do campo extra `Justificativa administrativa` em `TaskLinksPanel.tsx`.
- **Extinção funcional da modalidade da tarefa & Diligências Universais:**
  - Removidos `TaskProcessFields` e `processInput` do `TaskCreateModal.tsx` e do `createTaskSchema` / `task.service.js`, tornando a criação de tarefas genérica e direta em grid de 2 colunas no desktop e 1 no mobile, com SIGADOC, Links vinculados e Anexos recolhíveis/compactos.
  - `diligence.routes.js`, `diligence.policy.js`, `task-administrative-indicators.js`, `outbox.scheduler.js` e `TaskDiligencesPanel.tsx` atualizados para diligências universais em qualquer tarefa `IN_PROGRESS` (com ou sem SIGADOC/processo administrativo), preservando RBAC (`ADMIN_MASTER` bloqueado), isolamento por equipe e extensões líquidas sem dupla contagem com licenças/devoluções (`netSuspensionMilliseconds`).
- **Migração #22 (`S07`, preparada e NÃO aplicada na `3307`):**
  - SQL em `backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql` + manifesto/executor `scripts/hml-migration-m22-diligences.mjs` (`M22-3307-1.0.0`) + [ACEITE-M22-DILIGENCIAS-S07.md](./ACEITE-M22-DILIGENCIAS-S07.md).
  - Aguarda confirmação formal de Nathan para aplicar na `3307` (`seaf_gestao_hml_test` -> `seaf_gestao_hml`), rodar a suíte integrada completa e capturar evidências visuais ANTES/DEPOIS.
- **Bloqueio S07 antes de DDL em `seaf_gestao_hml_test` (07/12/2026):** execução interrompida preventivamente sem DDL em `3307` devido à ausência de credencial/desbloqueio da conta `seaf_hml_ddl_test` (proibido uso de `root`), ausência de privilégio `TRIGGER` na conta runtime para gerar as duas exportações integrais com os 38 triggers, e `scripts/hml-migration-trust.json` com chaves Ed25519 `null` (`APROVACAO_PENDENTE`). Detalhes em [ACEITE-M22-DILIGENCIAS-S07.md](./ACEITE-M22-DILIGENCIAS-S07.md).
- **Resolução S07 para Migração #22 (`M22-3307-1.0.1`, 07/12/2026):** executor revisado para reutilizar integralmente o modelo homologado `B-1.2.1` (`reviewM22Approval` + senha via `stdin` JSON, eliminando a exigência acidental de Ed25519 em `hml-migration-trust.json`), qualificado para todas as 9 instruções SQL (`CREATE TABLE`, `ALTER TABLE`, `DROP INDEX`, `ADD UNIQUE INDEX`, `ADD CONSTRAINT`, `INSERT INTO`), com `4/4` testes aprovados em `hml-migration-m22.test.mjs`, `eslint` e `git diff --check` limpos. Aguarda aceite formal `M22-TESTE-20261207-R1` e execução pelo DBA do backup integral (2 exportações com 38 triggers) + desbloqueio temporário de `seaf_hml_ddl_test@127.0.0.1`.

### Interrupção Controlada e Transferência M22 — 07/12/2026

> **ESTADO DA HOMOLOGAÇÃO CONECTADA:** **NÃO CONCLUÍDA.** Trabalho interrompido de forma controlada para continuidade em outra máquina.

- **Branch / HEAD base antes do commit de transferência:** `homologacao` (base local `9e40318`, origem remota anterior `e7ca431`).
- **Alterações implementadas e parcialmente validadas:**
  - Sincronização `e4a9903` (Paleta Personalizada via Portal em `task-ui.tsx`, largura responsiva em `AdvancedColorPicker.tsx`, correção de chaves duplicadas em `TaskDetailModal.tsx` e `TaskDetailPage.tsx`, remoção de campo extra em `TaskLinksPanel.tsx`).
  - Extinção funcional da modalidade da tarefa (`TaskCreateModal.tsx`, `task.schemas.js`, `task.service.js`) e compactação visual de cartões Kanban, criação e detalhamento.
  - Diligências universais e parametrização de prazos `7 / 5 / 3` dias úteis em `diligence_rule_sets` / `diligence_rule_steps` (`diligence.routes.js`, `diligence.policy.js`, `task-administrative-indicators.js`, `outbox.scheduler.js`, `TaskDiligencesPanel.tsx`).
  - Migração #22 (`20261207150000_universal_diligence_rule_sets`, SQL SHA-256 `b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0`) + Manifesto (`ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b`) + Executor `M22-3307-1.0.3` (`297c0091a6791446bd085db78c8c356857d26501277505727070a9954798270e`) + `hml-schema-versioned.js` + `hml-migration-m22.test.mjs` (`4/4` offline) + `universal-diligences.test.js` (`5/5` offline).
- **Estado dos bancos (`127.0.0.1:3307`, TLS 1.3, `0` transações abertas):**
  - `seaf_gestao_hml_test`: **22 migrações concluídas**, `62` tabelas, `38` triggers, `0` órfãos, auditoria append-only `SQLSTATE 45000` comprovada, `seaf_hml_ddl_test@127.0.0.1` revogada e em `ACCOUNT LOCK`.
  - `seaf_gestao_hml`: **21 migrações** (`60` tabelas, `38` triggers) — **Migração #22 ainda NÃO aplicada**.
  - Exportações integrais salvas em `C:\Projetos\Fluxo-Transferencia-M22\`:
    - `seaf_gestao_hml.sql`: `502.663` bytes, SHA-256 `86fefb49ca1d5a916323875603f42caabae6fc9d458a4d98efa242e30982cc5e` (`21` migrações, `60` tabelas, `38` triggers).
    - `seaf_gestao_hml_test.sql`: `11.806.586` bytes, SHA-256 `654964e6e34ed9a67c25d460cfc71ee02aab6f28aa7c85e6c6a3ee2b1ee9998f` (`22` migrações, `62` tabelas, `38` triggers).
- **Estado das 14 suítes de integração conectada em `seaf_gestao_hml_test`:**
  - **Aprovadas (7):** `attachments.test.js` (8/8), `auth-authorization.test.js` (9/9), `auth-stabilization.test.js` (9/9), `kanban.test.js` (6/6), `mysql-integrity.test.js` (6/6), `phase4.test.js` (8/8), `phase5.test.js` (10/10).
  - **Reprovada (1):** `bloco02-sdd04-10.test.js` — erro HTTP `500` (esperado `201`) nas linhas `210` e `387` em `POST /api/v1/tasks/:taskId/diligences` (provável falha interna na rota ao criar rascunho de diligência após o desacoplamento/Migração #22).
  - **Interrompida (1):** `phase6.test.js`.
  - **Não executadas (5):** `phase7.test.js`, `phase8.test.js`, `phase9.test.js`, `running-clock.test.js`, `tasks.test.js`.
- **Estado dos serviços:** MariaDB `3307`, backend `:3011` e frontend `:5174` ativos neste computador; `C:\Projetos\Fluxo` e MariaDB `3306` intocados.
- **Próxima ação exata na outra máquina:**
  1. Restaurar `seaf_gestao_hml.sql` e `seaf_gestao_hml_test.sql` + artefatos externos (`ca.pem`, `server.pem`, `server.key`, `.env`, `storage`).
  2. Investigar e corrigir o HTTP `500` em `POST /api/v1/tasks/:taskId/diligences` (`bloco02-sdd04-10.test.js` linhas `210` e `387`) e adicionar teste conectado dedicado às diligências universais.
  3. Reexecutar todas as **14 suítes de integração conectada** em `seaf_gestao_hml_test`.
  4. Após 14/14 aprovadas, formalizar o aceite S07 separado para `seaf_gestao_hml`, aplicar a Migração #22 no principal, reiniciar `:3011`/`:5174` e concluir a homologação visual em Chrome (`1440×900`, `1366×768`, `768×1024`, `390×844`).

## Retomada local M22 — 08/12/2026

A campanha conectada terminou com 14 suítes e 117 testes aprovados. O principal permanece em 21 migrações e o teste em 22. Consulte [VALIDATION-REPORT.md](VALIDATION-REPORT.md#retomada-m22-nesta-máquina--08122026) e a minuta `.artifacts/m22-principal-aceite-pendente.json`. O próximo passo requer autorização específica para a janela S07 no banco principal.

## M22 no principal e entrega para validação — 08/12/2026

O aceite `M22-PRINCIPAL-20261208-R1` foi executado e verificado em `seaf_gestao_hml`. Principal e teste estão com 22 migrações. A aplicação está em http://localhost:5174 com API local 3011. A campanha pós-M22 e as métricas do Chrome estão no [VALIDATION-REPORT.md](VALIDATION-REPORT.md). Os dados históricos dos sete anexos sem objeto físico foram preservados. A validação pessoal e a eventual integração ao projeto original permanecem pendentes. As alterações estão locais na branch `homologacao`.

## Aprovação pessoal e preparação da integração — 08/12/2026

Em 08/12/2026, o responsável confirmou a validação pessoal e aprovou a extinção da modalidade, a classificação administrativa opcional, as diligências universais com prazos de 7/5/3 dias úteis, suspensão e retomada do prazo, três diligências por ciclo e a revisão do Kanban, da criação e do detalhe. Autorizou a consolidação da homologação e a preparação da integração. O DDL em 3306 exige aceite S07 específico.

A base documentada de origem e a instância local homônima têm históricos distintos. Consulte [PLANO-INTEGRACAO-ORIGINAL.md](PLANO-INTEGRACAO-ORIGINAL.md). Os sete objetos físicos de anexos históricos seguem pendentes de transferência.
