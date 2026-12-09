# Falhas preexistentes do backend

As cinco falhas foram reproduzidas em uma extração limpa de `dfd24ba` por `git archive`, executando `node --test backend/test/security/pre-deploy-hardening.test.js` sem acesso a banco. O teste focado produziu **4 aprovados e 5 falhas**. A bateria original produziu **637/642** e a bateria HML manteve as mesmas cinco falhas. O teste e o código funcional envolvido ficaram fora das alterações desta etapa.

| Teste em `backend/test/security/pre-deploy-hardening.test.js` | Esperado | Observado em `dfd24ba` | Causa provável confirmável no código | Impacto na HML e nos próximos SDDs | Proposta de correção para revisão |
| --- | --- | --- | --- | --- | --- |
| Linha 107 · image.controller define Cache-Control: private, no-store no download | 200, `private, no-store` e `nosniff` | 500 | A fixture retorna `body: Buffer`; o controlador usa `pipeline(result.stream, response)`. O stream necessário está ausente. | A regressão de cache e streaming de imagens fica sem cobertura neste teste. Importa para central de anexos e diligências. | Usar um stream como o serviço atual e conferir corpo e cabeçalhos em uma resposta autorizada. |
| Linha 151 · anexos legados: upload sem autorização (ADMIN_MASTER) retorna 403 e não grava em tmpdir nem storage | 403 `ATTACHMENT_UPLOAD_FORBIDDEN`, sem arquivos novos | `TypeError: receiveTaskFile is not a function` | O teste constrói `createAttachmentRouter` sem as dependências `taskFiles` e `receiveTaskFile` esperadas em `app.js`. | O caso não chega à política de autorização nem prova ausência de escrita. A central de anexos depende desse fluxo. | Montar a rota via app real com storage temporário e verificar autorização antes da recepção e da gravação. |
| Linha 179 · anexos legados: rotas por ID rejeitam parâmetro não-UUID com 400 | 400 para ID inválido | `TypeError: receiveTaskFile is not a function` | Mesma mudança no contrato de construção do roteador, antes do middleware de validação. | O caso não prova validação de parâmetro nas rotas que serão reutilizadas pela central de anexos. | Montar o app/roteador com dependências corretas e sessão válida. Manter a asserção 400 e conferir ausência de I/O. |
| Linha 200 · anexos legados: scanner habilitado falha fechado quando indisponível (503) | 503 `ATTACHMENT_SCANNER_UNAVAILABLE` | `TypeError: service.stage is not a function` | A fixture chama o método legado `stage` de `createAttachmentService`; a recepção usa o fluxo atual de arquivos de tarefa. | A indisponibilidade do scanner fica sem cobertura nesse caso. Deve ser comprovada antes dos SDDs de anexos e diligências. | Simular indisponibilidade no scanner usado por `createTaskFileService` e confirmar recusa segura e limpeza de temporários pelo fluxo de recepção. |
| Linha 228 · chat upload: usuário sem participação é bloqueado antes de gravar em disco e sem vazamento em tmpdir | 403 `FORBIDDEN`, sem escrita | 401 | O mock de sessão omite `lastActivityAt`, e a política encerra a sessão antes da validação de participação. | A ausência de gravação na recusa por participação permanece sem prova por este teste. Importa para chat, diligências e anexos. | Criar sessão atual e coerente com token e perfil; então conferir 403 por participação e ausência de I/O. Preservar também asserção separada de 401 para sessão encerrada. |

Os resultados mostram divergências nas fixtures e na montagem dos testes. A validação no fluxo real permanece necessária para afirmar o comportamento em execução com banco.

## Classificação antes das correções

A repetição sem banco em 2 de dezembro de 2026 apresentou as mesmas cinco falhas. As fixtures atuais não demonstram que haja defeito funcional em produção. Os casos das linhas 107, 151, 200 e 228 **bloqueiam o aceite de segurança dos fluxos que cobrem** até obter prova equivalente no caminho atual, por tratarem de cache privado, autorização antes de escrita, scanner em falha e participação no chat. A linha 179 permanece pendente como cobertura de validação de entrada e deve ser retestada antes de reutilizar essas rotas. Qualquer violação real confirmada será bloqueante para o fluxo afetado. As falhas e as propostas de correção continuam registradas e nenhum teste foi ajustado nesta rodada.

