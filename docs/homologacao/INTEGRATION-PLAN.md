# Plano de integração

## Preparação e critérios para retomada

A instância exclusiva em 3307 e o isolamento efetivo das duas contas já foram verificados. A criação dos dados dependia da autorização e execução do [Plano de migração](MIGRATION-APPROVAL-PLAN.md). Em seguida, na raiz do worktree, executar `npm.cmd run db:seed` para sincronizar as quatro definições de perfis e `npm.cmd run admin:bootstrap` para criar o primeiro administrador fictício. Após iniciar a HML, cadastrar Secretário, Gestor e Técnico pela administração de usuários. Validar o login dos quatro perfis em `http://localhost:5174/login`, com as respectivas senhas de teste obtidas pelo canal protegido. A conta de execução não deve receber DDL. Executar `$env:RUN_DATABASE_INTEGRATION='1'; npm run test:integration` exclusivamente com a configuração HML em 3307. O teste valida o destino, `server_id`, datadir, identidade da conta, histórico e assinatura estrutural e executa fixtures somente no banco de testes.

## Roteiro de dados fictícios

Criar os dados demonstrativos pelos serviços do FLUXO, com a equipe **Operações HML** e o calendário **Expediente HML** de segunda a sexta em `America/Cuiaba`. Usar os quatro perfis com e-mails fictícios no domínio `fluxo.example.test`:

| Perfil | Identidade esperada e função |
| --- | --- |
| Admin Master | `admin@fluxo.example.test`, bootstrap e administração |
| Secretário | `secretario@fluxo.example.test`, encaminhamentos e supervisão institucional |
| Gestor | `gestor@fluxo.example.test`, responsável pela equipe |
| Técnico | `tecnico@fluxo.example.test`, execução das atribuições |

Criar tarefas identificadas como HML e avançar seus estados pela interface ou API, mantendo a auditoria natural de cada operação. Preparar uma tarefa para cada cenário de aceite pendente, em execução, concluída, cancelada, atrasada, devolução pendente e prorrogação pendente. Acrescentar uma atribuição rejeitada, uma reatribuição e uma subtarefa vinculada a seu ciclo pai. Para atraso, usar um prazo de homologação curto e aguardar o relógio real. Conferir histórico, Kanban e auditoria por perfil.

A prova de isolamento exigia criar uma tarefa com marcador `HML-ISOLAMENTO-<UUID>` e localizar a linha em HML, seguida de consultas `SELECT` parametrizadas pelo mesmo UUID nos demais bancos. Documentar somente presença e contagens, sem registrar dados de terceiros. Essa prova por marcador não foi executada nesta rodada, pois a consulta aos demais bancos ficou fora do escopo autorizado; o isolamento foi demonstrado pelas contas exclusivas e pelas recusas 1044.

## Evolução e integração

Manter a sequência SDD-HML-01 a 11 em commits revisáveis. Tratar links, anexos, distribuição, decisões, diligências, suspensão, calendários, e-mails, advertências, Kanban e testes finais nos respectivos SDDs. Antes de qualquer integração, revisar o diff da branch HML, separar mudanças de operação local e de produto, obter revisão, validar a compatibilidade das migrações e executar novamente a matriz de testes. O encerramento deste SDD não exige merge nem publicação.

## Condição de retomada

Após aprovação formal do DBA e da operação, homologar o executor e conferir a revogação e os triggers antes de iniciar seed, bootstrap e testes de integração. A verificação inicial usou apenas leitura e testes locais; em 3 de dezembro de 2026 os dados fictícios e os fluxos reais foram executados na 3307. O cenário de tarefa exclusiva por marcador em outros bancos permanece fora desta rodada e depende de autorização específica. [Plano definitivo de migração](MIGRATION-APPROVAL-PLAN.md)

## Marco de testes offline

Os cinco testes de hardening agora passam e o executor passou pelas oito verificações de segurança offline. O roteiro de dados fictícios e testes de integração foi executado em 3 de dezembro de 2026, conforme a seção seguinte. [Aceite](REGISTRO-APROVACAO.md)

## Execução concluída em 3 de dezembro de 2026

O roteiro foi executado na instância 3307, sem recriar a infraestrutura, sem reaplicar migrações e sem alterar a instância original. Os dados foram criados pelos serviços da API, com auditoria natural.

- **Perfis e equipes**: 7 usuários fictícios, 2 equipes, 3 vínculos e 2 gestores. Os usuários e as credenciais já existentes foram reutilizados; não houve duplicidade nem sobrescrita. A criação de tarefas usou o perfil Secretário, pois a criação pelo ADMIN_MASTER é bloqueada pela configuração vigente.
- **Calendários**: 2 calendários publicados em `America/Cuiaba`, com versões ativas.
- **Tarefas**: 10 tarefas criadas e conduzidas pela API, cobrindo aceite pendente, rejeição, reatribuição, execução, prorrogação pendente e aprovada, conclusão, cancelamento, reabertura, restauração, devolução aprovada e processo SIGADOC. O detalhamento está em `.artifacts/hml-demo-data.json` e o mapa em `.artifacts/hml-demo-idmap.json`.
- **Anexos e imagens**: PDF e PNG publicados na tarefa SIGADOC e verificados pelo ClamAV (`VERIFIED`), com objetos privados em `.artifacts/hml-storage/attachments/s04/`.
- **Notificações e e-mails simulados**: 44 notificações internas e 44 entregas `SENT`; a leitura de uma notificação foi confirmada pela API.
- **RBAC e isolamento**: técnico, técnico administrativo, gestor e gestor administrativo viram somente as próprias equipes; o administrador viu as duas. Acesso cruzado a tarefa retornou 404 e ações administrativas indevidas retornaram 403.
- **Validação funcional**: 32/32 verificações aprovadas, incluindo sessão, refresh rotativo, logout, revogação, Kanban, histórico, dashboard, relatórios, calendários, notificações, CORS e recuperação de senha.
- **Validação visual**: 7 cenários em desktop, tablet e celular, com banner de HML, logout e proteção de rotas; 21 combinações de rota e viewport sem overflow.
- **Negativas de contrato**: criação de subtarefa e comentário legado retornaram 410; nenhuma senha foi redefinida e nenhum e-mail real foi enviado.

A prova por tarefa com marcador em outros bancos não foi refeita nesta rodada, pois a consulta à instância original permanece fora do escopo autorizado. O isolamento continua demonstrado pelas contas exclusivas e pelas recusas 1044 registradas em [Isolamento](DATABASE-ISOLATION.md). Permanecem como limitações do ambiente o atraso natural não aguardado e a entrega de recuperação desabilitada; ambas estão em [Falhas conhecidas](KNOWN-ISSUES.md#limitações-observadas-na-homologação--3-de-dezembro-de-2026). [Relatório consolidado](VALIDATION-REPORT.md#conclusão-da-homologação-com-dados-fictícios--3-de-dezembro-de-2026)
