# Relatório de validação

Data local — 2 de dezembro de 2026, com continuidade em 3 de dezembro de 2026. Revisão de origem — `dfd24ba`.

| Requisito | Status | Evidência |
| --- | --- | --- |
| Diagnóstico e preservação | CONCLUÍDO | Worktree original limpo. `feature/kanban-refactor` em `dfd24ba` e `main` em `e0cfb84`. Consultas de diagnóstico aos bancos originais foram somente de leitura. |
| Worktree e branch | CONCLUÍDO | `git worktree add -b homologacao C:/Projetos/Fluxo-HML dfd24ba`. As alterações estão no worktree HML para revisão. |
| Bancos e contas exclusivas | CONCLUÍDO | Na instância dedicada em `127.0.0.1:3307`, os dois bancos estão ativos e vazios em `utf8mb4` / `utf8mb4_unicode_ci`. As contas só acessam seu próprio schema. As contas históricas na 3306 seguem bloqueadas. |
| S07 | CONCLUÍDO | `npm run db:migrate:deploy` recusado pelo bloqueio original, sem execução de migrações. |
| Migrações e integridade | BLOQUEADO | 0 de 14 migrações aplicadas. A verificação offline do schema passou. Histórico, estrutura efetiva e triggers HML dependem do provisionamento aprovado. |
| Isolamento da aplicação | PARCIALMENTE CONCLUÍDO | Testes com dados em memória verificaram cookie de refresh, recusa de destinos, concessões expansivas, caminhos próprios e simulador sem SMTP. A validação rejeitou também uma configuração apontando para o banco original e outra com SMTP habilitado. A sessão real, upload e notificação com MariaDB ficaram bloqueados. |
| Faixa HML | CONCLUÍDO | Chrome headless via Playwright no login com 390 e 1280 px, sem overflow. Página de equipes com sessão de técnico simulada. Capturas revistas localmente. |
| PowerShell | CONCLUÍDO | Validação estática aprovada, com recusa de 3306. MariaDB HML parou e reiniciou sem afetar a 3306. Frontend respondeu HTTP 200 após reinício. |
| Backend e health | BLOQUEADO | `Start-Hml.ps1` verificou o banco dedicado e recusou o backend por ausência do histórico de migrações aprovado pela S07. |
| Execução simultânea | PENDENTE | O original estava desligado. O seu backend possui worker e reconciliação com possíveis gravações; não foi iniciado. |
| Dados fictícios e fluxos reais | BLOQUEADO | Roteiro preparado. Seed, bootstrap, os quatro logins, RBAC, tarefas, encaminhamento, aceite/rejeição, Kanban, histórico, devolução, prorrogação, calendários, subtarefas e auditoria reais dependem de schema operacional. |
| Prova de tarefa exclusiva | BLOQUEADO | Nenhuma tarefa pôde ser criada em HML. As duas contas na 3307 receberam erro 1044 ao selecionar o schema HML da outra conta, os nomes protegidos e `test`, entre outros. [Evidência de isolamento](DATABASE-ISOLATION.md) |
| Testes de integração | BLOQUEADO | A execução real de `npm run test:integration` encerrou com código 1 antes das fixtures. O executor confirmou ausência do histórico no servidor dedicado. O executor HML exige identidade, privilégios, ordem, checksums e assinatura de estrutura. Os testes E2E com banco e a campanha real de chat ficaram fora da rodada. |
| ESLint, build e testes sem banco | CONCLUÍDO | ESLint com 0 erros e 7 avisos existentes. Build, Prisma Validate e geração do Prisma Client aprovados. Frontend 261/261, backend 654/654, executor 8/8 e isolamento 102/102. |
| Documentação e preparação para os demais SDDs | CONCLUÍDO | Dez documentos disponíveis. A configuração local com segredos está ignorada e tem ACL restrita. |

## Execução e evidências

