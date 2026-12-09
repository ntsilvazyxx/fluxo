# Registro conjunto de aprovação — alternativa B

**Situação:** liberação operacional pendente. Este é o registro definitivo a preencher. A decisão de arquitetura pela alternativa B já foi registrada. A operação comprova os aceites no chamado oficial e registra localmente a versão aprovada. A rotina valida escopo e vigência, enquanto o DBA e a operação respondem pela autenticidade do registro.

| Campo | O que registrar |
| --- | --- |
| Chamado e responsáveis | Identificador do chamado. Nome e aceite do DBA (ou autoridade técnica competente) e da operação, com a referência verificável de cada aceite. O operador registra também seu nome e início e fim da vigência em UTC. |
| Rotina e destinos | B-1.0.0 com MariaDB Connector/Node.js 3.5.4. Vincular o hash da rotina e do manifesto apresentados por `Planejar`, host `127.0.0.1`, porta `3307`, ID `330700`, datadir emitido pela rotina e os schemas `seaf_gestao_hml_test`, seguido de `seaf_gestao_hml`. |
| CA, TLS e reinício | Aprovar a CA B, seu SHA-256, o certificado com SAN IP `127.0.0.1`, as evidências de cadeia, identidade, cifra, protocolo TLS 1.2+ e casos de recusa. Autorizar exclusivamente a instalação no worktree HML e o reinício da `3307`. |
| Contas, estrutura e recuperação | Registrar grants efetivos esperados por schema, conta de DDL com `REQUIRE SSL`, hashes de estrutura e triggers da referência homologada, plano de revogação, trilha de auditoria e ensaio de recuperação. |
| Ordem e aceite | Aprovar teste → validação e integração real → aceite → principal. Após a integração aprovada, anexar os dois hashes da evidência de teste no mesmo registro. |

O mesmo chamado pode autorizar a homologação do transporte e a execução condicionada à evidência do ensaio. O DBA e a operação concluem seus aceites nesse registro. O operador confere as referências e deposita a cópia em `.artifacts/hml-mariadb/tls-staging/alternativa-b-aprovacao.json` sob a ACL restrita existente. O arquivo fica fora do Git. Senhas e chaves privadas permanecem no canal protegido. O executor A continua com seu próprio registro e seus controles.

## Autoridade e campos para preencher

A S07 exige os aceites técnico e operacional e a comprovação do transporte do cliente de DDL. A alternativa B admite os dois aceites no mesmo chamado. A documentação consultada não estabelece uma regra expressa de pessoas distintas para B nem comprova uma nomeação que permita acumular as duas atribuições. A responsabilidade pelo desenvolvimento e pela administração local, por si só, é insuficiente para comprovar a competência formal. Se uma única pessoa acumular as funções, registrar a decisão formal da autoridade competente que atribui ambas no escopo abaixo e vincular cada aceite à sua decisão verificável. Se a norma aplicável exigir segregação, identificar os dois responsáveis designados.

| Campo | Preenchimento para liberação |
| --- | --- |
| Chamado oficial | ____________________ |
| Autoridade técnica ou DBA e referência verificável do aceite | ____________________ |
| Responsável pela operação e referência verificável do aceite | ____________________ |
| Referência da atribuição formal das duas funções, se acumuladas | ____________________ |
| Operador, início e fim da janela em UTC | ____________________ |
| Escopo fixo | `C:\Projetos\Fluxo-HML`, branch `homologacao`, `127.0.0.1:3307`, ID `330700`, datadir `.artifacts/hml-mariadb/data`. Teste `seaf_gestao_hml_test` → aceite → principal `seaf_gestao_hml`. |
| Rotina e manifesto aferidos por `Planejar` | B-1.0.0, `mariadb@3.5.4`. Rotina `3c66a0386d092d2ead3cad139f8419584c2bc8ac23122c2068ab0d77cc865135`. Manifesto `f7a6c5f97328d1be447a9a3ba7915a9059c72b43fb169e80e7324c3ce2185f8a`. Revalidar na janela. |
| CA candidata e referência da homologação TLS | SHA-256 do PEM `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`. Aceite da CA, certificado SAN IP `127.0.0.1`, instalação e reinício exclusivos da 3307: ____________________. Evidência de negociação e recusas, após ativação autorizada: ____________________. |
| Contas e processo | `seaf_hml_ddl_test` e `seaf_hml_ddl_app`. Grants exatos, entrega protegida do segredo, revogação e verificação pós-revogação: ____________________. |
| Recuperação e referência de estrutura | Referência da recuperação e do ensaio, SHA-256 estrutural e SHA-256 de triggers por schema: ____________________. |
| Aceite do teste antes do banco principal | Referência e SHA-256 dos resultados de verificação e integração: ____________________. |


