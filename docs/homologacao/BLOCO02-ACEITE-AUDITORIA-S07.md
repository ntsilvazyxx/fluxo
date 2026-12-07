# Minuta S07 da correção de auditoria do Bloco 02

Em 07/12/2026, a estratégia estava aprovada e a execução do DDL aguardava
o aceite técnico e operacional específico. A leitura em TLS 1.3 confirmou
o clone com 21 migrações completas, apenas o bloqueio de exclusão na
auditoria e binlog desligado. A base de testes tem 15 migrações completas e
os dois triggers. A correção destina-se exclusivamente ao clone.

## Aceite consolidado submetido à confirmação final

Nathan declarou acumular a responsabilidade técnica de DBA e a responsabilidade
operacional como DBA e Desenvolvedor, com autoridade declarada para administrar
o projeto e seu ambiente de homologação. A declaração nesta conversa
identifica as duas atribuições. A confirmação final ainda deve registrar
o aceite de ambas para este escopo.

O aceite cobre exclusivamente o reparo de
`trg_audit_events_append_only_update` em `seaf_hml_ref_block02` e a
prova funcional nesse clone, na instância `127.0.0.1:3307`, ID `330700`.
O início efetivo `from` será o recebimento da confirmação final em UTC.
O fim efetivo `until` será `from + 08:00:00`. Ambos ficam pendentes até
a confirmação. O intervalo de backup registrado abaixo documenta apenas
a exportação.

| Evidência pré-reparo | Resultado |
| --- | --- |
| Arquivo protegido | `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-pre-reparo.sql` |
| Tamanho | 8.667.621 bytes |
| SHA-256 | `97e07867f64e925f6ee59523f13692e3db2a12695cab8481b88829bb6e639270`, registrado também no arquivo adjacente `.sql.sha256` |
| Janela UTC do backup | `2026-12-07T13:10:01.022Z` a `2026-12-07T13:10:02.534Z` |
| Transporte | TLS 1.3, cifra `TLS_AES_256_GCM_SHA384`, com validação da cadeia e identidade. SHA-256 da CA `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`. |
| Integridade | Duas exportações oficiais independentes idênticas. Conferência do checksum, 60 tabelas, 37 triggers, 21 históricos com hashes corretos e 2.767 registros de auditoria no SQL. |
| Isolamento | Zero outras sessões selecionavam o clone nas sondas anterior e posterior ao dump. Nenhuma das duas contas temporárias previstas existia. |
| Recuperação | Backup gerado pós-contenção e verificado por reexportação e inspeção estrutural. O ensaio conectado de restauração não foi executado nesta etapa. O DDL permanece bloqueado até a confirmação e a conferência de quiescência e dos demais controles da janela. |

O arquivo `bloco02-auditoria-aceite-pendente.json` na área protegida é a
minuta ainda sem vigência. O arquivo de aceite consumido pelo executor
foi emitido após a confirmação formal de Nathan em 07/12/2026.

## Execução autorizada e prova funcional concluída — 07/12/2026