- Na rodada anterior, o provisionamento em `127.0.0.1:3306` incluiu `SELECT DATABASE()`, `@@port`, `VERSION()`, checagem de recursos existentes, criação dos novos schemas, contas e grants diretos. Bloqueio de ambas as contas e verificação de recusa de login. Nenhuma carga institucional foi copiada.
- Comandos de dependências e código incluíram `npm ci --no-audit --no-fund`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run lint`, `npm run build`, `npm run test`, `node --test backend/test/security/hml-isolation.test.js` e `git diff --check`.
- A comparação de backend executou `node scripts/run-safe-tests.js` em uma extração de `git archive dfd24ba` sob `.artifacts`. O resultado original foi 637/642. As cinco falhas reincidentes estão em `test/security/pre-deploy-hardening.test.js`, linhas 107, 151, 179, 200 e 228. Os logs locais estão em `.artifacts/hml-test-confirmed.log` e `.artifacts/hml-baseline.log`.
- A verificação visual usou somente Chrome local. Capturas em `.artifacts/hml-login-390.png`, `.artifacts/hml-login-1280.png` e `.artifacts/hml-authenticated-fixture.png`. A sessão da última captura foi interceptada no navegador. A faixa não introduz controles ou estados novos para a auditoria de interação.

- Na continuidade, a instância `127.0.0.1:3307` foi inicializada com os binários locais do MariaDB, com conta administrativa dedicada e privilégio `SHUTDOWN` separado. As sondas de identidade e acesso usaram o transporte protegido do projeto. [Banco dedicado](DATABASE-ISOLATION.md)
- A reprodução focada das cinco falhas em `dfd24ba` foi registrada em `.artifacts/hml-baseline-known-issues.log`. [Análise das falhas](KNOWN-ISSUES.md)

## Inventário SHA-256 das migrações

Os hashes abaixo são dos arquivos `migration.sql` presentes neste worktree. Este inventário é somente leitura e não representa histórico aplicado.

| Migração | SHA-256 |
| --- | --- |
| 20261111170000_init_persistence | a5a4c2f4f6244de5fa12c2a6cba289c820ff202190a08cd964e32ef0279c18db |
| 20261111171000_add_integrity_constraints | 4a126d353386b6b566164276c538727345bb9793dc2de425179811f64d97466d |
| 20261112110000_calendar_history_guards | c7c3e1e34938419397a0a26168e008194155914ba841154d757c614728c9b151 |
| 20261112233000_auth_mfa_sessions | 00c45f1fdbbcb8edd944e136948cf111e66008ef88e8620fc37ac733db27426c |
| 20261113001000_retire_mfa_preserve_history | 4a5e47d5c76b3a05855d3946ffa402eec24280d2ceaf6655985de15a74832d72 |
| 20261113120000_running_clock_attachments | 83cac05665079bdddc1d6dbd7ffd97267a91d44771849ca8faf2ef1de18fb4de |
| 20261117120000_add_user_task_preferences | 45233c140c287a9fc16ac2ba07b0c349f7e23277958b6ef79691ebafe6a7ab28 |
| 20261117200000_add_task_comments | 46866f39049373971eb88137d2156cb85cba4d97b2b30590df9b624411c67aa2 |
| 20261118140000_add_sigadoc_process_to_tasks | 6b2bf1d66afae07f9a6ab65a3f6848788c63922eab19a5ffae9e4c4920b51f2d |
| 20261122020000_add_task_chat_module | 1291fcfcf5f90118978389cb0c911f5da0f42135c2466f4bc2c1d3c746f23472 |
| 20261123010000_add_chat_attachment_staging | e8e5b4524d85b7f752ac5338d71eccf3fdca54b25fa8cedee659d6f807e3c7f4 |
| 20261127120000_bind_password_recovery_to_verified_email | 3cb2105c78bd1a197c78bdc62ec98bc2b88a8299eb364be0973c6d4df08bdb74 |
| 20261127130000_secure_task_files | bf848899f83e446afc023a42a46d62d1fe14d986a4ba3954a8eab88d5bc8d55f |
| 20261127140000_session_inactivity | c0116e82b2fcc5a2612167ad9f41f4948f1cdf2da2464f251ca1d9774675bc83 |

## Rechecagem para aprovação da S07

Em 2 de dezembro de 2026, as duas contas passaram na sonda de identidade na `3307`. Ambos os schemas continuam sem tabelas e sem migrações aplicadas, com TLS do servidor desabilitado. Frontend HTTP 200 e porta 3011 sem listener. Os resultados de Prisma Validate, Prisma Generate, build, ESLint (0 erros, 7 avisos), frontend (261/261), backend (641/646) e isolamento (102/102) repetiram a rodada anterior. As cinco falhas do backend são as registradas em [Falhas conhecidas](KNOWN-ISSUES.md). O procedimento de DDL, a prontidão do backend e todos os testes que dependem de gravações HML aguardam a [aprovação formal](MIGRATION-APPROVAL-PLAN.md).

## Implementação offline do executor

- Planejamento verificou 14 hashes e 198 instruções por schema. A execução real foi recusada antes de ler credenciais com `APROVACAO_PENDENTE`.
- Oito casos do executor passaram, incluindo TLS com certificados descartáveis e simulação de identidade, grants, concorrência, histórico e parada no primeiro erro.
- Os cinco testes anteriormente falhos passaram individualmente. A bateria completa de backend passou em 654/654 e a de frontend em 261/261.
- CSR verificado com SAN IP `127.0.0.1`. Ativação, migração, backend, seed e validações reais seguem pendentes. Não houve DDL nesta etapa. [Executor](EXECUTOR-MIGRACOES.md) · [Registro](REGISTRO-APROVACAO.md)

## Alternativa B implementada

A rotina B-1.0.0 leu 14 migrações e 198 instruções por banco. Cinco testes offline novos passaram. O backend passou em 659/659, o frontend em 261/261 e a bateria focada de isolamento e migrações em 115/115 (102 de isolamento, oito da alternativa A e cinco da B). ESLint ficou em zero erros e sete avisos preexistentes. Prisma Validate, Generate e build passaram.

A cadeia candidata HML B e o SAN IP 127.0.0.1 foram verificados offline. A CA e o certificado foram preparados em área ignorada e protegida. O MariaDB em 3307 permaneceu ativo e o frontend em 5174 respondeu HTTP 200. A instância 3306 continuou com o mesmo PID observado e a porta 3011 permaneceu sem listener. Não houve ativação de TLS nem DDL. Permanecem 0/14 migrações em cada schema.

Pendência única de liberação: aceite conjunto do DBA e da operação conforme o registro B. A homologação TLS real, o DDL, os testes de integração, os usuários fictícios e a prova de isolamento por tarefa permanecem pendentes. [Procedimento B](ALTERNATIVA-B.md) · [Registro conjunto](REGISTRO-APROVACAO-B.md)

## Validação da finalização do SDD-HML-00

Em 2 de dezembro de 2026, a liberação operacional da B-1.0.0 permaneceu pendente. O registro local estava ausente e `Diagnosticar` retornou `APROVACAO_PENDENTE` antes da leitura de credenciais do executor. `Planejar` verificou 14 hashes e 198 instruções por banco. O OpenSSL validou offline a cadeia candidata, o SAN IP `127.0.0.1` e a correspondência da chave com o certificado, válido até 1º de janeiro de 2027 às 17h06 UTC.

| Verificação | Resultado nesta rodada |
| --- | --- |
| `seaf_gestao_hml_test` | 0/14 migrações, zero tabelas |
| `seaf_gestao_hml` | 0/14 migrações, zero tabelas |
| MariaDB HML | As duas contas passaram nos controles de identidade e grants. ID 330700, MariaDB 10.11.16, `have_ssl=DISABLED`, `log_bin=OFF`. |
| Frontend e backend | Frontend HTTP 200 em `http://localhost:5174/login`. Porta 3011 sem listener. Health, readiness e autenticação real pendentes. |
| Testes sem banco real | Backend 659 aprovados, frontend 261 aprovados, zero reprovados. Reexecução focada de isolamento e migração 17/17, incluída no escopo do backend. |
| Validações de código | Prisma Validate e Generate, ESLint e build do frontend aprovados. ESLint com zero erros e sete avisos. |
| Isolamento do ambiente original | Worktree original limpo na revisão `dfd24ba03e1e6a9106488f1e3e193d33f6027e84` antes e depois. MariaDB original observado na porta 3306 com PID 33416. Nenhuma conexão com o banco original nesta rodada. |

A finalização ainda exige o aceite conjunto, a homologação TLS em sessão real, o lote e aceite em teste, o lote principal, a revogação de grants temporários com verificação dos triggers, o provisionamento da sessão de consulta, os dados fictícios e os testes reais. A prova por tarefa única fica para depois da criação da tarefa e requer autorização específica para consultar a instância original, pois esta rodada foi delimitada à porta 3307. [Registro B](REGISTRO-APROVACAO-B.md) · [Roteiro de integração](INTEGRATION-PLAN.md)

## Ativação e prova TLS da instância 3307

Após a declaração expressa de Nathan, foi instalada a CA B e seu certificado com SAN IP `127.0.0.1`. O supervisor reiniciou somente a instância HML, cujo PID passou de 5392 para 21972. A 3306 permaneceu com PID 33416 observado antes e depois. O worktree original permanecia limpo e somente a instância 3307 recebeu consultas.

O conector 3.5.4 verificou a cadeia e a identidade e negociou TLS 1.3 com cifra `TLS_AES_256_GCM_SHA384` na sessão administrativa e na sessão de uma conta temporária com `REQUIRE SSL` e apenas `USAGE`. A conta temporária foi removida após a prova. Foram observadas seis recusas: CA ausente, CA inválida, CA não confiável, SAN divergente, tentativa com TLS 1.1 bloqueada no cliente e sessão sem TLS rejeitada pelo MariaDB para a conta `REQUIRE SSL`.