## Correções verificadas na branch homologacao

| Caso | Causa e correção | Evidência individual |
| --- | --- | --- |
| Cache de imagem | Fixture antiga retornava Buffer no campo `body`. Agora fornece stream ao controlador e mantém HTTP 200, cache privado e `nosniff`. | Aprovado |
| Upload ADMIN_MASTER | A migração para staging S04 retirou a checagem anterior. A rota restaura os perfis originais e o controle `canAdminCreateTask` antes da reserva. O teste usa `createApp` e confirma zero reservas e zero arquivos. | Aprovado |
| UUID de download | O roteador atual deixou de ligar `fileIdSchema` aos handlers por ID. Validação ficou antes de consultar/download/excluir o objeto. | Aprovado |
| Scanner indisponível | O teste chamava serviço removido. O caso foi movido para a fixture S04 e injeta falha no adaptador real do scanner. A rota de staging preserva o 503 e o código legado, com asserções de ausência de staging e limpeza física. | Aprovado |
| Participação no chat | Mock de sessão sem `lastActivityAt` não atingia a política de participação. Sessão fictícia agora válida, com 403 preservado e asserção de ausência de escrita. | Aprovado |

A reprodução anterior registrou 5 falhas. A execução individual posterior registrou 5 aprovados. A cobertura com MariaDB real permanece condicionada às migrações.

## Diagnóstico da integração real — 3 de dezembro de 2026

Nathan autorizou o diagnóstico e correções na manifestação recebida em 2026-12-03T12:56:28.3584270Z, vinculada ao SDD-HML-00-20261202. A janela já registrada continuava vigente, de 2026-12-03T12:27:32.1884334Z a 2026-12-03T20:27:32.1884334Z. Os testes conectados usam a instância 3307/330700 e o schema seaf_gestao_hml_test.

A linha de base foi de 71 testes aprovados, 32 reprovados e 6 cancelados. O [diagnóstico sanitizado](../../.artifacts/hml-mariadb/logs/SDD-HML-00-20261202-B-1.0.1-integracao-diagnostico3.json) registra as ocorrências por linha de teste. Além dos 38 casos abaixo, o arquivo registra a falha de preparação do Kanban separadamente.

| Grupo | Classificação | Dependências, regra e correção |
| --- | --- | --- |
| S04 | Configuração / infraestrutura | O app chama o armazenamento S04 antes da inspeção de MIME e publicação. Faltava provisionar o volume temporário, e seu caminho curto 8.3 divergia do caminho canônico exigido. A base de assinaturas também estava desatualizada. Configurados marcador, quota, diretório canônico e assinaturas ClamAV em cópia exclusiva da HML. |
| LEGADO | Incompatibilidade de testes antigos | O POST de criação retornava 201 no contrato antigo e 410 SUBTASK_CREATION_RETIRED no atual. O GET e os fluxos históricos foram preservados. A fixture registra a subtarefa histórica, testa a atribuição pela API e mantém cobertura de profundidade no trigger, replay, escopo e ciclo. |
| CONCLUSAO | Incompatibilidade de teste antigo | A antiga Fase 5 bloqueava a conclusão com subtarefas abertas. A regra vigente, documentada nas melhorias funcionais, permite concluir a principal mantendo a subtarefa histórica. O cenário percorre ambas as verificações. |
| RECUPERACAO | Preparação de dados | A resposta de recuperação é 202; o token e a notificação exigem endereço ativo e verificado que coincida com o login atual. As fixtures verificam somente os endereços fictícios usados pelo cenário. Transporte local JSON, sem SMTP externo. |
| INDICADORES | Incompatibilidade de testes antigos | O contrato vigente autoriza ADMIN MASTER, Secretário e Gestor, e recusa Técnico. Os testes agora verificam esses papéis e mantêm as asserções de escopo do Gestor e do Técnico. |
| KANBAN | Preparação / autorização / regressão funcional | Antes dos seis casos, o hook recebeu 403 ao criar tarefa como ADMIN MASTER sem a exceção explícita. A opção foi habilitada somente na fixture. Após o hook, o filtro também revelou uso do campo legado para RUNNING_CLOCK. A consulta passa a usar prazo de aceite ou execução conforme estado, sem alterar o escopo ou as três colunas. |
| TAREFAS | Preparação / autorização | O teste de justificativa usa a exceção explícita de criação ADMIN no app isolado. O cancelamento passa a enviar chave idempotente, exigida antes do guard de autoria. A permissão dos perfis segue o contrato da API. |
| RELOGIO | Preparação de dados | A atribuição histórica omitia assignedAt, obrigatório no Prisma. A factory preenche a data e o teste chega à verificação de prazo e calendário da atribuição. |
| PUBLICACAO | Incompatibilidade de teste antigo | O callback de promoção antigo deixou de ser usado. A falha injetada agora ocorre na verificação do objeto no momento da publicação. O cenário verifica erro seguro 503, ausência de metadados e remoção do arquivo temporário. |

