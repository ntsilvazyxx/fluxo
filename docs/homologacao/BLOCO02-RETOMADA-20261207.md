# Retomada e qualificação do Bloco 02

## Escopo da retomada

A conferência de 07/12/2026 confirmou `C:\Projetos\Fluxo-HML`, branch
`homologacao`, HEAD local `17b0b25dd32b336659596507cc9a2cac2166b509` e ponta
remota `e7ca431623aba5e4f1bf411880d027c81262e9b0`. A instância dedicada
`127.0.0.1:3307`, ID `330700`, foi iniciada com o launcher existente. As
sondas nas três bases negociaram TLS 1.3. A 3306 e o checkout original
ficaram fora da operação.

## Contenção das credenciais de fixture

O ponto de origem é `backend/test/integration/auth-authorization.test.js`.
Os valores de entrada e de redefinição constam em
`090b203e244b8986517b8596ee72caf68e997c6d`,
`1013cc623d459453f575c03c1311e9d1d07ac085` e
`eebf2c73ff74b5a2b09b11997ea2194f5cb8f5d4`.
A reutilização foi confirmada nas suítes `phase4`, `phase5`, `phase6`,
`phase7`, `phase8` e `tasks` em `backend/test/integration/`.
Essas suítes e a suíte de autorização agora geram a senha por execução.
A suíte de autorização gera também a senha de redefinição e o segredo JWT
de teste. Cada suíte cria as contas e autentica no mesmo processo. A
varredura foi local e registrou somente quantidades e arquivos.

| Schema | Correspondências antes da contenção | Contas ativas | Sessões associadas | Tokens de recuperação associados |
| --- | ---: | ---: | --- | --- |
| `seaf_hml_ref_block02` | 232, sendo 28 na suíte de autorização e 204 nas demais | 189 | 223, zero válidas | 7, zero válidos |
| `seaf_gestao_hml_test` | 232, com a mesma distribuição | 189 | 223, zero válidas, 209 sem revogação registrada | 7, zero válidos |
| `seaf_gestao_hml` | Zero correspondências em 9 contas verificadas | 0 | Zero | Zero |

A autorização desta sessão cobriu exclusivamente fixtures confirmadas no
clone. A primeira operação rotacionou 28 contas e a ampliação rotacionou
outras 204, incluindo 36 inativas, com valores aleatórios independentes,
incremento de versão e trilha de auditoria. As sessões relacionadas no
clone já estavam revogadas e os tokens de recuperação estavam consumidos.
A conferência posterior encontrou zero correspondências no clone entre
as contas das suítes. A rotação de `seaf_gestao_hml_test` exige aceite
separado. A exportação integral de 04/12 preserva o estado anterior à
contenção e permanece protegida. O push continua suspenso pela
reutilização comprovada na base HML de testes.

Para a contenção em `seaf_gestao_hml_test`, registrar aceite específico,
pausar os runners dessa base, confirmar a identidade e negociar TLS, verificar
novamente os dois valores históricos em memória para selecionar as contas,
rotacionar por conta em transação, incrementar a versão, revogar sessões e
invalidar recuperação ainda utilizável, auditar a intervenção e repetir a
sonda. O histórico público permanece intacto. As credenciais do runner
temporário da campanha do clone ficam fora do Git e são eliminadas ao fim
da rodada. Suas contas sintéticas são desativadas e as sessões revogadas.

## Divergência de auditoria

`20261111171000_add_integrity_constraints` criou
`trg_audit_events_append_only_update` como `BEFORE UPDATE` em `audit_events`
com `SQLSTATE 45000`. A base principal e a de testes continuam com 15
migrações e 38 triggers, incluindo a proteção. O clone tem 21 migrações e
37 triggers. Uma tentativa conectada de `UPDATE` sem alteração de valor,
com rollback explícito, foi aceita no clone. Isso confirma a regressão
de proteção de atualização. A proteção contra exclusão é independente.

Os seis SQLs do Bloco 02 contêm apenas `CREATE TABLE` e não removem
o trigger. O snapshot anterior à qualificação o contém. Existem scripts
posteriores que executam `DROP TRIGGER` e recriação separadamente para
troca de definidores. Esse caminho admite falha entre as operações.
A evidência disponível não atribui a remoção a uma execução específica
e não indica substituto para o bloqueio de atualização.

A correção candidata `20261207120000_restore_audit_update_guard` retoma
o corpo original, com SHA-256
`0d8524e6a9a5043d5d535f88f63fdb8dec6a5bb4ce6cbbd594cd86ebc394da2c`.
O teste offline compara a instrução com a baseline original. A correção
foi preparada fora do lote de seis e se destina ao clone com divergência.
Para qualificá-la, registrar a assinatura atual, confirmar a ausência
exata e o definidor autorizado, usar conta de DDL temporária aprovada,
aplicar o incremento em janela específica e medir a nova assinatura.
Verificar que `UPDATE` e `DELETE` recebem `45000`, que `INSERT` segue
permitido e que o histórico e os dados anteriores são preservados.
A SQL já aplicada e as assinaturas de aprovação existentes continuam
intactas.

## Seis migrações e pedido de aceite S07