## Minuta de governança local — pendente de decisão

**Decisão proposta.** A autoridade responsável por aprovar e revisar as políticas técnicas do FLUXO pode designar o responsável local para exercer as funções de DBA e operação da homologação. A designação pode ser feita pelo titular do projeto ou por quem recebeu formalmente essa competência. A documentação do projeto registra decisões técnicas do responsável, sem identificar nominalmente quem detém essa competência para a S07. A S07 exige os dois aceites funcionais. Para a alternativa B, a documentação consultada não exige aprovadores distintos. A designação deve registrar em que qualidade a autoridade decide e, se for delegada, a referência da delegação. A acumulação depende da decisão expressa e da governança aplicável.

**Escopo da designação.** `C:\Projetos\Fluxo-HML`, branch `homologacao`, MariaDB `127.0.0.1:3307` com ID `330700`, datadir `.artifacts/hml-mariadb/data`, schemas `seaf_gestao_hml_test` e `seaf_gestao_hml`, com dados exclusivamente fictícios. A decisão se limita à HML. A produção institucional, a instância `3306` e `C:\Projetos\Fluxo` ficam fora de seu escopo.

**Registro administrativo proposto.** Se a autoridade aprovar, o registro interno versionado passa a ser o sistema oficial de registro para a alternativa B nesta HML. Cada registro deve ter identificador estável, versão, autor, data e decisões expressas com referências verificáveis. Preservar a versão efetivamente aprovada e o histórico de retificações, com links ou hashes das evidências sanitizadas e controle de acesso. O histórico de versões identifica o conteúdo aprovado. A autoria e a decisão devem ser confirmadas pela referência do próprio aceite. O identificador real do registro interno ocupa o campo `ticket` da B e respeita o formato já aceito. Os campos `dba.reference` e `operation.reference` apontam para suas respectivas decisões, mesmo se constarem no mesmo documento. O operador verifica as referências e mantém a cópia operacional em JSON no caminho protegido já previsto. Segredos permanecem no canal protegido.

**Controles S07.** A designação escrita define responsabilidades. A ativação e o reinício da instância HML exigem aceite técnico e operacional da janela e do escopo. A aplicação do DDL exige também a comprovação da homologação TLS e as demais evidências exigidas pela B. Permanecem exigidos TLS 1.2 ou superior com validação de cadeia e identidade, contas temporárias e grants restritos, credenciais protegidas, conferência dos hashes e do destino, trilha de auditoria, recuperação, verificação de histórico, estrutura e triggers, e revogação dos grants temporários. O procedimento permanece teste → integração real → aceite registrado → principal. O Prisma CLI conectado segue bloqueado.