A [decisão funcional vigente](../SEAF-MELHORIAS-FUNCIONAIS.md) documenta a descontinuação do POST de subtarefas, a conclusão independente da tarefa principal e a criação excepcional por ADMIN MASTER.

| Arquivo e linha originais | Cenário | Esperado → observado | Grupo |
| --- | --- | --- | --- |
| attachments.test.js:27 | promove staging inicial, persiste checksum e entrega conteúdo protegido | HTTP 201 → 503 | S04 |
| attachments.test.js:33 | nega acesso anônimo e IDOR de anexos e listagem fora da equipe | HTTP 201 → 503 | S04 |
| attachments.test.js:40 | staging de outro usuário não pode ser reivindicado | HTTP 201 → 503 | S04 |
| attachments.test.js:44 | staging expirado não pode ser reivindicado | HTTP 201 → 503 | S04 |
| attachments.test.js:48 | replay não duplica anexos e staging utilizado não pode ser reutilizado | HTTP 201 → 503 | S04 |
| attachments.test.js:54 | recusa conteúdo incompatível com extensão sem registrar staging | HTTP 422 → 503 | S04 |
| attachments.test.js:59 | anexo de execução exige aceite e versão atual, depois fica disponível | HTTP 201 → 503 | S04 |
| auth-stabilization.test.js:79 | quatro perfis mantêm permissões, ADMIN sem acesso gerencial e Gestor sem IDOR entre equipes | HTTP 403 → 200 | INDICADORES |
| auth-stabilization.test.js:90 | recuperação de senha enfileira token cifrado; Nodemailer local entrega link e reset revoga sessões | Token/outbox após HTTP 202 → token ausente | RECUPERACAO |
| auth-stabilization.test.js:111 | novo pedido invalida o anterior e token expirado não altera a senha | Token/outbox após HTTP 202 → token ausente | RECUPERACAO |
| auth-stabilization.test.js:125 | falha da entrega de recuperação conserva retry e não registra token no erro | Token/outbox após HTTP 202 → token ausente | RECUPERACAO |
| kanban.test.js:50 | Secretário e Gestor consultam equipes no escopo e a coluna pessoal referencia a mesma tarefa | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| kanban.test.js:61 | Técnico vê somente atribuições próprias e entregas; ADMIN pessoal não recebe tarefas gerenciais | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| kanban.test.js:74 | busca, equipe, responsável, prioridade, status e prazo combinam sem substituir restrições | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| kanban.test.js:84 | rejeição/reatribuição não permitem recuperar tarefa alheia por filtros ou IDOR | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| kanban.test.js:93 | leituras repetidas não duplicam tarefas, ciclos nem auditoria | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| kanban.test.js:100 | eventos reais de atribuição, aceite e rejeição podem produzir notificações idempotentes | Cenário deveria rodar → cancelado no hook HTTP 403 | KANBAN |
| phase5.test.js:81 | cria subtarefa atribuída e reutiliza aceite e conclusão | HTTP 201 → 410 | LEGADO |
| phase5.test.js:96 | bloqueia subtarefa de segundo nível | Subtarefa disponível → HTTP 410 no POST prévio | LEGADO |
| phase5.test.js:107 | bloqueia conclusão da principal enquanto há subtarefa ativa | HTTP 201 → 410 | CONCLUSAO |
| phase5.test.js:118 | mantém consistência no cancelamento simultâneo da principal e subtarefa | Subtarefa disponível → HTTP 410 no POST prévio | LEGADO |
| phase5.test.js:162 | não reabre automaticamente subtarefas do ciclo anterior | Subtarefa disponível → HTTP 410 no POST prévio | LEGADO |
| phase5.test.js:178 | isola subtarefas entre equipes e bloqueia manipulação de IDs | Subtarefa disponível → HTTP 410 no POST prévio | LEGADO |
| phase5.test.js:190 | reutiliza devolução e prorrogação na subtarefa | Subtarefa disponível → HTTP 410 no POST prévio | LEGADO |
| phase5.test.js:211 | mantém criação de subtarefa idempotente | HTTP 201 → 410 | LEGADO |
| phase6.test.js:118 | envia, lista e recupera imagem válida sem expor a chave física | HTTP 201 → 503 | S04 |
| phase6.test.js:132 | reutiliza o fluxo protegido em subtarefas | HTTP 201 → 410 | LEGADO |
| phase6.test.js:159 | rejeita assinatura divergente, extensão proibida e arquivo acima de 10 MB | HTTP 422 → 503 | S04 |
| phase6.test.js:166 | serializa onze uploads simultâneos e conserva no máximo dez ativos | 10 aceitos → 0 | S04 |
| phase6.test.js:174 | nega acesso externo, upload alheio e remoção por outro autor | HTTP 404 → 503 | S04 |
| phase6.test.js:188 | faz remoção lógica auditada e mantém o arquivo físico | Imagem preparada → HTTP 503 no upload prévio | S04 |
| phase6.test.js:204 | preserva leitura histórica e bloqueia upload ou remoção em ciclo encerrado | Imagem preparada → HTTP 503 no upload prévio | S04 |
| phase6.test.js:223 | compensa metadados quando a promoção do storage falha | HTTP 500 → 503 | PUBLICACAO |
| phase6.test.js:240 | ignora nome manipulado e persiste somente chave interna segura | HTTP 201 → 503 | S04 |
| phase8.test.js:40 | bloqueia Técnico e ADMIN MASTER inclusive no acesso direto | HTTP 403 → 200 | INDICADORES |
| running-clock.test.js:107 | fixture LEGACY_CALENDAR preserva prazo absoluto e calendário histórico | Atribuição histórica criada → fixture rejeitada antes da API | RELOGIO |
| tasks.test.js:12 | permite Secretário global e exige justificativa do ADMIN MASTER | HTTP 422 → 403 | TAREFAS |
| tasks.test.js:20 | somente o criador original pode editar ou cancelar a tarefa (403 para não criadores) | HTTP 403 → 400 | TAREFAS |