O manifesto executor aproveitado é
`scripts/hml-migration-manifest-BLOCO02-executor.json`, SHA-256
`91770304cb777d089f1127b65e3ec1ddc3224dff70419da08e64eb90f0597ce5`.
O planejador offline leu e conferiu o lote com 14 instruções aditivas.
As seis entradas concluídas no clone têm os mesmos checksums. A assinatura
de tabelas, índices e constraints do clone continua
`64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`.
A assinatura dos 37 triggers é
`5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f`,
enquanto as duas bases HML com 38 triggers retornaram
`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`.

| Migração | SHA-256 |
| --- | --- |
| `20261204130000_task_deliberations` | `deb98ba65151dd224f2d734284076862562c275556440e742199dccd172e9b82` |
| `20261204131000_administrative_catalog` | `0bb7e5ad351356e81ecaeef100c5424cf39534b65b7ca5c10b8a04e5a391fabe` |
| `20261204132000_task_process_binding` | `d271010c25890fad40792cb22fae154ece5bb3bb5d1c61bd8a9cfaacda38bea1` |
| `20261204133000_task_diligences` | `0bea3efa8b3cb3b344782c1e71e38e04151cb02ad8d3712cc9c5181f87d86cc0` |
| `20261204134000_administrative_leaves` | `07248b9c3532b9d729f98a236c42beb76f0d363304a5dca4af1c6a624cbd3d53` |
| `20261204135000_task_administrative_manifestations` | `f708552105138778daae3110ca5f92e43c64acf430cbeb167312c29057ffe9f8` |

Minuta para o DBA e a operação. Vincular chamado, referências de aceite,
operador e janela UTC. Aprovar separadamente a recomposição do clone e a
aplicação das seis migrações na base de testes. Registrar manifesto e
executor aferidos, alvo e datadir, CA/SAN/TLS, hashes estruturais inicial
e esperado, conta temporária `REQUIRE SSL`, privilégios mínimos, entrega
protegida do segredo, backup e recuperação verificáveis. Conferir o prefixo
de 15 migrações e a preservação dos 38 triggers de teste. Revogar os
privilégios após a aplicação, validar estrutura, FKs, auditoria e campanha
conectada. O aceite da base principal exige o resultado aprovado da base
de testes e uma janela própria. Consulte a
[política S07](../MARIADB-TLS-S07.md) e o
[procedimento de aplicação](BLOCO02-PERMANENT-APPLICATION.md).

Nenhuma DDL de schema foi aplicada nesta retomada. A criação e a remoção da
conta de runtime no clone tiveram autorização específica e grants somente
DML. Os cinco pontos normativos e a atualização retroativa seguem
pendentes de decisão institucional.

## Campanha conectada

Nove cenários e 88 verificações aprovados, com API na porta 3011,
frontend na 5174 e MariaDB do clone na 3307. A página de login respondeu
HTTP 200. A conta temporária de banco foi removida, as seis contas de
acesso sintéticas da rodada foram desativadas, suas sessões revogadas e
os arquivos locais de credencial descartados.

| SDD | Evidência obtida no clone |
| --- | --- |
| HML-04 | Encaminhamento, complementação, reencaminhamento, deferimento, indeferimento, histórico, auditoria, upload verificado, vínculo do anexo e isolamento entre equipes. |
| HML-05 | Criação, rascunho, submissão, aprovação fictícia futura, revisão independente, vínculo histórico, calendário, auditoria e rejeição de publicação normativa sem autorização. |
| HML-06 | Três diligências da regra fictícia 2 dias úteis, 1 corrido e 3 úteis, bloqueio da quarta, anexos, envio, recebimento, resposta, encerramento procedente e insuficiente, suspensão, retomada e idempotência. Vencimento simulado na fixture e scheduler executado com MariaDB real para comprovar geração única de cada aviso. |
| HML-07 | Saldo e marco original preservados com sobreposição, devolução aprovada e afastamento, retorno, redistribuição autorizada sem reinício, limites de prorrogação, idempotência concorrente, histórico e manifestação de vigência. |

A primeira rodada avançada reproduziu o bloqueio indevido do relógio.
A consulta usava `task.id` em uma projeção que não incluía `id`. O
Prisma omitia o filtro e devolvia afastamentos de outras tarefas. A
correção usa o ID validado da rota e evita consulta de devoluções quando
falta ciclo. O caso com outra tarefa afastada e a retomada da tarefa
processual passaram depois da correção. O escalonamento usou o scheduler
real com seleção da fixture e vencimento controlado. O teste avaliou os
eventos no outbox com envio real de e-mail desativado.

A evidência local da rodada é
`.artifacts/hml-mariadb/tls-staging/bloco02-scenarios-df740ae5-5c67-4e41-8675-a092c8fcf528.json`,
SHA-256 `9db078420e49cc3cf8653cc4d86dbe4a85ad51868b2ff2fab250672aaa13b906`.
Prisma Validate e Generate, 688 testes offline do backend, 263 testes do
frontend, build e `git diff --check` passaram. O ESLint registrou zero
erros e sete avisos do frontend. Os cenários do clone comprovam a campanha
funcional delimitada e antecedem a homologação visual e integrada das
bases permanentes. Os SDDs 08 a 11 e a integração ao projeto original ficam
para a etapa seguinte.