| Parte do registro | Campos a preencher |
| --- | --- |
| Decisão de governança | Autoridade e função, fundamento da competência ou referência da delegação, responsável designado para cada papel, decisão expressa sobre a acumulação e o uso do registro interno, data, vigência da designação e referência verificável da decisão. |
| Identificação do registro | Identificador real, versão aprovada, data e autor, referências do aceite técnico e do operacional. |
| Aceite técnico | Nome e função, decisão, data e referência. B-1.0.0, conector e hashes da rotina e do manifesto. CA e SHA-256, SAN IP, autorização técnica de instalação, evidências de TLS real antes de DDL, cadeia e identidade, versão, cifra e recusas. Incluir entrega segura do segredo, contas e grants por schema, hashes da estrutura e dos triggers, recuperação e revogação. |
| Aceite operacional | Nome e função, decisão, data e referência. Operador, início e fim da janela em UTC, identidade e destinos da instância, autorização para ativar TLS e reiniciar somente a 3307, ordem dos lotes, critérios de parada, trilha de auditoria e confirmação da retirada de privilégios temporários. |
| Aceite do banco de testes | Data, responsável, decisão e referência verificável. Hashes SHA-256 da evidência de verificação e do log de integração real para preencher `testAcceptance` antes do lote principal. |

**Texto para deliberação.** “Na qualidade de ___, com competência estabelecida por ___, aprovo esta governança exclusivamente para a HML descrita acima. Designo ___ como DBA local e ___ como responsável pela operação. Autorizo o registro administrativo interno versionado como registro oficial dos aceites deste ambiente. Esta decisão vigora a partir de ___ e fica vinculada a ___.”

[Política de transporte S07](../MARIADB-TLS-S07.md) · [Procedimento B-1.0.0](ALTERNATIVA-B.md) · [Precedente de decisão técnica e aprovação institucional](../sdds/docs/12-decisoes-e-pendencias.md)

## Manifestação de aprovação recebida — 2 de dezembro de 2026

**Estado da decisão:** formalização pendente. Na manifestação intitulada “Aprovação expressa da governança local — FLUXO”, foi declarado o aceite da minuta, da acumulação dos papéis e do uso do registro administrativo interno. A função e o fundamento da competência, bem como o nome completo da pessoa designada, chegaram como campos de preenchimento. A data acima registra o recebimento. A data efetiva da aprovação e a janela de execução aguardam confirmação.

**Escopo declarado:** `C:\Projetos\Fluxo-HML`, branch `homologacao`, MariaDB `127.0.0.1:3307`, ID `330700`, schemas `seaf_gestao_hml_test` e `seaf_gestao_hml`, backend `3011`, frontend `5174`, dados fictícios e B-1.0.0. Produção institucional, worktree original e porta `3306` ficam fora desse escopo.

| Formalização | Valor a confirmar |
| --- | --- |
| Autoridade | Nome completo, função e fundamento da competência. Para competência delegada, incluir a referência verificável da delegação. |
| Designação | Nome completo da pessoa que acumula DBA e operação. |
| Decisão efetiva | Data efetiva e referência verificável do aceite expresso. Identificador e versão do registro administrativo interno aprovado. |
| Janela | Início e fim autorizados em UTC e nome do operador. |

### Aceite técnico definitivo