### Validação e estado final

Integração oficial: **109/109 aprovados**, zero falhas, zero cancelamentos e zero ignorados nos 13 arquivos, contra 71/32/6 na linha de base.

- Focados: 50/50 nos contratos e fixtures, incluindo os seis cenários do Kanban. Os 16 casos de anexos e imagens passaram após o provisionamento do S04 e da base de assinaturas. Quando o processo de imagens permaneceu aberto após esses casos, a fixture foi ajustada para aguardar a limpeza assíncrona dos uploads antes de desconectar. O teste de encerramento isolado e a campanha oficial completa passaram após esse ajuste.
- O caso de onze uploads concorrentes mantém uma análise real de ClamAV por arquivo. O app de teste enfileira os processos de análise para alcançar a quota de dez imagens sem testar a saturação do scanner no mesmo cenário. O runtime conserva seus limites. Os testes de segurança do backend continuam cobrindo a indisponibilidade do scanner e as falhas de limpeza e reconciliação.
- Backend 662/662, frontend 261/261, regressão B e isolamento 30/30, integridade MariaDB 6/6 dentro da campanha real. Prisma Validate e Generate e build aprovados. ESLint com zero erros e sete avisos preexistentes no frontend.
- As fixtures usam identidades sintéticas e volumes próprios por processo, simulador local de e-mail e chaves separadas. Os grupos passaram isoladamente e dentro da campanha. A limpeza do volume aguarda os uploads antes da desconexão. Os dados de teste remanescentes ficam no schema de testes com IDs próprios. Nenhum reset ou remoção de schema foi necessário.
- Arquivos de código modificados: backend/src/modules/tasks/task.service.js, backend/testing/integration/context.js e fixtures.js. Testes atualizados em backend/test/integration: auth-stabilization.test.js, kanban.test.js, phase5.test.js, phase6.test.js, phase8.test.js e tasks.test.js. A configuração local está no .env da HML, no marcador S04 e na base privada do ClamAV. Evidências e logs sanitizados permanecem em .artifacts.
- As regras de autorização, autoria, transição e depreciação de rotas permanecem as mesmas. A correção em produção do código da branch HML se limita à coluna de prazo consultada nos filtros. O guard B-1.0.1, os hashes de migração e o transporte S07 foram conferidos. O worktree original permaneceu limpo.