- **Aceite formal:** ticket `BLOCO02-AUDITORIA-20261207`, arquivo protegido `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-aprovacao.json` (UTF-8, ACL restrita, SHA-256 `ad47cc1651d1d1d990194209564363020fee131e53a4e4089c8c46077fdf066c`).
- **Janela UTC:** `2026-12-07T13:23:19.185Z` a `2026-12-07T21:23:19.185Z`.
- **Recusa sem TLS:** comprovada para `seaf_hml_audit_definer@127.0.0.1` e `seaf_hml_ref_app_v2@127.0.0.1` (`ER_ACCESS_DENIED_ERROR`, errno `1045`, `SQLSTATE 28000`).
- **Aplicação (`Aplicar`):** código 0; migração `20261207120000_restore_audit_update_guard` concluída (21 → 22 no clone), estrutura mantida em `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`, triggers passaram para 38 (`105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce`), `trg_audit_events_append_only_update` com `DEFINER=seaf_hml_audit_definer@127.0.0.1` e demais 37 triggers preservados.
- **Restrição do definidor:** grants temporários revogados, mantido exclusivamente `GRANT TRIGGER ON seaf_hml_ref_block02.audit_events`, conta bloqueada com `ACCOUNT LOCK` e tentativa de login TLS rejeitada (`ER_ACCOUNT_HAS_BEEN_LOCKED`).
- **Prova funcional (`Verificar`):** código 0 — `{"insertAccepted":true,"updateBlocked":true,"deleteBlocked":true,"rollbackVerified":true}` (`SQLSTATE 45000`, `Audit events are append-only`).
- **Preservação e revogação:** `audit_events` preservado com **2.767 registros** e SHA-256 `14610981f1f3111134efc12b0ad6b3c4aeda1920412dedba32da350faa69cfd3`; conta `seaf_hml_ref_app_v2@127.0.0.1` revogada e removida (`DROP USER`); bases permanentes `seaf_gestao_hml_test` e `seaf_gestao_hml` intactas em 15 migrações e 38 triggers.
- **Journals:** `.artifacts/hml-mariadb/logs/audit-repair-BLOCO02-AUDITORIA-20261207-9a290fec-2724-4897-8e91-e578678b0804.jsonl` e `audit-repair-BLOCO02-AUDITORIA-20261207-c83ebd26-346e-492f-ba0c-d5eed9fde14e.jsonl`.
- **Próxima etapa:** aceite consolidado das 6 migrações em `seaf_gestao_hml_test` registrado em [BLOCO02-ACEITE-TESTE-S07.md](BLOCO02-ACEITE-TESTE-S07.md).

| Campo | Valor conferido ou ação para o aceite |
| --- | --- |
| Destino | `seaf_hml_ref_block02`, `127.0.0.1:3307`, ID `330700`, diretório `.artifacts/hml-mariadb/data` dentro de `C:\Projetos\Fluxo-HML`. |
| Instrução | `20261207120000_restore_audit_update_guard`, SHA-256 `0d8524e6a9a5043d5d535f88f63fdb8dec6a5bb4ce6cbbd594cd86ebc394da2c`. A instrução recompõe o mesmo `BEFORE UPDATE` da baseline. |
| Executor | `scripts/hml-audit-repair.mjs`, SHA-256 `58c83d0a69f475d1278e549906cdf7bfa751c929b786c1b554bffc1fca2319f8`. |
| Conjunto vinculado | SHA-256 `028b7980a44895ff59b49da2ed58cadf975bc05aacf9f37051c5f0b1321a6755`, incluindo manifesto, arquivos dos planejadores e da política, guarda HML e lock de dependências. |
| Compatibilidade | O executor da qualificação anterior, SHA-256 `a5941dd6135bd5f2dd0ae02fc090b3e0d213fde061e9a6e2d0de4602ed372cc4`, espera apenas `CREATE TABLE`. O novo executor confere o SQL contra o trigger original e admite uma única instrução `CREATE TRIGGER`. O planejador e os bloqueios passaram offline. A execução conectada dessa instrução ainda precisa de qualificação. |
| SQL mode observado | `IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION`, igual ao registrado no trigger vigente da base de testes. |
| Estrutura | `64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b`, igual antes e depois. Assinatura esperada dos triggers passa de `5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f` (37) a `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` (38); os definidores dos 37 existentes são verificados separadamente. |
| Aceites | Nathan declarou as duas responsabilidades. A confirmação final delimita o operador, a referência de aceite e a verificação de parada dos escritores na janela. |
| Janela | Oito horas a partir da confirmação final, com início e fim registrados em UTC antes do provisionamento ou da aplicação. |
| TLS e recuperação | CA, identidade, cifra e versão comprovadas na exportação. Conferir a recusa sem TLS nas contas temporárias após provisionamento. O backup pós-contenção está disponível sob ACL restrita. |
| Privilégios de aplicação | Conta nova `seaf_hml_audit_definer@127.0.0.1` com `REQUIRE SSL`. Temporariamente `SELECT, TRIGGER` apenas no schema literal do clone e `INSERT, UPDATE` em `_prisma_migrations` desse schema. Sem privilégios globais ou de delegação. |
| Privilégios de prova | Conta temporária `seaf_hml_ref_app_v2@127.0.0.1` com `REQUIRE SSL` e somente `SELECT, INSERT, UPDATE, DELETE` no schema literal do clone. Remover após o ensaio. |
| Definidor após aplicação | Revogar os grants temporários, bloquear o login do definidor e manter apenas o privilégio de trigger em `audit_events` necessário à execução. O DBA verifica o privilégio residual antes da prova de runtime e comprova que a conta de prova foi removida ao fim. |

