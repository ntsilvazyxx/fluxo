# Plano definitivo de migração para aprovação

**Status atual.** Os aceites do registro SDD-HML-00-20261202 e a prova TLS da 3307 estão registrados. Os dois schemas HML continuam vazios. A liberação de DDL depende dos artefatos do ensaio independente e da janela válida.

## Inventário e escopo proposto para o ensaio independente

A janela do registro `SDD-HML-00-20261202` estava vigente em 2026-12-02 às 18h07 UTC. Ela termina em 2026-12-03 às 01h51 UTC e cobre os dois schemas HML cadastrados. Os destinos descartáveis abaixo aguardam autorização complementar. Nenhum ensaio conectado foi executado nesses destinos.

| Evidência | Origem, método e resultado |
| --- | --- |
| Plano B | `.artifacts/hml-alternativa-b-plano.json`, SHA-256 `918294784bf7c2133f7192bb52b01a373ac09d43eb49527ab6afd7332ff50082`. A leitura offline pelo `readPlan` conferiu o manifesto e as 198 instruções dos 14 arquivos. É insumo para o ensaio. |
| TLS HML | `.artifacts/hml-mariadb/logs/SDD-HML-00-20261202-tls.json`, SHA-256 `fd601b8937c679964590aa1f4bc5e271ce07f89b9b9d8af7fd1a8f5b933fb76d`. Sonda de 2026-12-02 às 17h53 UTC com o conector 3.5.4, na 3307/330700. Certificado, sessão TLS 1.3 e recusas registrados. [Prova TLS](REGISTRO-APROVACAO-B.md#prova-de-tls-e-liberação-do-ddl) |
| Estado da 3307 | `.artifacts/hml-mariadb/logs/SDD-HML-00-20261202-inventario.json`, SHA-256 `cf35c34bcdd5697816309c2bcfb28ac03c5d5f1a565f4e508f0d0acf22553cb6`. Consulta de metadados somente leitura em 2026-12-02 às 18h07 UTC pelo conector 3.5.4, com TLS 1.3 e identidade da instância confirmada. Dois schemas em `utf8mb4/utf8mb4_unicode_ci`, sem tabelas ou histórico, e nenhuma das duas contas temporárias de DDL cadastrada. |
| Estrutura, triggers, grants e recuperação | Nenhuma evidência aplicável localizada na documentação, testes, migrações, scripts, relatórios, `.artifacts` e arquivo de baseline da HML, ou no histórico Git acessado pelo worktree HML. O [ensaio antigo](../DEPLOYMENT-RUNBOOK.md) usa `quality/restore-rehearsal.js`, cuja origem obrigatória é `seaf_gestao_test` e cujo destino é gerado. Ele fornece o método de dump, restauração e comparação, e seu ponto de entrada fica fora do escopo da B nesta HML. |

### Operações que precisam de autorização complementar

1. Na instância já dedicada `127.0.0.1:3307`, ID `330700`, datadir da HML, autorizar a criação de apenas três schemas descartáveis previamente ausentes e em `utf8mb4/utf8mb4_unicode_ci`: `seaf_hml_ref_test_sdd00`, `seaf_hml_ref_app_sdd00` e `seaf_hml_restore_sdd00`. Revalidar janela, identidade, TLS, ausência de escritores e destinos antes de cada mutação. A porta 3306, os schemas HML definitivos e outras instâncias ficam fora do ensaio.
2. Autorizar a aplicação administrativa somente nos dois schemas de referência, pelo MariaDB Connector/Node.js 3.5.4 com a política TLS S07, reaproveitando os limites de instrução de `readPlan` e os 14 arquivos versionados. A autorização deve cobrir essa aplicação independente. A B-1.0.0 continua reservada aos dois schemas definitivos por seu guard de destino. Preservar ordem, hashes, auditoria por instrução e parada no primeiro erro. Reproduzir a tabela de histórico nas referências com o DDL da B, registrar as 14 entradas concluídas após as operações reais e validar com `verifyHistory`. A tabela de histórico faz parte do hash estrutural.
3. Autorizar o provisionamento temporário de `seaf_hml_ddl_test@127.0.0.1` e `seaf_hml_ddl_app@127.0.0.1` com `REQUIRE SSL`, cada qual exclusivamente na sua referência nessa etapa. Validar escopo e grants por sessão, exercitar a revogação com o definidor bloqueado e os triggers funcionais. Retirar todos os grants de ensaio antes de atribuir aos dois destinos HML somente os grants homologados. Validar a forma esperada pelo `verifyGrants`, negação de acesso cruzado e ausência de privilégios globais de DDL, `GRANT OPTION`, `SUPER` e `SET USER` para as contas de migração. As credenciais dessa etapa ficam restritas à 3307.
4. Autorizar o dump da referência de testes e a importação exclusivamente em `seaf_hml_restore_sdd00`, conforme as salvaguardas reaproveitadas de `quality/restore-rehearsal.js`. Os utilitários nativos ficam restritos ao ensaio de restauração, pela exceção loopback da S07, usando TCP explícito, sem opções implícitas, segredo fora de argumentos, dump sem seleção de banco e com verificação de destino. A conta administrativa dedicada cobre as operações de recuperação que exigem preservar os definidores. A autorização deve incluir falha controlada, restauração e recriação exclusivamente de `seaf_hml_restore_sdd00`. Conservar evidências sanitizadas e retirar os acessos de ensaio antes do lote real.

### Critérios de aceitação

- **Referências efetivas.** Conferir metadados em `information_schema` mais `SHOW CREATE TRIGGER`. Validar tabelas, colunas, tipos, índices, constraints, chaves estrangeiras, charset, collation, histórico e definidores. Usar `readStructureFingerprints` com sessão selecionando a referência e o alvo correspondente somente para exigir o definidor correto. A função consulta `DATABASE()` e inclui na assinatura o histórico existente. Obter o mesmo hash estrutural nas duas referências e conferir a compatibilidade do formato de leitura com o Prisma protegido. Registrar o hash de triggers de cada referência e identificar os definidores separadamente.
- **Concessões candidatas.** A leitura offline identificou 44 `CREATE TABLE`, 106 `ALTER TABLE`, 42 `CREATE TRIGGER`, quatro `DROP TRIGGER`, um `RENAME TABLE` e um `INSERT` de migração. Partir de `CREATE` e `ALTER` no schema, `TRIGGER` somente nas tabelas com gatilhos, `DROP` somente em `auth_challenges` e `mfa_credentials` e `CREATE, INSERT` nas duas tabelas de destino de renomeação conforme requerido. Incluir `INSERT` em `task_file_gate`, `SELECT, INSERT, UPDATE` em `_prisma_migrations`, leituras comprovadamente exigidas pelos gatilhos e avaliar a atribuição `SET NEW` no trigger de `users`. O inventário prevê 38 triggers finais. As concessões são candidatas até o ensaio demonstrar a execução completa e os privilégios residuais mínimos após revogação.
- **Recuperação real.** Criar dump recuperável com dados fictícios e objetos, restaurar em destino descartável e coletar a linha de base. Provocar a falha após uma operação de DDL confirmada no schema de recuperação e demonstrar sua persistência antes da restauração. Restaurar o dump de referência e comparar hashes estruturais e de triggers, definidores, histórico, contagens e dados de controle, ausência de órfãos e ausência do objeto de falha. Registrar códigos sanitizados, duração, hash do dump, trilha e divergências. A restauração com hash ou teste funcional divergente bloqueia o DDL real.
- **Registro B.** Vincular cada artefato ao registro por origem, método, timestamp UTC, identidade 3307/330700, resultado, SHA-256 e verificações de aceitação. Gerar a cópia operacional somente após verificar os artefatos. O lote principal continua condicionado ao aceite expresso posterior da integração real no banco de testes.

## O que está sendo aprovado

Em linguagem direta, o DBA e a operação precisam autorizar um programa específico para abrir uma conexão cifrada com o banco de testes, conferir que é o servidor da porta 3307 e aplicar os 14 arquivos revisados. Depois de validar o resultado, o programa repete a execução no banco principal da HML. A aprovação inclui como entregar a senha, como interromper a execução e quem recupera o banco se um arquivo falhar no meio. O FLUXO continua usando suas contas normais de aplicação.

| Autoridade | Escopo |
| --- | --- |
| Já permitido | Ler código, hashes, metadados e concessões HML. Rodar Prisma Validate e Generate offline, lint, build e testes sem banco. Manter os processos HML já autorizados. |
| Operação HML | Aprovar janela, parada dos processos HML que possam escrever, trabalho de configuração local do TLS e reinício controlado apenas da instância dedicada. Validar o retorno da sonda e a manutenção das portas e identidades. |
| DBA e operação, conforme S07 | Aprovar conjuntamente o cliente de DDL, a revisão do executor, a CA e a prova de TLS, a entrega do segredo, as contas e grants, o backup/restauração, a escrita do histórico e a janela de aplicação. Se houver uma autoridade formal delegada pela S07, registrar a delegação no chamado. |
| Proibido na política vigente | Executar Prisma Migrate ou outro Prisma CLI conectado, substituir sua configuração para obter acesso, rodar o SQL manualmente sem aprovação, migrar por loopback sem TLS, usar as contas de runtime para DDL, gravar na 3306 ou usar reset/destruição sem autorização própria. |

## Regra vigente e cliente proposto

O wrapper `db:migrate:deploy` chama `blockPrismaMigrate()` e encerra antes de ler a conexão ou iniciar o schema engine. A configuração de Prisma aceita somente o conjunto offline e omite o datasource. O Prisma 7.10.1 passa a URL como argumento no preflight do engine. A S07 exige evitar essa exposição e provar TLS estrito antes de liberar DDL. Atualmente, a política permite o conector protegido para sondas e verificação e o Prisma Client protegido para aplicação e testes. A exceção dos utilitários nativos se restringe ao ensaio de restauração no loopback nas condições da política. **Nenhum cliente está aprovado hoje para executar estas migrações.** [S07](../MARIADB-TLS-S07.md)

**Única opção submetida para este procedimento:** executor Node revisado, com `mariadb@3.5.4` do lockfile e a função existente `buildDatabaseConnection` em `DB_TRANSPORT=tls`. Executar uma instrução SQL por chamada sobre a mesma conexão, redirecionamento e múltiplas instruções por chamada desabilitados. A senha é obtida do canal de segredos aprovado, em memória ou em arquivo local temporário com ACL restrita. O processo recebe a referência do chamado e o destino, sem URL, senha, chave privada ou token nos argumentos. Logs registram metadados e códigos normalizados, sem exceções brutas, SQL integral ou rastreamento DEBUG/TLS. [Opções do MariaDB Connector/Node.js](https://mariadb.com/docs/connectors/mariadb-connector-nodejs/node-js-connection-options)

## Preparação e conexão

1. Registrar chamado, revisão `dfd24ba`, hashes aprovados, revisão do executor, aprovadores, operador, janela, garantia de recuperação e destino de auditoria. Ensaiar em instância descartável separada usando MariaDB/cliente compatíveis. HML só entra na etapa de execução após aprovação formal.
2. Com autorização operacional e do DBA, instalar **somente na 3307** certificado de servidor com SAN IP `127.0.0.1`, cadeia confiável e chave privada sob ACL restrita. Configurar `ssl-ca`, `ssl-cert`, `ssl-key` e protocolos TLS 1.2/1.3. O supervisor hoje confere uma lista exata de opções, portanto incluir em revisão explícita apenas as opções novas e caminhos seguros da HML. Manter bind, datadir, PID e porta dedicados. A proposta mantém a exceção de loopback já usada pelas contas HML de runtime e de parada e exige TLS na conta de DDL por `REQUIRE SSL`. [Configuração TLS do servidor MariaDB](https://mariadb.com/docs/server/security/encryption/data-in-transit-encryption/data-in-transit-encryption-enabling-tls-on-mariadb-server)
3. Cliente com CA PEM explícita em `DB_TLS_CA_FILE`, `rejectUnauthorized: true`, verificação da cadeia e do SAN do destino, TLS mínimo 1.2 e sem fallback para conexão em claro. `REQUIRE SSL` exige TLS no servidor e a verificação da identidade do servidor permanece responsabilidade do cliente. No ensaio, comprovar êxito com a CA correta e recusa para CA ausente, inválida ou trocada, SAN errado, certificado vencido, TLS incompatível, servidor sem TLS, escopo fora da HML ou tentativa na 3306. Verificar cifra e versão da sessão e checar argumentos/processos/logs com credenciais fictícias. [Requisitos TLS por conta no MariaDB](https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/grant)
4. Validar uma lista fechada de dois destinos. Antes de cada arquivo, confirmar no mesmo socket `DATABASE()`, `CURRENT_USER()`, `@@port=3307`, `@@server_id=330700`, `@@bind_address='127.0.0.1'`, datadir dedicado, versão 10.11.16, `Ssl_cipher` não vazio e `Ssl_version` em TLSv1.2/TLSv1.3. Confirmar `log_bin=OFF` como no ambiente ensaiado. Qualquer divergência encerra a execução, sem elevar privilégios ou reconfigurar o servidor automaticamente.

## Contas e privilégios

Criar uma conta de execução por schema, com acesso local `@127.0.0.1`, credencial exclusiva e temporária e `REQUIRE SSL`. A autorização não se estende a `mysql`, a outro schema, a opções de concessão, privilégios de arquivos, `SUPER` ou `SET USER`.

| Escopo candidato mínimo a provar no ensaio | Motivo |
| --- | --- |
| `CREATE` e `ALTER` no schema alvo | Criação e alteração de tabelas, índices declarados dentro de `CREATE TABLE` / `ALTER TABLE`, constraints e FKs. |
| `DROP` apenas nas duas tabelas de origem e `CREATE, INSERT` nos destinos do `RENAME TABLE` de MFA, no passo correspondente | A migração preserva as tabelas renomeando-as. `DROP` é um privilégio requerido pelo MariaDB para a operação e não autoriza emitir `DROP TABLE` no executor. |
| `TRIGGER` nas tabelas de gatilhos, por etapa | O conjunto inclui criação, substituição via `DROP TRIGGER` seguido de recriação e leitura da definição. |
| `INSERT` em `task_file_gate`; `SELECT, INSERT, UPDATE` no histórico e leitura de objetos necessária para comparar estrutura e executar triggers | A migração de arquivos insere o registro inicial em `task_file_gate`. O histórico tem registro de início e de conclusão. `UPDATE` residual em colunas de `users` somente se o ensaio confirmar que é necessário para a atribuição `SET NEW...` do trigger. |

Os arquivos criam triggers sem `DEFINER` explícito. O ensaio deve comprovar que as contas de aplicação conseguem acionar os triggers com o definidor dedicado **bloqueado para login**. Após execução e auditoria, bloquear os logins de migração, remover concessões temporárias e manter apenas `TRIGGER` e acesso em tabelas/colunas comprovadamente usados pelos triggers. Invalidar a credencial temporária e registrar a lista residual aprovada. Caso o ensaio não confirme a execução nesse desenho, voltar ao DBA antes de tocar nos schemas HML. [Privilégios de RENAME TABLE](https://mariadb.com/docs/server/reference/sql-statements/data-definition/rename-table) · [Privilégios do definidor de triggers](https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/grant)

## Inventário, execução, recuperação e aceite

1. Usar o [inventário cronológico de 14 arquivos e hashes SHA-256](VALIDATION-REPORT.md#inventário-sha-256-das-migrações). Conferir bytes dos `migration.sql` do worktree com o manifesto aprovado. O ensaio deve validar um manifesto de instruções e seus limites para preservar corpos `BEGIN…END` dos triggers. Uma divisão por ponto e vírgula não preserva esses corpos. Aplicar só os arquivos e instruções aprovados e na ordem do manifesto.
2. Parar o backend HML antes da janela. Confirmar a ausência de escritores e obter backup recuperável de dados/metadados HML com o processo aprovado. Demonstrar restauração em instância ou destino descartável separado. Revalidar a identidade antes da execução. Proceder primeiro no banco descartável de ensaio, depois em `seaf_gestao_hml_test` e finalmente em `seaf_gestao_hml`. Usar exclusão mútua na instância para evitar duas execuções simultâneas.
3. Após o aceite do DBA para o formato compatível com o guard, registrar em `_prisma_migrations` um início identificado por operação em curso. Registrar conclusão somente depois da execução e das verificações do arquivo, com seu checksum, horário e contagem real. Manter trilha externa à base, com chamado, hash, servidor, schema, conta, horário, estados, erro sanitizado e resultado por instrução. Rejeitar histórico inesperado, incompleto ou divergente e impedir reaplicação automática.
4. Interromper no primeiro erro ou perda da conexão. DDL pode causar commits implícitos, inclusive quando a instrução seguinte falha. Manter o trabalho parcial e a operação em estado de falha, sem marcar conclusão. O DBA compara o estado e a trilha e decide entre uma retomada comprovada e restauração em destino separado. Substituição de schema, exclusão ou reset depende de autorização específica. [Commits implícitos no MariaDB](https://mariadb.com/docs/server/reference/sql-statements/transactions/sql-statements-that-cause-an-implicit-commit)
5. Validar 14 entradas concluídas por banco, ordem, hashes e ausência de falhas ou reversões. Comparar tabelas, colunas, índices, FKs, regras referenciais, constraints, charset e collation com a referência de ensaio. Usar `SHOW CREATE TRIGGER` com conta de auditoria autorizada para conferir corpo, tabela, evento, ordem e definidor. A assinatura `hmlStructureDigest` cobre tabelas, colunas, índices, constraints e FKs sem substituir a conferência de triggers. Gravar `.artifacts/hml-structure.sha256` somente após comparação aprovada. Verificar compatibilidade com o Prisma Client em conexão HML e exercitar triggers depois da revogação. [SHOW CREATE TRIGGER](https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/show/show-create-trigger)
6. Revogar grants temporários, encerrar e invalidar credenciais, confirmar a 3306 preservada e obter aceite do DBA/operação. Só então executar seeds, bootstrap, iniciar o backend HML, criar dados fictícios e rodar a bateria real. Registrar separadamente a prova mediante tarefa única e consultas somente leitura aos bancos originais.

## Comandos e evidências pretendidos

Disponíveis e permitidos agora, desde o worktree HML:

```powershell
.\scripts\Get-HmlHealth.ps1 -DatabaseOnly
Get-ChildItem backend/prisma/migrations -Directory | Sort-Object Name |
  ForEach-Object { Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $_.FullName 'migration.sql') }
npm run prisma:validate
npm run prisma:generate
```

Consultas que o executor fará na sessão autenticada, depois de homologado:

```sql
SELECT DATABASE(), CURRENT_USER(), @@port, @@server_id, @@bind_address, @@datadir, VERSION(), @@log_bin;
SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher', 'Ssl_version');
SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count
FROM _prisma_migrations ORDER BY started_at, migration_name;
```

O executor 1.0.0 está implementado e testado offline. A interface disponível usa `Planejar` e `Diagnostico` offline e exige `-Aprovacao` para diagnóstico com conexão, execução e verificação. Registrar o envelope formal antes de ativar TLS e liberar as contas de DDL. [Operação e comandos](EXECUTOR-MIGRACOES.md) · [Registro de aprovação](REGISTRO-APROVACAO.md)

Após o aceite e a revogação, executar `npm run db:seed`, `npm run admin:bootstrap`, `.\scripts\Start-Hml.ps1`, `.\scripts\Get-HmlHealth.ps1` e `npm run test:integration` com as flags HML explícitas do [plano de integração](INTEGRATION-PLAN.md).