| Artefato | SHA-256 |
| --- | --- |
| alternativa-b-teste-validado.json | 361059d627362c172c6eadac8d41f88234e3d80b0dc5fcc9f5190a1b538cc280 |
| alternativa-b-integracao.log | 5cb3ca3ef7a39f5f76679339f25c7df59b227ea7000ca9188f7843100796357c |
| sdd00-integracao-final.json | e975856ebf126d07777a854fe5bdd3d1b02c8ac59624897161c25362fe3936db |

A campanha aguarda aceite expresso de Nathan. O estado final foi sondado em 2026-12-03T13:22:04.788Z. O banco de testes tem 14 migrações e 38 triggers com o definidor esperado. O login DDL continua bloqueado. O banco principal permanece vazio. A nova rodada se limitou aos testes e à validação, com administração em TLS 1.3 na instância 3307/330700.

## Limitações observadas na homologação — 3 de dezembro de 2026

Nenhum defeito funcional novo foi confirmado na base fictícia. Os itens abaixo são limitações deliberadas do ambiente, do contrato vigente ou do roteiro, e não falhas da aplicação.

| Item | Comportamento observado | Classificação e tratamento |
| --- | --- | --- |
| Criação de subtarefa | `POST` de subtarefa retorna 410 `SUBTASK_CREATION_RETIRED`; leitura e ciclos históricos continuam disponíveis. | Descontinuação intencional documentada em [Melhorias funcionais](../SEAF-MELHORIAS-FUNCIONAIS.md). O fluxo não foi recriado na HML. |
| Comentário legado | `POST` de comentário retorna 410. | Rota descontinuada pelo contrato atual; a leitura histórica permanece. |
| Atraso natural | Os prazos mínimos são de 60 minutos para aceite e 720 minutos para execução. O roteiro não aguardou o relógio real para produzir um registro atrasado. | Cobertura mantida pelos testes de integração e pelas regras de prazo; não é defeito. |
| Recuperação de senha | O pedido responde 202 genérico, mas a entrega não ocorre com `MAIL_ENABLED=0`. O outbox retenta e registra `FAILED` após cinco tentativas. | Limitação intencional do modo de teste. Nenhuma senha foi redefinida e nenhum endereço real foi usado. |
| Limitador de login | Após dez tentativas em quinze minutos por IP e por conta, a API responde 429. | Proteção esperada. O estado é em memória e foi reiniciado com o backend; não afeta os dados. |
| Sondagem de sessão no login | O navegador registra respostas 401 ao verificar a sessão antes do login. | Comportamento esperado da tela de login; não houve erro de aplicação nos cenários visuais. |
| Conta de consulta do HeidiSQL | A conta exclusiva disponível é `seaf_hml_app@127.0.0.1`, com DML somente em `seaf_gestao_hml`. Não foi provisionada conta exclusivamente de leitura nesta rodada. | Usar apenas `SELECT` na sessão de consulta. Uma conta read-only exige autorização e provisionamento separados. |
| Outbox de recuperação | Duas entregas esgotaram as cinco tentativas e estão `FAILED`; os outros 33 eventos foram processados. | Consequência esperada de `MAIL_ENABLED=0`; não bloqueia os demais fluxos. |
| Evidência visual | Os 7 cenários registraram 35 telas, mas páginas compartilhadas reutilizam o mesmo arquivo, totalizando 20 arquivos distintos. | O JSON preserva cada cenário; as capturas foram revisadas localmente sem dados sensíveis. |

As contagens finais observadas foram 44 notificações, 44 entregas simuladas `SENT`, 109 eventos de auditoria, 35 eventos de outbox, 3 solicitações de tarefa, 1 intervalo de pausa, 2 alterações de prazo e 2 arquivos de tarefa publicados. A validação funcional aprovou 32 de 32 verificações. [Relatório consolidado](VALIDATION-REPORT.md#conclusão-da-homologação-com-dados-fictícios--3-de-dezembro-de-2026)