- Responsável designado, decisão expressa, data e referência verificável para `dba.reference`.
- Autorizar tecnicamente a instalação da CA e do certificado com SAN IP `127.0.0.1` e a homologação TLS somente na `3307`. Vincular a B-1.0.0, o MariaDB Connector/Node.js 3.5.4 e os hashes da rotina, do manifesto e do PEM da CA já aferidos no [registro técnico](#autoridade-e-campos-para-preencher).
- Para a liberação do DDL, juntar a evidência de TLS real com cadeia, identidade, versão, cifra e recusas observadas. Registrar o canal de entrega de credenciais, as contas com `REQUIRE SSL`, os grants exatos por schema, a referência de recuperação, o hash estrutural, os hashes de triggers e o plano de revogação e verificação pós-revogação.

### Aceite operacional definitivo

- Responsável designado, decisão expressa, data e referência verificável para `operation.reference`.
- Registrar o operador e a janela em UTC. Autorizar expressamente a instalação e ativação de TLS e o reinício exclusivo da instância `3307`, com verificação do ID `330700` e do datadir dedicado.
- Registrar a ordem teste → verificação estrutural e integração real → aceite do teste → principal, os critérios de parada, a trilha de auditoria, a recuperação, a retirada dos grants temporários e a conferência de isolamento.

### Aceite de `seaf_gestao_hml_test`

Preencher após `Verificar` e a integração real. Registrar responsável, data, decisão, referência verificável e hashes SHA-256 da verificação e do log de integração. O lote no banco principal depende desse aceite.

**Estado das evidências nesta formalização:** aceite técnico pendente, aceite operacional pendente e aceite de teste pendente. TLS real, migrações e integração real aguardam liberação. A cópia operacional de aprovação permanece ausente.

## Decisão administrativa SDD-HML-00-20261202

**Registro interno, versão 1.** Em 2 de dezembro de 2026, Nathan, identificado na manifestação como DBA e Desenvolvedor e com competência técnica e administrativa declarada sobre o FLUXO local, aprovou expressamente a minuta, a acumulação dos papéis de DBA e operação e o registro interno versionado. Nathan assume os dois papéis e é o operador autorizado com o Codex como agente de execução. A competência consta como declaração do responsável.

A janela de oito horas começa às 2026-12-02T17:51:24.6148988Z UTC e termina às 2026-12-03T01:51:24.6148988Z UTC. A criação local do anexo da manifestação é a marca verificável de seu recebimento nesta sessão e foi usada para fixar o início da janela. O anexo foi preservado na área protegida `.artifacts/hml-mariadb/tls-staging/SDD-HML-00-20261202-manifestacao.txt` com SHA-256 `b5b0274dcac3e227faee1365220c657a436b6d40193388010608234ecf01b980`. As seções 1, 3 e 4 do anexo são as referências, respectivamente, da decisão de governança e dos aceites técnico e operacional.

O escopo corresponde a `C:\Projetos\Fluxo-HML`, branch `homologacao`, MariaDB `127.0.0.1:3307`, ID `330700`, datadir dedicado, schemas `seaf_gestao_hml_test` e `seaf_gestao_hml`, backend `3011` e frontend `5174`, com dados fictícios. Produção, o worktree original e a porta 3306 estão fora do escopo.

### Aceite técnico de Nathan

Aceite expresso na seção 3 da manifestação preservada. Abrange a B-1.0.0 com MariaDB Connector/Node.js 3.5.4, os 14 hashes, as 198 instruções por schema, a instalação da CA candidata e do certificado preparados e a homologação real do TLS. Os hashes da [rotina, do manifesto e da CA](#autoridade-e-campos-para-preencher) integram o escopo. O DDL fica condicionado às provas de TLS, identidade, grants, estrutura, triggers e recuperação exigidas pela alternativa B. Credenciais permanecem no canal protegido.

### Aceite operacional de Nathan

Aceite expresso na seção 4 da manifestação preservada. Autoriza ativar o TLS e reiniciar somente a instância 3307 dentro da janela. Abrange o ensaio de integração no schema de teste, a revogação dos grants e a operação da aplicação de homologação. O lote principal fica condicionado ao aceite expresso dos resultados do teste.

A primeira falha ou o vencimento da janela interrompe as operações autorizadas. A trilha deve ser preservada para comparação do estado com as evidências existentes. Em falha de DDL, aplicar apenas a recuperação aprovada, com histórico parcial preservado. A cópia JSON operacional da B exige as evidências e valores técnicos efetivamente conferidos. O aceite de teste aguarda execução e confirmação.

### Autorização complementar de 3 de dezembro de 2026

Nathan, na qualidade declarada de DBA, desenvolvedor e responsável pela operação local, autorizou expressamente uma nova janela de oito horas para o ensaio independente e o lote de testes de homologação. A primeira leitura do relógio após a confirmação marca o início em 2026-12-03T12:27:32.1884334Z. A janela termina em 2026-12-03T20:27:32.1884334Z. A manifestação se intitula “Autorização complementar — SDD-HML-00”.

O escopo abrange, na instância 127.0.0.1:3307, ID 330700, os schemas descartáveis seaf_hml_ref_test_sdd00, seaf_hml_ref_app_sdd00 e seaf_hml_restore_sdd00, as 14 migrações nas duas referências, a validação de estrutura, triggers e grants, o dump, a falha controlada e a restauração, a revogação e a validação das evidências. Também abrange o preenchimento do JSON B e as migrações e integração em seaf_gestao_hml_test após o ensaio. O lote principal depende de aceite expresso posterior.

### Prova de TLS e liberação do DDL

Em 2 de dezembro de 2026, o TLS da 3307 foi validado em sessão real com MariaDB Connector/Node.js 3.5.4, TLS 1.3 e cifra `TLS_AES_256_GCM_SHA384`. As duas contas de runtime passaram nas verificações de identidade e privilégios no escopo da HML. A evidência sanitizada está em `.artifacts/hml-mariadb/logs/SDD-HML-00-20261202-tls.json`, SHA-256 `fd601b8937c679964590aa1f4bc5e271ce07f89b9b9d8af7fd1a8f5b933fb76d`.

O rascunho protegido `.artifacts/hml-mariadb/tls-staging/alternativa-b-aprovacao-pendente.json` contém os dados verificáveis e permanece com estado `pendente`. Ainda faltam a evidência do ensaio de recuperação, o hash estrutural de referência, os hashes de triggers e os grants exatos validados por schema. A B exige esses dados antes da execução do lote. Ambos os schemas continuam vazios, sem histórico. A cópia operacional de aprovação aguarda a conferência dessas evidências.

### Resultado do ensaio complementar e bloqueio da B-1.0.0

As duas referências completaram 14 migrações e 198 instruções cada, com histórico verificado e 38 triggers por referência. A recuperação descartável foi comprovada. O hash de estrutura com visibilidade completa é 1b9c693c4a92a497a2920aff8c8e7b2d442733e89ab0c3553d2143eae9179970, e os triggers têm SHA-256 105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce nas duas referências, com definidores distintos conforme o destino.

A execução com os grants originais do ensaio chegou à primeira chave estrangeira, users_roleId_fkey, e o MariaDB 10.11.16 retornou erro 1142 para REFERENCES. Com REFERENCES somente nas tabelas referenciadas nos schemas descartáveis, o lote independente completou. A lista fixa de verifyGrants da B-1.0.0 não inclui REFERENCES, e a conferência dos grants efetivos retornou PRIVILEGIOS. A visibilidade de COLUMNS também exigiu SELECT no schema para que a assinatura sob a conta de DDL coincidisse com a leitura pelo Prisma usando os privilégios de aplicação. As duas contas de ensaio foram bloqueadas, tiveram os grants retirados e as credenciais temporárias foram invalidadas.

O rascunho protegido foi preenchido com a janela e as evidências verificadas de estrutura, triggers, visibilidade e recuperação. O estado continua pendente, com os grants do destino em branco. A B-1.0.0, seu manifesto e a S07 foram preservados. Os dois destinos HML continuam sem migrações e a integração real permanece bloqueada. A resolução exige uma decisão técnica expressa sobre o guard de privilégios.

## Como registrar os aceites reais

1. No mesmo chamado oficial, o **DBA ou autoridade técnica competente** identifica-se, aprova a CA, as evidências de TLS, a rotina e os hashes, os grants temporários, a validação dos triggers e a recuperação. A **operação** identifica-se e aprova o operador, a vigência em UTC, a ativação e o reinício exclusivos da instância `3307` e a ordem teste → aceite → principal.
2. O operador confere a procedência dos dois aceites no chamado. Preenche `dba.reference` e `operation.reference` com as referências verificáveis correspondentes. Se o mesmo chamado registrar os dois aceites, vincular cada referência à sua decisão. Marcar `status` como `aprovado` somente após essa conferência e guardar a cópia no caminho protegido indicado acima.
3. Após a verificação estrutural e a integração real no banco de testes, anexar ao mesmo chamado os resultados e hashes da verificação e da integração. Preencher `testAcceptance` com a referência desse aceite antes de aplicar no banco principal.

## Primeiro comando conectado após a liberação

Após ativar e homologar o TLS conforme o [procedimento da alternativa B](ALTERNATIVA-B.md#ativação-e-prova-do-tls), entregar a credencial da conta temporária por entrada padrão a partir do canal de segredos aprovado:

```powershell
Set-Location C:\Projetos\Fluxo-HML
$credencialSegura | node scripts/hml-migration-local.mjs --mode Diagnosticar --database seaf_gestao_hml_test
```

Com diagnóstico bem-sucedido, executar `Aplicar` e `Verificar` para o banco de testes conforme o roteiro B. Só executar `Aplicar` no principal depois do aceite registrado. O registro não contém credenciais.

## Campos da cópia local em JSON

| Campos | Valores esperados |
| --- | --- |
| `status`, `ticket`, `operator`, `from`, `until` | `status` recebe `aprovado` após a confirmação dos aceites. Chamado, operador e timestamps UTC. |
| `dba`, `operation` | Cada objeto contém `name`, `decision` igual a `aprovado` e `reference` ao aceite verificável no sistema oficial. |
| `version`, `connector`, `host`, `port`, `serverId`, `dataDirectory`, `routineSha256`, `manifestSha256` | Copiar de `Planejar`, preservando números e valores literais. |
| `databases` | Array nesta ordem: `["seaf_gestao_hml_test","seaf_gestao_hml"]`. |
| `caSha256`, `tlsEvidence`, `recovery`, `structureSha256` | Hash do `ca.pem` que será instalado, referência à prova TLS, referência de recuperação e hash da estrutura aferida no ensaio. |
| `targets` | Objeto com as duas chaves de schema, cada qual contendo `account`, `grants` e `triggersSha256`. Contas esperadas `seaf_hml_ddl_test` e `seaf_hml_ddl_app`. Os grants usam privilégios em ordem alfabética, separados por vírgulas, seguidos de ` ON ` e do escopo literal exibido pelo MariaDB. O guard verifica `REQUIRE SSL` à parte. |
| `testAcceptance` | Preencher após o aceite do teste, antes de `Aplicar` no principal. Objeto com `status` igual a `aceito`, `reference`, `verificationSha256` e `integrationSha256`. |

[Operação da alternativa B](ALTERNATIVA-B.md) · [Política S07](../MARIADB-TLS-S07.md)

## Revisão B-1.0.1 — implementação autorizada e aceite pendente

O pedido de Nathan como DBA, desenvolvedor e responsável pela operação local, registrado em 2026-12-03T12:40:50.1333867Z, autorizou implementar e validar a revisão. A janela operacional anterior continuava vigente, de 2026-12-03T12:27:32.1884334Z a 2026-12-03T20:27:32.1884334Z. O aceite técnico da execução B-1.0.1 permanece pendente.

| Artefato | SHA-256 |
| --- | --- |
| Rotina B-1.0.1 | `e4df7de32905e140889ea392d5e25c54f0889976a69d1eadc0af2000b8333197` |
| Manifesto de 14 migrações | `f7a6c5f97328d1be447a9a3ba7915a9059c72b43fb169e80e7324c3ce2185f8a` |
| Diff da rotina e dos testes | `7989ff44eed93f2fe33388bf1b25263f93e82acd2645981fe4ab3a36a1f18c0e` |
| Log das 30 verificações de regressão | `5e52610651a4e753bc3005b4fa57e441160f5d60166fdeccae0995bd5975fbf5` |

O plano, o diff, a saída dos testes, o registro da autorização e a cópia da rotina e dos testes da B-1.0.0 estão em `.artifacts/hml-mariadb/tls-staging/SDD-HML-00-20261202-revisao-b/`. O diff reverso passou na conferência. A alternativa A manteve o mesmo hash do executor e o código compartilhado de privilégios.

O guard da B-1.0.1 exige a correspondência exata com os grants aprovados e admite REFERENCES em concessão de tabela apenas nos destinos HML, para as contas temporárias e dentro da janela. As 14 tabelas derivadas das chaves estrangeiras dos SQL validados pelo manifesto coincidem com as 14 concessões exigidas no ensaio independente. Os outros privilégios seguem o guard compartilhado. As provas de TLS, estrutura, triggers e recuperação existentes continuam aplicáveis, pois os SQL, o conector, a política de transporte e os componentes de validação estrutural permaneceram iguais.

Antes da execução em seaf_gestao_hml_test, registrar o aceite expresso da B-1.0.1 com os hashes acima, vincular a janela vigente e conferir os grants efetivos da conta temporária no destino. O JSON protegido permanece pendente. O banco principal requer também o aceite dos resultados da integração real.

## Aceite da B-1.0.1 para o lote de testes

Nathan, DBA, desenvolvedor e responsável pela operação local, aprovou a rotina B-1.0.1, o manifesto e o diff com os SHA-256 acima na manifestação “Aceite técnico da B-1.0.1 — SDD-HML-00”, recebida em 2026-12-03T12:49:27.7171497Z. A execução está autorizada exclusivamente para seaf_gestao_hml_test na 3307/330700 na janela de 2026-12-03T12:27:32.1884334Z a 2026-12-03T20:27:32.1884334Z. O aceite dos resultados da integração permanece pendente para o banco principal.

## Resultado do lote B-1.0.1 no banco de testes

O JSON protegido foi finalizado para a campanha de testes dentro da janela aprovada, com os grants efetivos comprovados somente em seaf_gestao_hml_test. Os modos Diagnosticar, Aplicar e Verificar concluíram com código zero. A execução e a verificação ficaram registradas com SHA-256 fc6776a6bd33dd54ec8c20c2a7ff9290ddb8571acf8bca4ba8ae3ba261a9c6b7 e 361059d627362c172c6eadac8d41f88234e3d80b0dc5fcc9f5190a1b538cc280, respectivamente. Após a verificação, o login DDL foi bloqueado, a credencial temporária foi substituída e os grants de migração foram revogados. Permaneceram somente as permissões residuais do definidor de triggers homologadas no ensaio.

O runner oficial de integração retornou código 1. O diagnóstico posterior produziu 71 testes aprovados, 32 reprovados e 6 cancelados, executando os 13 arquivos de teste pelo guard existente. O campo testAcceptance ficou ausente e o banco principal continua vazio. A integração requer tratamento das divergências e nova execução válida antes do aceite. [Evidência consolidada](VALIDATION-REPORT.md#resultado-do-lote-b-101-no-banco-de-testes)

## Evidências da nova integração real

Integração oficial: **109/109 aprovados**, zero falhas, zero cancelamentos e zero ignorados nos 13 arquivos, contra 71/32/6 na linha de base.

A verificação estrutural e o log oficial de sucesso estão disponíveis para o aceite. A decisão de Nathan sobre os resultados permanece pendente e a seção testAcceptance continua ausente no registro operacional. O banco principal segue com zero migrações. [Validação consolidada](VALIDATION-REPORT.md#correções-da-integração-e-campanha-pronta-para-aceite)

## Aceite definitivo e liberação do banco principal

Nathan aprovou os 109 testes de integração e liberou o lote em seaf_gestao_hml na instância 3307/330700. Recebimento registrado em 2026-12-03T13:41:23.4318066Z. Janela UTC: 2026-12-03T12:27:32.1884334Z até 2026-12-03T20:27:32.1884334Z.

Manifestação preservada em .artifacts/hml-mariadb/tls-staging/SDD-HML-00-20261202-aceite-integracao.txt. SHA-256 1af8561b9e8c6950e70f78c29400320b999ef1e5847bd2a67886eb0566747dce. A decisão vincula a verificação 361059d627362c172c6eadac8d41f88234e3d80b0dc5fcc9f5190a1b538cc280 e o log de integração 5cb3ca3ef7a39f5f76679339f25c7df59b227ea7000ca9188f7843100796357c.