O frontend em 5174 retornou HTTP 200 e a 3011 estava sem listener. As contas de runtime passaram nas verificações de identidade e grants. Cada schema ainda tinha zero tabelas e zero migrações. A B fica pendente de evidência de recuperação e da referência homologada de estrutura, triggers e privilégios. Integração real, seed, bootstrap, login real e testes finais aguardam as migrações. [Registro da decisão e da evidência TLS](REGISTRO-APROVACAO-B.md#decisão-administrativa-sdd-hml-00-20261202)

## Ensaio complementar de 3 de dezembro de 2026

A 3307 foi iniciada após arquivar dois marcadores de PID obsoletos, conferindo antes a ausência do processo e do listener. Durante o ensaio, a 3306 permaneceu com PID 21032 e a 3307 operou com PID 30280. O trabalho de banco se limitou à 3307/330700.

| Evidência | Origem e conferência |
| --- | --- |
| Referências | .artifacts\hml-mariadb\logs\SDD-HML-00-20261202-referencias-tentativa5.json. SHA-256 44a5a4af352b808773075f5e4bd8ca1f53d980892206a7db980a47043259ae66. Duas referências com 14 migrações e 198 instruções cada, 38 triggers com os definidores esperados e histórico verificado. |
| Recuperação | .artifacts\hml-mariadb\logs\SDD-HML-00-20261202-recuperacao-tentativa2.json. SHA-256 aaff1a451744253365825a59f2c12a914b15ebda7669d1047ff9e507a32545bb. Dump recuperado, 45 tabelas, 85 FKs, zero órfãos e assinaturas idênticas antes e depois. O DDL parcial persistiu após o rollback e foi removido na restauração. |
| Visibilidade | .artifacts\hml-mariadb\logs\SDD-HML-00-20261202-visibilidade-estrutura.json. SHA-256 0e46328eb176063375180373400d49535a77480cdf76ce3d83d131439824c3ba. O DBA e o Prisma com privilégios de aplicação viram 400 linhas em COLUMNS. A conta de DDL original viu 236. SELECT no schema igualou as assinaturas. |
| Grants e estado final | .artifacts\hml-mariadb\logs\SDD-HML-00-20261202-concessoes-final.json. SHA-256 e17ae24d8ab32135e620f3685d21341fd67e05e7757331d29287c9a0c4086930. REFERENCES foi necessário no ensaio e recusado pelo guard B com PRIVILEGIOS. As contas temporárias ficaram bloqueadas e sem grants de schema. Os dois destinos HML ainda têm zero tabelas. |

Após revogar os grants de migração e bloquear os definidores, o ensaio confirmou, com as permissões residuais necessárias, a recusa de alteração de auditoria e a limpeza da verificação de e-mail ao trocar o endereço. Os dois gatilhos também funcionaram no schema recuperado. Os grants residuais do ensaio foram retirados ao concluir a campanha descartável.

A alternativa B-1.0.0 permaneceu intacta. O JSON operacional aguarda resolução do bloqueio de REFERENCES. A integração real em seaf_gestao_hml_test e o aceite posterior seguem pendentes. [Registro B](REGISTRO-APROVACAO-B.md#resultado-do-ensaio-complementar-e-bloqueio-da-b-100)

## Revisão B-1.0.1 — regressão do guard de privilégios

Em 3 de dezembro de 2026, foram executadas 30 verificações locais com Node.js, todas aprovadas. A bateria cobriu REFERENCES permitido pelo manifesto, recusa em tabela não autorizada e em grant global, de schema inteiro, de outro schema ou excessivo. Também cobriu igualdade ao grant aprovado, REQUIRE SSL, identidade, expiração de janela, recusa da versão anterior, hash do manifesto, ordem, histórico, concorrência, parada na primeira falha e aceite antes do banco principal.

O conjunto de 14 tabelas extraído pela rotina coincidiu com as concessões registradas no ensaio real. O arquivo comum de política e o hash da alternativa A foram conferidos contra a cópia anterior. Os resultados terminam na validação local da revisão. A integração com o banco de testes aguarda o aceite técnico. [Registro da revisão](REGISTRO-APROVACAO-B.md#revisão-b-101--implementação-autorizada-e-aceite-pendente)

## Resultado do lote B-1.0.1 no banco de testes

Em 3 de dezembro de 2026, o diagnóstico conectado confirmou a instância 3307/330700 protegida por TLS 1.3. A B-1.0.1 confirmou 198 instruções e as 14 conclusões na auditoria. A verificação do histórico e dos hashes estruturais passou. A sonda final confirmou 45 tabelas, 38 triggers com o definidor esperado e a conta DDL bloqueada. O banco principal permaneceu com zero tabelas. A 3306 manteve o PID observado e o worktree original permaneceu limpo.

| Evidência | Resultado |
| --- | --- |
| Execução e revogação | SDD-HML-00-20261202-B-1.0.1-execucao-teste.json, SHA-256 fc6776a6bd33dd54ec8c20c2a7ff9290ddb8571acf8bca4ba8ae3ba261a9c6b7. |
| Verificação B | alternativa-b-teste-validado.json, SHA-256 361059d627362c172c6eadac8d41f88234e3d80b0dc5fcc9f5190a1b538cc280. |
| Runner oficial | SDD-HML-00-20261202-B-1.0.1-integracao-tentativa1.log, código 1, SHA-256 8105628caf7a0280bccb46e4b88eac076429d93968482b6dd867fcb3dfa27901. |
| Diagnóstico sanitizado | SDD-HML-00-20261202-B-1.0.1-integracao-diagnostico3.json, SHA-256 eb29ff1778bde885ad8049ad355fcdf56556c983de85972626bfdebe4ca36c92. Das 109 verificações, 71 aprovadas, 32 reprovadas e 6 canceladas. |

A integridade MariaDB passou em 6 de 6. A integração registrou respostas 503 em anexos e imagens, respostas 410 em cenários de subtarefa e divergências de respostas em RBAC, Kanban e tarefas. O hook de preparação do Kanban retornou 403 e cancelou seis casos. O diagnóstico também registrou falhas em recuperação de senha, indicadores e relógio. Esses resultados não constituem aceite da campanha. Mantidos o bloqueio da migração principal e a exigência de uma execução de integração bem-sucedida.

## Correções da integração e campanha pronta para aceite

Integração oficial: **109/109 aprovados**, zero falhas, zero cancelamentos e zero ignorados nos 13 arquivos, contra 71/32/6 na linha de base.

Os seis casos do Kanban antes cancelados, os seis testes de integridade MariaDB e as suítes de anexos e imagens passaram. Compare o [diagnóstico individual dos 38 casos e as correções](KNOWN-ISSUES.md#diagnóstico-da-integração-real--3-de-dezembro-de-2026). O relatório sanitizado do runner oficial registra a contagem por arquivo. O lote principal continua condicionado ao aceite expresso.

| Artefato | SHA-256 |
| --- | --- |
| alternativa-b-teste-validado.json | 361059d627362c172c6eadac8d41f88234e3d80b0dc5fcc9f5190a1b538cc280 |
| alternativa-b-integracao.log | 5cb3ca3ef7a39f5f76679339f25c7df59b227ea7000ca9188f7843100796357c |
| sdd00-integracao-final.json | e975856ebf126d07777a854fe5bdd3d1b02c8ac59624897161c25362fe3936db |

O guard de teste confirmou o isolamento e o histórico de 14 migrações e 198 instruções. A verificação final confirmou administração em TLS 1.3 na 3307/330700, 38 triggers com o definidor esperado, login DDL bloqueado e zero tabelas no banco principal. A 3306 manteve o PID 21032 observado, e o worktree original estava limpo na revisão dfd24ba03e1e6a9106488f1e3e193d33f6027e84. Backend, frontend, regressão B, Prisma Validate, Prisma Generate, ESLint e build também foram executados, conforme o diagnóstico das correções.

## Conclusão da homologação com dados fictícios — 3 de dezembro de 2026

Esta seção consolida a execução real na base fictícia de HML. Os serviços foram iniciados pelos scripts do worktree, sem recriar a infraestrutura, sem reaplicar migrações e sem conexão com a instância original em `127.0.0.1:3306`. A branch `homologacao` e as alterações não commitadas foram preservadas.

| Requisito | Status | Evidência |
| --- | --- | --- |
| Migrações e estrutura | CONCLUÍDO | 14/14 migrações em `seaf_gestao_hml` e `seaf_gestao_hml_test`; 45 tabelas em cada schema, 85 chaves estrangeiras e 38 triggers. Nenhuma migração foi reaplicada nesta rodada. |
| Identidade e TLS | CONCLUÍDO | Instância 3307/330700 com TLS 1.3, cadeia e SAN `127.0.0.1` validados. A 3306 permaneceu no PID 21032 durante a rodada. |
| Usuários, equipes e calendários | CONCLUÍDO | 7 usuários fictícios, 2 equipes, 3 vínculos, 2 gestores e 2 calendários publicados em `America/Cuiaba`. Nenhum usuário duplicado e nenhuma credencial sobrescrita. |
| Dados fictícios | CONCLUÍDO | 10 tarefas criadas pelos serviços da API, cobrindo aceite pendente, rejeição, reatribuição, execução, prorrogação pendente e aprovada, conclusão, cancelamento, reabertura, restauração, devolução aprovada e processo SIGADOC. |
| Validação funcional | CONCLUÍDO | 32/32 verificações aprovadas em `.artifacts/hml-functional-check.json`, incluindo login dos seis perfis, refresh rotativo, logout e revogação, Kanban, histórico, dashboard, relatórios, RBAC, isolamento por equipe, CORS, recuperação e notificações. |
| Anexos, imagens e ClamAV | CONCLUÍDO | PDF de 573 bytes e PNG de 70 bytes publicados e `VERIFIED` pelo ClamAV na tarefa SIGADOC. Objetos em `.artifacts/hml-storage/attachments/s04/`; nenhuma chave física exposta pela API. |
| Notificações e auditoria | CONCLUÍDO | 44 notificações internas e 44 entregas simuladas `SENT`; 109 eventos de auditoria. A leitura de uma notificação foi marcada pela API e o contador não lido passou de 16 para 15. |
| Validação visual | CONCLUÍDO | 7 cenários em 1440x900, 834x1112 e 390x844, com banner de HML no login e no aplicativo, logout e proteção de rotas. 20 arquivos distintos de captura em `.artifacts/hml-visual-20261203/screens/`. |
| Layout responsivo | CONCLUÍDO | 21 combinações de rota e viewport sem overflow de documento, sem erros de página e com cabeçalho, título e banner visíveis. |
| Negativas de autorização | CONCLUÍDO | Técnico recebeu 403 ao criar tarefa, cancelar tarefa, criar equipe e administrar calendários; acesso a tarefa de outra equipe retornou 404; criação de subtarefa e comentário legado retornaram 410 conforme o contrato vigente. |
| Recuperação de senha | CONCLUÍDO COM LIMITAÇÃO | `POST /auth/password/forgot` responde 202 genérico e valida e-mail com 400. A entrega permanece indisponível porque `MAIL_ENABLED=0`; o outbox registra retentativas e falha, sem revelar a existência da conta. |
| Serviços ao final | CONCLUÍDO | Frontend HTTP 200 em `http://localhost:5174/login`, backend HTTP 200 em `http://127.0.0.1:3011/api/v1/health`, MariaDB em `127.0.0.1:3307` com PID 13428. Banner “AMBIENTE DE HOMOLOGAÇÃO — DADOS DE TESTE” preservado. |

### Estado final do banco

| Item | Valor verificado |
| --- | --- |
| Identidade | `server_id=330700`, porta `3307`, MariaDB `10.11.16`, datadir `C:\Projetos\Fluxo-HML\.artifacts\hml-mariadb\data\` |
| TLS e binlog | `have_ssl=YES`, CA em `.artifacts/hml-mariadb/tls-staging/ca.pem`, `log_bin=0` |
| `seaf_gestao_hml` | 45 tabelas, 14 migrações concluídas, 85 FKs e 38 triggers |
| `seaf_gestao_hml_test` | 45 tabelas, 14 migrações concluídas, 85 FKs e 38 triggers |
| Tarefas no schema principal | 3 `PENDING`, 2 `AWAITING_ACCEPTANCE`, 3 `IN_PROGRESS`, 1 `COMPLETED`, 1 `CANCELLED` |
| Outbox | 33 eventos processados e 2 falhas de recuperação esperadas |
| Auditoria | 109 eventos em 26 tipos de ação, incluindo login, criação, atribuição, aceite, rejeição, devolução, prorrogação, conclusão, cancelamento, reabertura, restauração, anexos e usuários |

### Cobertura das tarefas fictícias

| Nº | Situação final | Cenário coberto |
| --- | --- | --- |
| 1 | `IN_PROGRESS` | Execução com solicitação de prorrogação pendente. |
| 2 | `AWAITING_ACCEPTANCE` | Atribuição recusada e reatribuída para novo aceite. |
| 3 | `COMPLETED` | Conclusão com histórico e notificação. |
| 4 | `CANCELLED` | Cancelamento pelo criador com auditoria. |
| 5 | `PENDING` | Reabertura para o ciclo 2. |
| 6 | `PENDING` | Devolução solicitada e aprovada, com reatribuição. |
| 7 | `PENDING` | Restauração para o ciclo 2. |
| 8 | `IN_PROGRESS` | Processo SIGADOC com PDF e imagem verificados pelo ClamAV. |
| 9 | `AWAITING_ACCEPTANCE` | Aguardando aceite do técnico. |
| 10 | `IN_PROGRESS` | Prorrogação aprovada e prazo estendido. |

### Evidências e arquivos

- Seed idempotente e mapa de IDs: `.artifacts/hml-seed-demo.mjs`, `.artifacts/hml-demo-data.json` e `.artifacts/hml-demo-idmap.json`.
- Validação funcional: `.artifacts/hml-functional-check.mjs` e `.artifacts/hml-functional-check.json`.
- Validação visual e layout: `.artifacts/hml-visual-check.mjs`, `.artifacts/hml-layout-check.mjs` e `.artifacts/hml-visual-20261203/`.
- Contagens de banco, outbox e auditoria: `.artifacts/hml-counts.mjs` e `.artifacts/hml-evidence-db.mjs`.
- Inspeção de anexos e storage: `.artifacts/hml-scan-inspect.mjs`.
- O outbox manteve 35 eventos, com 33 processados e 2 falhas. As duas tentativas de recuperação de senha esgotaram as cinco tentativas (`FAILED`, “Falha na entrega de recuperação.”), comportamento esperado do modo de teste.
- As capturas não contêm credenciais. Os quatro registros de HTTP 401 por cenário visual vêm da sondagem de sessão na tela de login e não representam erro de aplicação; o campo `errors` do resultado permaneceu vazio.
- Nenhum commit, push ou merge foi realizado. As únicas alterações desta etapa foram de documentação; o código e os testes já modificados na branch permanecem para revisão. [Configuração da HML](ENVIRONMENT.md) · [Limitações observadas](KNOWN-ISSUES.md#limitações-observadas-na-homologação--3-de-dezembro-de-2026) · [Plano executado](INTEGRATION-PLAN.md#execução-concluída-em-3-de-dezembro-de-2026)

## 03/12/2026 — Qualificação estrutural B-1.1.0

Nathan autorizou a qualificação descartável na mensagem “FLUXO — Autorização de qualificação da B-1.1.0 e do Bloco 01”, na qualidade declarada de DBA, desenvolvedor e responsável pela operação. A janela registrada foi de 03/12/2026 às 17:51:35.2002243 UTC a 04/12/2026 às 01:51:35.2002243 UTC. O início é a primeira leitura do relógio UTC do ambiente após o recebimento da confirmação.

A qualificação foi concluída em 03/12/2026 às 17:55:44.409 UTC, na instância MariaDB 10.11.16, endereço `127.0.0.1:3307`, Server ID `330700`, apenas no schema descartável `seaf_hml_ref_block01`. As verificações complementares foram concluídas às 17:56:24.490 UTC.

| Medição | Antes | Depois |
| --- | ---: | ---: |
| Migrações concluídas | 14 | 15 |
| Tabelas | 45 | 46 |
| Índices | 188 | 190 |
| Constraints | 220 | 222 |
| Chaves estrangeiras | 85 | 86 |
| Triggers | 38 | 38 |

- Assinatura final de estrutura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`. Assinatura normalizada dos triggers `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`, idêntica à origem. O definer administrativo foi usado nas definições apenas da cópia descartável, para testar seu funcionamento após a revogação da conta de migração.
- Preservação demonstrada por SHA-256 do conjunto de dados das 44 tabelas preexistentes, com 7.994 linhas fictícias, igual antes da falha, depois da recuperação e depois da aplicação `3f09e7068994b54b09928cb3c0144e3d31fb72e851b49c922e826653bdc7194a`. O conteúdo e os checksums dos 14 registros iniciais do histórico permaneceram idênticos. A instrução final aplicada foi somente `CREATE TABLE task_links` do manifesto.
- As 86 FKs foram verificadas em relação aos dados da referência, com zero órfãos. A nova FK recusou chave inválida com erro MariaDB 1452. A tabela nova ficou vazia. O índice secundário em `(taskId, createdAt)`, a PK em `id` e a FK com `RESTRICT` foram conferidos.
- A sessão usou TLS 1.3 com `TLS_AES_256_GCM_SHA384`, CA `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f` e SAN IP `127.0.0.1`. Conexões de controle com CA incompatível e SAN incompatível foram recusadas. A porta 3306 permaneceu em processo distinto e fora das conexões da qualificação.
- A conta temporária `seaf_hml_ddl_block01@127.0.0.1` exigiu TLS. Os grants observados foram `SELECT,TRIGGER` no schema descartável, `CREATE` em `task_links`, `REFERENCES` em `tasks` e `INSERT,UPDATE` em `_prisma_migrations`. Os bancos de teste e principal recusaram essa conta com erro 1044. A revogação deixou apenas `USAGE` e a conta foi removida. O trigger de proteção do log de auditoria continuou bloqueando escrita após a revogação, com SQLSTATE 45000.
- Na falha controlada, a DDL já havia sido efetivada quando a operação seguinte, sem privilégio, foi rejeitada. O guard recusou o 15º registro incompleto. A restauração do dump protegido `8a352e9c64ac485e3fb6764cab356fcb680c26b576895b2aa51a066b8ab043d4` recuperou os 14 registros concluídos e a assinatura original. A execução final partiu dessa base recuperada.
- Os bancos `seaf_gestao_hml_test` e `seaf_gestao_hml` foram verificados por leitura antes e depois. Estrutura, histórico, triggers e digests de dados permaneceram iguais. O procedimento operacional da B-1.1.0 continuou recusando o schema descartável. A qualificação usou o mesmo SQL, manifesto, verificações de prefixo, grants e assinatura em uma rotina de ensaio restrita ao destino autorizado.
- Dezesseis testes locais passaram, incluindo regressão da B-1.0.1, recusa de hashes divergentes, histórico prévio alterado ou incompleto, janela expirada, escopo incorreto e avanço incremental simulado da versão 15 para a 16 com referências distintas por banco. O catálogo mantém 14 como origem histórica fixa. As quantidades de estrutura são observações, e a versão atual da B-1.1.0 aceita incrementos aditivos com `CREATE TABLE`.

### Evidências no diretório protegido

| Arquivo em `.artifacts/hml-mariadb/tls-staging/` | SHA-256 |
| --- | --- |
| `block01-qualificacao-autorizacao.json` | `20120e4191f04052c13516437bd6e69dab7fb09c9aa0bb5658f6b69a90db6aac` |
| `block01-qualificacao-resultado.json` | `ea145a4e7eae37266cc87b6c2bcedac66ef23b59eed9db31faa08596782c1f0e` |
| `block01-qualificacao.jsonl` | `98ffad0ca915f806c69a9be2aa25cb89703b098ae6084c5d6a135afb4ea526dc` |
| `block01-qualificacao-complemento.json` | `1b77464cc123d1b2c1d9400726e8b081500f17fec2dad74db725ec9dc974476f` |
| `block01-qualificacao-testes.log` | `4b35b7de0f173665cfda99b062d1d1d8f69dc71adeff5e6d1f93db2e38a0b48d` |

O ensaio inicial de montagem do dump foi interrompido pelo validador de identificadores ao receber o host IP do definer. A interrupção ocorreu antes de criar o schema ou a conta. O log foi preservado em `block01-qualificacao-tentativa-1.jsonl`. O ajuste ficou restrito à rotina de ensaio. Os executores e hashes aprovados permaneceram intactos.

## 04/12/2026 — Aplicação controlada no banco de testes

O aceite técnico e o operacional foram registrados separadamente na [solicitação do Bloco 01](./APROVACAO-BLOCO-01.md). A rotina e o manifesto foram revalidados. A execução utilizou MariaDB 10.11.16 em `127.0.0.1:3307`, Server ID 330700, com TLS 1.3 e CA e SAN estritos.

- O diagnóstico conectado verificou 14 migrações e uma pendência. A B-1.1.0 aplicou somente `20261203150000_task_links` e concluiu o histórico após verificar a estrutura.
- Foram verificadas 15 migrações, 46 tabelas, 190 índices, 222 constraints, 86 chaves estrangeiras e 38 triggers. A assinatura final coincide com a qualificação `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`.
- As 8.002 linhas preexistentes nas 44 tabelas de dados mantiveram o digest `dd2368f085460fee3aeccfd0ae7654ffe7f68de2a759d40b95f699fddc587676` imediatamente antes e depois do lote. O prefixo do histórico manteve `5b416dd8683dad1d4df3394a67ef3388e6d4065cd2ada198ddf5ea152bbc67eb`.
- O dump prévio, com 3.649.175 bytes, foi salvo no diretório protegido com SHA-256 `de650f3241917f8c6b986a1c9bb78c2597737e8d5b2453e7657854a99d4bf0c7`. A restauração foi validada na qualificação anterior.
- A primeira tentativa de preflight recusou o conjunto de grants já existente na conta definidora. O inventário protegido permitiu usar exatamente os grants aprovados durante o lote e, ao final, revogá-los e restaurar as concessões preexistentes de definição dos triggers. A conta ficou bloqueada, com senha rotacionada e TLS obrigatório.
- Estrutura, histórico, triggers e digest do banco principal permaneceram iguais na verificação pré e pós-lote. A porta 3306 ficou fora das conexões.
- Evidência do executor `alternativa-b-1.1.0-teste-validado.json`, SHA-256 `bdcd4be368174551f16026951da80b14caae8b85d6b9bc74e0063a56f1e6e06b`. Registro de aplicação `block01-teste-aplicacao.json`, SHA-256 `c28a2146aa5d3e3549e7eb3c0ab26d3d3e0f9f4b97a188ccd851f3ba2913b5dd`.

A repetição sequencial confirmou oito testes de anexos com scanner real, inclusive múltiplos uploads, limite efetivo de 20 MiB, verificação dos metadados, reaproveitamento das chaves físicas, proteção por equipe, download, remoção auditada e atualização do indicador do Kanban. A prévia de imagem verificada foi coberta no frontend. A campanha paralela inicial disputou as vagas do scanner e foi descartada como evidência de aceite.

Na integração de tarefas, o alerta de sobrecarga usava a versão do ciclo na chave de deduplicação. A primeira reatribuição podia colidir com o evento emitido na criação. A chave agora usa o ID da atribuição. A condição de corrida entre aceite e reatribuição revelou que o adaptador do Prisma encapsula o erro MariaDB 1213. A política de repetição agora reconhece a causa estruturada do driver. A campanha focada de tarefas passou após as duas correções.

A checagem de integridade pós-lote verificou 86 chaves estrangeiras e zero órfãos. A referência principal permaneceu em 14 migrações, com os mesmos digests de estrutura, histórico, triggers e dados. Evidência `block01-teste-isolamento.json`, SHA-256 `7ce3ea0d554eda3872dfdc84cdf87e4a06710fc584947f37f83dbb91aa4348c4`.

A campanha final passou nos **112 testes reais de 13 suítes**, sem falhas ou casos ignorados. A checagem posterior confirmou 86 chaves estrangeiras, zero órfãos e estrutura, histórico e dados inalterados no banco principal.

| Funcionalidade | Verificação |
| --- | --- |
| Links | Criação com e sem links, múltiplas URLs HTTP(S), rejeição de protocolo indevido, CRUD, auditoria, autorização, isolamento, idempotência, contador no Kanban e preservação de prazo e status. |
| Anexos | Criação e execução, ClamAV, limite de 20 MiB, metadados, armazenamento privado, reaproveitamento das chaves físicas, download, remoção auditada e Kanban. A prévia de imagem verificada passou no frontend. |
| Carga | Cinco sem alerta, seis com alerta, encaminhamento sem bloqueio, reatribuição, exclusão de ciclos encerrados, isolamento da projeção por equipe e notificação interna deduplicada no MariaDB. |

A suíte de autenticação foi ajustada para validar a cadeia completa mediante o manifesto versionado, preservando as verificações de MFA, digests e histórico. O backend offline passou com 671 testes, o frontend com 262 e a regressão focada com 16. Prisma Validate, Prisma Generate e build concluídos. ESLint com zero erros e sete avisos.

| Evidência após a campanha | SHA-256 |
| --- | --- |
| Log consolidado da integração | `2f4ae1298b254446977ccdadec733039ce8d4040dad59b4e768fb7deba45f9df` |
| Resumo da campanha real | `9260749d8ac0c886840147ebea80e011bd442dc2a38b53140d6eaf7f8803427a` |
| Log detalhado da campanha real | `372d51f4c0930576cb3036dfc06298c94cd350124c632cf6bc76c41eb02758cd` |
| Verificação da estrutura do teste | `bdcd4be368174551f16026951da80b14caae8b85d6b9bc74e0063a56f1e6e06b` |
| Isolamento e integridade | `8aaaa3a04fedd2ecb740406f50f69b6bd78eea3472df105bee8e35a144a90706` |

A consolidação de integridade foi registrada em `2026-12-04T12:31:52.237Z` UTC. O banco principal aguarda aceite posterior expresso. Nenhum commit, push ou merge foi realizado.

## 04/12/2026 — Implantação da B-1.1.0 na homologação principal

O executor B-1.1.0 confirmou a identidade `127.0.0.1:3307`, Server ID `330700`, CA e SAN estritos, TLS 1.3, grants e os hashes aprovados. O diagnóstico encontrou 14 migrações completas e somente uma pendente. A operação aplicou `20261203150000_task_links`; as 14 anteriores mantiveram o digest de histórico `98c603f0d3d305195e118a6f1bc02f4cbe4d11e0f1932bb20691cf9fa2bc666d`.

| Resultado no principal | Medição |
| --- | --- |
| Migrações, tabelas e índices | 15, 46 e 190 |
| Constraints, chaves estrangeiras e triggers | 222, 86 e 38 |
| Órfãos após os cenários | 0 |
| Assinatura estrutural | `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42` |
| Preservação pré/pós-migração | 475 linhas em 44 tabelas, digest `ebce65092feaf5f14d9ff4f61ae1491043e471da7f7ae86cdd44ebfefc8537b3` |
| Banco de testes | Estrutura, dados, triggers e histórico preservados durante o lote; histórico reconfirmado após os cenários |
| Inicialização | HTTP 200 em `/api/v1/health` e `/api/v1/health/ready`; frontend ativo em `http://localhost:5174/login` |

O inicializador chamava o guard antigo de estrutura. O import em `scripts/hml-database.mjs` foi atualizado para o guard versionado que já protege servidor e integração. Os hashes aprovados do executor permaneceram iguais.

Os dados de demonstração anteriores foram preservados. Acrescentou-se a equipe fictícia do Bloco 01, dois responsáveis fictícios e sete tarefas demonstrativas, criadas pela API real. O navegador criou a tarefa #16 com dois links e dois anexos, manteve o SIGADOC independente, verificou nova aba, incluiu, editou e removeu um link, abriu prévia, baixou e removeu um anexo. O Kanban exibiu os dois contadores antes das remoções. O seletor mostrou cinco atribuições sem alerta e seis com alerta. A tarefa #17 confirmou o encaminhamento sob carga. A reatribuição da tarefa #16 mostrou a carga atual e moveu a tarefa para o responsável de apoio.

A auditoria confirmou três inclusões de links, uma edição e uma remoção. Os anexos reutilizaram as duas chaves de staging. A leitura cruzada de links e anexos retornou 404 e a escrita alheia retornou 403. Os dois alertas da equipe ficaram restritos ao gestor autorizado, sem duplicatas. A revisão visual corrigiu o rótulo do alerta de carga, a quebra dos nomes e ações de anexos e a apresentação do responsável atual no percurso.

O navegador usou a API real nas capturas. A primeira captura de notificação parou porque o frontend mostrava o código técnico do evento; o cenário foi retomado após corrigir o rótulo. As capturas desktop e mobile e os registros do navegador e do banco estão em `.artifacts/block01-visual-real/`. A porta 3306 e o projeto original ficaram fora da operação. Não houve commit, push ou merge.

| Evidência final conectada | SHA-256 |
| --- | --- |
| `verificacao-conectada.json` | `344ab5b2d5fb448a664113499c8ea1fe89f48e97642fa5a56195b3d86ba44ba8` |
| `03-cenario-final.json` | `25c33ca10853996e06844bc4b075d4da719e4998bdeceaca18093e63a588eae4` |

A verificação final de apresentação passou em 263 testes de frontend. Build aprovado. ESLint registrou zero erros e sete avisos. O teste focado de isolamento passou em quatro casos. Os testes conectados do Bloco 01 permanecem aprovados segundo a campanha registrada acima. Os três SDDs do bloco ficam concluídos.

## 07/12/2026 — Conclusão da Integração Final, Aceites S07 R1 (3306) e Homologação do Projeto Original

Consolidado definitivo em [RELATORIO-FINAL-ENTREGA-FLUXO.md](./RELATORIO-FINAL-ENTREGA-FLUXO.md).

| Verificação Final (`C:\Projetos\Fluxo` / `127.0.0.1:3306`) | Status | Evidência objetiva |
| --- | --- | --- |
| Adequação TLS Opção B-Isolado (`3306`) | **APROVADO** | `have_ssl=YES`, `TLSv1.3` (`TLS_AES_256_GCM_SHA384`), `bind-address=127.0.0.1`, CA `1449f759...`, `REQUIRE SSL` nas contas SEAF, `sql_mode` estrito por sessão (`prisma.js`); `proleite` (83 tabelas), `phpmyadmin` (19 tabelas) e `HeidiSQL` preservados. |
| Hardening `mysql.db` (regras anônimas) | **APROVADO** | Removidas as 2 linhas anônimas (`User=''`) para `test` e `test\_%` (`remAnon=0`, schema `test` preservado); isolamento `SHOW DATABASES` comprovado. |
| Contenção de credenciais históricas (`3306`) | **APROVADO** | 1.030 contas fictícias rotacionadas com Argon2id individual (`seaf_gestao_functional`: 232, `seaf_gestao_test`: 376, `seaf_gestao_recovery`: 422), 806 sessões revogadas, 1.030 auditorias gravadas, **0 correspondências remanescentes** nos 11 schemas `seaf_*`. |
| Aceite S07 `ORIGINAL-AUDITORIA-3306-20261207-R1` (`A-3306-1.0.1`) | **APROVADO** | `trg_audit_events_append_only_update` restaurado em `seaf_gestao_functional` (`37 → 38` triggers, digest `105daee8...`), 21 migrações intactas, `64263e75...`, 0 órfãos nas 119 FKs, `seaf_dev3306_audit_definer@127.0.0.1` em `ACCOUNT LOCK`, prova `INSERT`/`UPDATE 45000`/`DELETE 45000`/`ROLLBACK` aprovada. |
| Aceite S07 `ORIGINAL-TEST-V21-3306-20261207-R1` (`T-3306-1.0.1`) | **APROVADO** | `seaf_gestao_test_v21` criado e migrado (`21/21`, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers `105daee8...`), `seaf_test_v21_ddl` com 18 grants residuais + `ACCOUNT LOCK`, `seaf_test_v21_run` isolado (não `root`) + `REQUIRE SSL`, `TEST_DATABASE_URL` atualizada. |
| Integração conectada (`seaf_gestao_test_v21`) | **14/14 SUÍTES · 116/116 TESTES** | 0 falhas, 0 ignorados (TLS 1.3 + ClamAV ativo em `C:\Projetos\Fluxo-ClamAV-DB`); `seaf_gestao_functional` 100% intocado (`4f947a0f...`) e 0 órfãos em ambos os schemas. |
| Validações offline e build | **APROVADO** | Prisma Validate/Generate OK (`21/21` checksums exatos), backend `test:safe` **702/702**, frontend **263/263**, ESLint `0` erros (7 avisos), build OK (`649 ms`), `git diff --check` OK. |
| Homologação funcional/visual em navegador real (`:3010` / `:5173`) | **APROVADO** | 14/14 capturas em Google Chrome real (4 perfis; desktop `1440×900`, tablet `768×1024`, mobile `390×844`), 0 overflow, 0 `pageerror`, 0 HTTP 500, ClamAV S04 (`prova-clamav-final.pdf`), bloqueio normativo 409, `MAIL_ENABLED=0` (`SMTP_HOST` ausente, 0 e-mails reais), contas sintéticas desativadas ao final. |
| Commits e restrições | **PRESERVADAS** | Somente commits locais em `feature/kanban-refactor` (tag `backup/pre-bloco02-20261207`), zero `git push`, bancos legados preservados, 5 divergências normativas e atualização retroativa mantidas pendentes. |

## 09/12/2026 — Integração M22 no projeto original

A campanha local pré-M22 passou com 711 testes offline do backend, 263 do frontend, Prisma Validate e Generate, build e git diff --check. ESLint registrou zero erros e sete avisos. ClamAV 1.5.5 verificou um arquivo de prova. O diagnóstico do funcional e a restauração em uma instância separada conferiram os 21 checksums, a estrutura e os dados preexistentes. A M22 passou nessa instância isolada com 22 migrações, 62 tabelas, 122 FKs, 38 triggers, zero órfãos e a mesma assinatura dos dados preexistentes.

Depois da aprovação específica, o executor aplicou a M22 no banco funcional com o mesmo resultado estrutural do ensaio. A auditoria append-only foi validada por transação revertida, e a conta DDL teve os privilégios revogados e o bloqueio comprovado. [Aceite S07 e execução](ACEITE-M22-ORIGINAL-3306.md)

As verificações pós-M22 passaram em 713 testes offline de backend e 263 de frontend, Prisma Validate e Generate, build e git diff --check. ESLint registrou zero erros e sete avisos.

A campanha conectada usou `seaf_gestao_test_v22` na instância isolada 3313, com TLS estrito, ClamAV real e dados sintéticos. A primeira tentativa identificou uma linha de referência ausente no provisionamento do teste, uma leitura de checksum pelo diretório incorreto e a condição que excluía a suíte de links do novo destino. A execução após esses ajustes cobriu as 14 suítes e registrou 116 aprovações, uma falha por timeout do scanner e zero ignorados. A falha ocorreu no staging que precede a verificação de que outro usuário não pode reivindicar o anexo.

No reteste isolado, os oito casos da suíte de anexos passaram com ClamAV real e timeout de 90 segundos apenas no processo de testes. A cobertura consolidada foi de 117 casos aprovados. Os logs da campanha completa e do reteste foram preservados, e a configuração do serviço original permaneceu intacta.

A campanha no Chrome 158.0.8127.108 registrou 42 capturas, 16 combinações de perfil e viewport, sem erro JavaScript, HTTP 500 ou overflow horizontal do documento nas telas medidas. O login e a prontidão foram confirmados no serviço original. As sessões autenticadas dos quatro perfis usaram o frontend original e uma API de teste com dados sintéticos em 3313. A criação em mobile retornou HTTP 201 sem modalidade, classificação ou SIGADOC. A API confirmou as diligências de 7/5/3 dias úteis, suspensão e retomada, bloqueio da quarta, links, upload com ClamAV, download com igualdade de bytes e deliberação. O navegador registrou Kanban, detalhamento, dashboard, histórico, notificações e telas de diligências e deliberações conforme o perfil. Os componentes de tarefas e Kanban conferiram com o checkpoint aprovado.

Os três anexos ativos presentes no volume funcional passaram na verificação de integridade e a API bloqueou a leitura anônima. O download autenticado desses três registros históricos permanece pendente. O manifesto de evidência e as capturas estão em `C:\Projetos\Fluxo-Backups-3306\m22-original-20261209-124337\chrome-20261209`. A conta de integração foi revogada e bloqueada e o servidor de testes foi desligado.

### Campanha de encerramento

A nova execução integral em `127.0.0.1:3313` passou em **14 suítes e 117 testes**, com zero falhas e zero ignorados em 408,8 segundos. Usou um schema vazio com dados sintéticos, TLS estrito, ClamAV 1.5.5 e o limite padrão de 30 segundos por varredura. O teste que havia falhado passou em 11,4 segundos. A Fase 6 também passou no cenário de onze uploads concorrentes. O executável ClamAV concluiu a prova inicial em 14,2 segundos. Em 12 amostras durante os testes observou-se até um processo de scanner, pico de 972 MiB de memória residente e pelo menos 11,4 GiB de RAM livre. A campanha isolada evitou rodar outras baterias pesadas em paralelo. O log anterior demonstra um timeout, com causa específica não reproduzida. Os limites e o ClamAV do serviço funcional permaneceram como estavam.

O login do frontend, a saúde e a prontidão da API original responderam HTTP 200. Listagem, Kanban, dashboard, histórico, visão de diligências e os três downloads recusaram solicitações anônimas com HTTP 401. O banco funcional permaneceu com as contas sintéticas anteriores inativas. A nova validação autenticada dos quatro perfis na origem e os três downloads autenticados aguardam contas de teste autorizadas. As evidências da suíte integral e da amostragem ClamAV estão em `C:\Projetos\Fluxo-Backups-3306\m22-original-20261209-135053`. A instância de testes foi desligada após a revogação dos privilégios e o bloqueio da conta.

### Validação autenticada no original

A API original em 3010 aprovou quatro logins e confirmou os perfis. Listagem, Kanban e histórico responderam para os quatro. Administrador e Secretário consultaram o detalhe e os links da tarefa sintética e fizeram seis downloads HTTP 200, com MIME, tamanho, SHA-256 e cache privado conferidos. Gestor e Técnico sem vínculo receberam HTTP 404 nesse detalhe, nos links e nos downloads. Técnico recebeu HTTP 403 no dashboard e na visão geral de diligências. As contagens de tarefas e anexos se mantiveram, e a campanha encerrou com zero contas temporárias ativas, zero sessões ativas, zero tokens de recuperação pendentes e oito eventos de auditoria. O SMTP permaneceu desativado.

### Validação do candidato a partir de um checkout limpo

Prisma Validate e Generate, build e git diff --check passaram. A campanha offline passou em 713 testes de backend e 263 de frontend. O ESLint registrou zero erros e sete avisos preexistentes. A campanha em schema descartável, por TLS e com ClamAV ativo, passou em 117 de 117 testes nas 14 suítes em uma única execução, sem casos ignorados. A importação de referência foi exclusiva no banco de teste. O manifesto dos 21 checksums originais e o SHA-256 da M22 coincidem com os do aceite. O executor e o manifesto da M22 preservaram seus hashes.

## Encerramento Definitivo (Antigravity) — 09/12/2026

- **Candidato Git limpo:** `4bc1c64` (código/testes/migrações íntegros e aprovados: `117/117` testes conectados em `14` suítes, `713` backend offline, `263` frontend, Prisma Validate/Generate, ESLint `0` erros e Build aprovados).
- **Contenção HML (`3307`):** `20` contas sintéticas rotacionadas (`13` em `seaf_gestao_hml_test` com `13` sessões revogadas; `7` em `seaf_hml_ref_block02`), `seaf_gestao_hml` preservado sem escritas (`0` correspondências), revalidação final com `0` correspondências remanescentes.
- **Validação autenticada (`:3010`/`:5173`):** `4` perfis validados (`encerramento-original-autenticado.json`), contas temporárias desativadas (`active=0`, `activeSessions=0`).
- **Pendências preservadas:** `32` anexos históricos sem objeto físico no storage original, `5` divergências normativas e decisão sobre atualização retroativa.