`node scripts/hml-audit-repair.mjs Planejar` imprime o contexto e não usa o
banco. Após verificar os aceites no chamado oficial, registrar os campos do
contexto em `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-aprovacao.json`
com ACL restrita. Incluir `status`, `ticket`, `dba` e `operation` (cada um
com `decision`, `name`, `reference`), `operator`, `from`, `until`,
`sqlMode`, `tlsEvidence`, `recoveryEvidence`, `revocationEvidence`,
`quiescenceEvidence`, `backupSha256` e a lista ordenada `grants`.
As URLs das contas entram por variáveis de ambiente protegidas
(`HML_AUDIT_REPAIR_DATABASE_URL` e `HML_AUDIT_PROOF_DATABASE_URL`).
O programa recusa `Aplicar` e `Verificar` na ausência do aceite.
Antes de abrir a conexão para `Aplicar`, ele confere o SHA-256 do backup
aprovado em `.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-pre-reparo.sql`.

## Ordem e recuperação

1. Parar os escritores do clone na janela e registrar os 21 históricos,
   estrutura, triggers, contagem e digest de auditoria. Conferir backup
   pós-contenção e evidência de recuperação em destino descartável conforme S07.
2. Aplicar com a nova conta TLS e o manifesto aferido. O executor confere
   instância, sessão, janela, grants, lock, histórico e estrutura antes de
   gravar. Após o DDL, valida definidores, os 38 triggers e o mesmo digest
   dos registros de auditoria antes de concluir o histórico número 22.
3. O DDL pode confirmar alterações implicitamente. Havendo falha entre
   o registro parcial e o final, interromper a operação, revogar o acesso
   e anexar estado do trigger, registro de migração e journal. O DBA
   aprova a recuperação ou a reconciliação controlada. O executor recusa
   a repetição automática sobre histórico parcial.
4. Após reduzir e bloquear a conta definidora, executar `Verificar` com
   a conta de prova. Inserir um evento sintético em transação, exigir
   `SQLSTATE 45000` em tentativa de atualização e exclusão desse evento,
   confirmar seu conteúdo e fazer rollback. Confirmar a ausência do evento
   de prova e preservar as evidências estruturais e de dados.
5. Revogar e remover a conta de prova, arquivar resultados e repetir a
   regressão direcionada. Somente então registrar a prova funcional como
   aprovada.

## Solicitação consolidada para seaf_gestao_hml_test

Minuta condicionada à prova acima. O primeiro destino permanente é
`seaf_gestao_hml_test` na mesma instância, com 15 migrações e 38 triggers
confirmados. A trilha esperada é o lote original de seis migrações,
15 → 21. A correção é específica do clone, onde o trigger está ausente.
O executor histórico rejeita a correção e o executor novo rejeita a base
permanente. O executor e o manifesto do lote definitivo devem ser
aferidos para esse destino depois da prova. Preserve os SQLs e catálogos
já aprovados. Use a tabela de hashes do
[relatório de retomada](BLOCO02-RETOMADA-20261207.md).

O chamado deve conferir os hashes finais, assinaturas inicial e final de
estrutura e triggers, identidade e TLS, grants de menor privilégio,
janela UTC, backup e recuperação. No teste, validar as 14 novas tabelas,
236 índices distintos, 279 constraints, 119 FKs, zero órfãos, 38 triggers,
bloqueios positivos e negativos da auditoria, 21 históricos concluídos,
regressão direcionada e revogação dos privilégios. A etapa do principal
exige aceite separado com as evidências de teste. Os cinco pontos
normativos e o retroativo permanecem em decisão institucional.

