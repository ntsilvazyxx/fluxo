# Decisões de implementação

## Diagnóstico e isolamento

- Criado um worktree em `C:\Projetos\Fluxo-HML` pela revisão `dfd24ba`. A porta `3011` foi escolhida na autorização para acomodar as portas `3010` e `3001` do original.
- O servidor HML usa loopback, exige configuração explícita, conecta com conta dedicada e valida identidade, grants, schemas visíveis, histórico e assinatura estrutural antes do worker. O seed e bootstrap usam a mesma validação.
- O refresh de HML usa um nome separado no login, renovação, logout e revogação por alterações de acesso. JWT e criptografia usam chaves próprias. A separação de armazenamento de sessão no frontend usa as origens das páginas.
- O Vite aplica porta estrita na HML. A faixa âmbar vive na raiz do React e acompanha login e rotas autenticadas quando `VITE_FLUXO_ENV=HML`.
- Os comandos PowerShell delegam a um supervisor Node. O supervisor gerencia somente processos filhos próprios. O encerramento solicita a parada por arquivo ligado à instância, sem procurar processos pela porta para encerrá-los. Uma inicialização usa um registro exclusivo em `.artifacts`.

## Histórico do bloqueio na instância compartilhada

A instância MariaDB original tem concessões anônimas preexistentes para `test` e para o padrão `test\_%`. Antes do bloqueio, a conta da aplicação conseguia selecionar `test` e recebia acesso negado ao tentar selecionar `seaf_gestao_functional`, `seaf_gestao_dev`, `seaf_gestao_test` e `seaf_chat_homologation`. As duas contas desse servidor continuam bloqueadas. A verificação foi somente de acesso, sem escrita nos schemas existentes.

A continuidade autorizou e executou a instância exclusiva em `127.0.0.1:3307`. Os guards exigem o novo endpoint e conferem `server_id`, interface e datadir. O supervisor inicia e verifica o banco antes de habilitar o backend. A parada do banco usa uma conta específica com `SHUTDOWN`, sem credencial administrativa. [Isolamento do MariaDB](DATABASE-ISOLATION.md)

## Bloqueio de migrações e proposta técnica

O [plano formal](MIGRATION-APPROVAL-PLAN.md) consolida as verificações, a sequência, o registro de auditoria e a recuperação para o aceite do DBA.

A [S07](../MARIADB-TLS-S07.md) bloqueia o Prisma CLI conectado inclusive em loopback. Ela exige aprovação e homologação do cliente de DDL, proteção de credenciais e verificação de TLS. Não há caminho expressamente aprovado para aplicação manual de SQL versionado. Nessa etapa foram criados somente bancos vazios e contas restritas. A política, as 14 migrações e a configuração Prisma ficaram intactas.

1. DBA e operação aprovam um cliente de DDL com TLS estrito, validação de CA/identidade e segredo fora dos argumentos e logs. Homologar tudo em destino descartável.
2. Revisar os 14 arquivos SQL e o destino antes de cada operação. Aplicar por ordem e interromper em erro. Conferir schema, vínculos, índices, constraints e triggers com uma conta de provisionamento restrita a HML.
3. Registrar o histórico apenas pelo procedimento aprovado e somente depois da confirmação de cada aplicação. Obter a assinatura estrutural a partir de uma referência descartável verificada, usando a mesma função `hmlStructureDigest` provida pelo guard. Manter a assinatura em `.artifacts/hml-structure.sha256`.
4. Conferir os triggers com a conta de DDL durante a validação e registrar evidência independente. A conta cotidiana tem apenas DML e o MariaDB não expõe a ela a definição de triggers. A assinatura de runtime cobre tabelas, colunas, índices, constraints, FKs e regras referenciais.
5. Somente após o isolamento aprovado, liberar as contas e executar seed, bootstrap e testes. Testar restauração e logs sanitizados antes de aprovar a HML.

## Arquivos da entrega

- Backend HML — `backend/src/config/hml.js`, `env.js`, `backend/src/server.js`, `backend/src/infrastructure/database/{prisma,hml-schema}.js`.
- Cookies — `backend/src/shared/security/cookies.js`, controladores e rotas de autenticação, usuários e equipes.
- Persistência e testes — `backend/prisma/seed.js`, `backend/scripts/{bootstrap-admin,integration-guard,run-integration,run-safe-tests}.js`, `backend/test/security/hml-isolation.test.js`.
- Frontend — `frontend/src/App.tsx` e `frontend/vite.config.ts`.
- Operação — `scripts/*-Hml*.ps1`, `scripts/hml-services.mjs`, `scripts/hml-database.mjs` e este diretório de documentação. A configuração com credenciais fica em `.env` local ignorado.

## Escolha submetida à S07

A proposta desta rodada usa MariaDB Connector/Node.js 3.5.4, já fixado no lockfile, com `buildDatabaseConnection` em TLS estrito. O wrapper Prisma permanece offline. A decisão inclui ensaiar o runtime dos triggers após bloquear o login dos definidores e retirar os grants temporários, preservando somente o acesso residual comprovadamente necessário. [Plano definitivo de migração](MIGRATION-APPROVAL-PLAN.md)

## Executor implementado

A versão 1.0.0 usa manifesto fixo, duas assinaturas Ed25519, lock único por instância e auditoria por instrução. O diagnóstico e o planejamento podem rodar offline. [Detalhes](EXECUTOR-MIGRACOES.md)
