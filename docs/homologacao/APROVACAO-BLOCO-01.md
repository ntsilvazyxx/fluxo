# Bloco 01 — Solicitação de aprovação da B-1.1.0

Situação em 04/12/2026: a B-1.1.0 foi aplicada e verificada em `seaf_gestao_hml_test` após os aceites técnico e operacional abaixo. A ida a `seaf_gestao_hml` exige o aceite expresso dos resultados da campanha real.

## Identificação verificável

| Artefato | SHA-256 |
| --- | --- |
| Rotina B-1.1.0, incluindo dependências verificadas pelo planejador | `0fb896005d33a97cf17ae74ed580eb307ddd36bb92a45472c68d5b0cfa3a7d4d` |
| Manifesto B-1.1.0 | `2341aa0d5e8b5333b0ee0c30e65a9d5331fef5f0446e2932c3a4ca7a7f8af9e4` |
| Migration `20261203150000_task_links` | `5d59cbf14861c52c285f63fc72a4a443028870a2e32a2c223fc9e30f08f9affe` |
| Manifesto das 14 migrações iniciais | `f7a6c5f97328d1be447a9a3ba7915a9059c72b43fb169e80e7324c3ce2185f8a` |
| Assinatura estrutural inicial registrada | `1b9c693c4a92a497a2920aff8c8e7b2d442733e89ab0c3553d2143eae9179970` |
| Assinatura estrutural após a 15ª migração | `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42` (medida no schema descartável) |

Reprodução offline pelo PowerShell em `C:\Projetos\Fluxo-HML`, branch `homologacao`.

```powershell
.\scripts\Invoke-HmlMigration.ps1 -Versao B-1.1.0 -Modo Planejar -Banco seaf_gestao_hml_test
node --test backend/test/security/hml-incremental.test.mjs backend/test/tasks/block01.test.js
```

## Escopo e impacto

MariaDB `127.0.0.1:3307`, Server ID `330700`, dados fictícios. A mudança é uma única instrução `CREATE TABLE task_links`. Adiciona uma tabela com cinco colunas, PK em `id`, índice em `(taskId, createdAt)` e FK `taskId → tasks.id` com `RESTRICT` em exclusão e atualização. A instrução não regrava linhas nem altera tabelas preexistentes ou triggers. O executor acrescenta somente um registro ao histórico Prisma e o conclui após a validação da estrutura.

O SQL do incremento está em `backend/prisma/hml-pending/`. O histórico inicial continua em `backend/prisma/migrations/`, cuja lista permanece vinculada aos procedimentos A e B-1.0.1. A execução do incremento usa o manifesto B-1.1.0, com verificação do prefixo, da identidade, da sessão TLS, dos privilégios e da assinatura estrutural em cada ponto aprovado. As referências aprovadas são independentes por banco.

## Privilégios temporários para o teste

Conta `seaf_hml_ddl_test@127.0.0.1`, com `REQUIRE SSL`, válidos somente na janela aprovada.

| Privilégio | Escopo e finalidade |
| --- | --- |
| `CREATE` | `seaf_gestao_hml_test.task_links`, criação da tabela |
| `REFERENCES` | `seaf_gestao_hml_test.tasks`, FK do manifesto |
| `INSERT, UPDATE` | `seaf_gestao_hml_test._prisma_migrations`, escrita do histórico |
| `SELECT, TRIGGER` | `seaf\_gestao\_hml\_test.*`, leitura dos metadados e visibilidade da definição de triggers pelo procedimento de verificação existente |

A qualificação confirmou em MariaDB 10.11.16 o conjunto do `SHOW GRANTS` e a concessão de `CREATE` na tabela ainda ausente. Consulte a [documentação de GRANT](https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/grant) e a [visibilidade de metadados de triggers](https://mariadb.com/docs/server/reference/system-tables/information-schema/information-schema-tables/information-schema-triggers-table). Para produção local de evidências, usar a conta temporária e o escopo que forem expressamente autorizados para o schema de referência. Na etapa posterior do banco principal, a conta é `seaf_hml_ddl_app@127.0.0.1`, com o conjunto equivalente no próprio banco e novo aceite.

## Qualificação, recuperação e decisão

1. Nathan autorizou a qualificação em `seaf_hml_ref_block01`. A janela registrada foi de 03/12/2026 às 17:51:35.2002243 UTC a 04/12/2026 às 01:51:35.2002243 UTC.
2. A qualificação confirmou 15 migrações, 46 tabelas, 86 FKs, 38 triggers e zero órfãos. A restauração recuperou a estrutura e os 14 registros iniciais; a aplicação final preservou 7.994 linhas de 44 tabelas. A conta temporária de qualificação foi revogada e removida. Ver o [relatório de validação](./VALIDATION-REPORT.md).
3. Registrar a decisão do DBA e da operação com nome, fundamento e referência verificável, horário inicial e final em UTC, hashes da rotina, do manifesto e da CA, evidências de TLS e recuperação, assinaturas estruturais antes e depois, assinatura de triggers, escopo dos grants, operador e procedimento de revogação. Preencher o JSON protegido somente com esses dados aprovados.
4. Antes de aplicar no teste, gerar e verificar o dump protegido. Em falha, interromper, preservar o log e o histórico parcial, revogar privilégios e usar o procedimento de restauração aprovado. A DDL do MariaDB pode efetivar alterações fora de uma transação. Consulte a [documentação de commits implícitos](https://mariadb.com/docs/server/reference/sql-statements/transactions/sql-statements-that-cause-an-implicit-commit). Uma execução parcial exige diagnóstico e recuperação aprovados antes de retomar.
5. Verificar estrutura, histórico e triggers do teste, revogar os grants de DDL e publicar a referência versionada aprovada desse banco. Rodar integração exclusivamente em `seaf_gestao_hml_test`. Apresentar os resultados, o hash da verificação e o hash do log real para o aceite antes de qualquer DDL no banco principal.

Formato do catálogo de cada banco em `.artifacts/hml-structure-<banco>.json`: `database`, `version`, `manifestSha256`, `migrations`, `structureSha256`, `approvalReference`. Manter o arquivo da versão inicial intacto. A presença de um catálogo de teste aprovado permite que o principal permaneça na versão inicial enquanto aguarda o aceite.

## Aceites registrados para `seaf_gestao_hml_test`

- **Aceite técnico.** Nathan, na qualidade declarada de DBA e desenvolvedor, aprovou os hashes da rotina, do manifesto, do SQL e da estrutura final, bem como as evidências de TLS, recuperação e isolamento. Referência: “FLUXO — Aceite técnico e operacional da B-1.1.0”, anexo `7a52d7a5-6cbf-4d02-b82a-b1e9dd432345`, seções 3 e 4.
- **Aceite operacional.** Nathan, como responsável declarado pela operação, autorizou o lote, a verificação, a revogação e a integração real somente no banco de testes. A janela anterior estava expirada. A nova janela foi de `2026-12-04T12:10:15.1496960Z` até `2026-12-04T20:10:15.1496960Z`. O início corresponde à primeira leitura do relógio UTC após a mensagem. Referência: mesmo anexo, seções 1, 2, 5 e 6.
- **Registro protegido.** `alternativa-b-1.1.0-aprovacao.json`, SHA-256 `a59150ddee79ce3243ccde844bfdd6a5bdb1fb3ecf0e7db8f782373500de0b7d`. O registro interno `BLOCO01-B110-TESTE-20261204` identifica a decisão local associada à mensagem.

### Solicitação anterior e referências

Aceitar expressamente a rotina B-1.1.0 e o manifesto identificados acima, a transição de 14 para 15 migrações, a assinatura inicial e a assinatura final qualificada. Indicar a janela UTC da operação e confirmar os papéis de DBA e operação para depósito do JSON protegido. A janela da qualificação não autoriza automaticamente esta aplicação.

| Campo da aprovação para o teste | Referência |
| --- | --- |
| Evidência consolidada | `ea145a4e7eae37266cc87b6c2bcedac66ef23b59eed9db31faa08596782c1f0e` |
| Auditoria por instrução e recuperação | `98ffad0ca915f806c69a9be2aa25cb89703b098ae6084c5d6a135afb4ea526dc` |
| TLS, CA e SAN | CA `50b11f5881ed160fb93fdd9a1a2fe692e025055dc2607f404fa9afe8311a653f`; TLS 1.3; complemento `1b77464cc123d1b2c1d9400726e8b081500f17fec2dad74db725ec9dc974476f` |
| Triggers da referência, normalizados sem definer | `105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce` |
| Dump do ensaio de recuperação | `8a352e9c64ac485e3fb6764cab356fcb680c26b576895b2aa51a066b8ab043d4` |
| Origem do lote | 14 migrações concluídas, estrutura inicial da tabela de hashes |
| Destino do lote | 15 migrações concluídas, estrutura final da tabela de hashes |

## Solicitação de aceite dos resultados e liberação do banco principal

A campanha final passou nos **112 testes reais de 13 suítes**, sem falhas ou casos ignorados. A checagem posterior confirmou 86 chaves estrangeiras, zero órfãos e estrutura, histórico e dados inalterados no banco principal.

| Evidência exigida na liberação | SHA-256 |
| --- | --- |
| Verificação de estrutura do banco de testes | `bdcd4be368174551f16026951da80b14caae8b85d6b9bc74e0063a56f1e6e06b` |
| Log consolidado da integração real | `2f4ae1298b254446977ccdadec733039ce8d4040dad59b4e768fb7deba45f9df` |
| Resumo da campanha de 13 suítes | `9260749d8ac0c886840147ebea80e011bd442dc2a38b53140d6eaf7f8803427a` |
| Isolamento e integridade pós-campanha | `8aaaa3a04fedd2ecb740406f50f69b6bd78eea3472df105bee8e35a144a90706` |

Solicita-se a Nathan o aceite expresso dos resultados e autorização para aplicar a B-1.1.0 exclusivamente em `seaf_gestao_hml`, de 14 para 15 migrações, dentro de nova janela UTC. O aceite deve vincular a verificação e a integração a esta decisão. O lote requer dump próprio do principal, concessões mínimas da conta temporária `seaf_hml_ddl_app@127.0.0.1`, aplicação de uma instrução, verificação, revogação e promoção da referência estrutural do principal. As aprovações do teste se limitam ao respectivo destino.

## 04/12/2026 — Aceite definitivo e aplicação no principal

- **Aceite técnico.** Nathan, na qualidade declarada de DBA e desenvolvedor, aceitou os 112 testes reais, as regressões, os hashes e as correções registrados nesta página. Referência: “FLUXO — Aceite definitivo e liberação do Bloco 01”, anexo `8a9a62bc-e578-48e9-95af-890ec70b9d53`, seções 1 e 4.
- **Aceite operacional.** Nathan, como responsável declarado pela operação, autorizou o lote B-1.1.0 de uma instrução em `seaf_gestao_hml`, a publicação dos serviços e a homologação com dados fictícios. Janela registrada `2026-12-04T12:34:10.1591824Z` a `2026-12-04T20:34:10.1591824Z`, a partir da primeira leitura UTC após a confirmação. Referência: mesmo anexo, seções 2 e 3.
- **Vínculo protegido.** A decisão atual mantém o ticket do teste para validar os hashes do resultado aprovado. Registro `alternativa-b-1.1.0-aprovacao.json`, SHA-256 `683412a53b946dc08461075f0f71694480334c99eb835f2695e3d7218458427a`. O aceite exclusivo do banco de testes foi arquivado antes da publicação do novo registro.
- **Aplicação.** A rotina, o manifesto, o SQL e as evidências mantiveram os hashes acima. O lote executou apenas `20261203150000_task_links`. O executor verificou 15 migrações e a assinatura estrutural esperada. O dump pré-lote do principal tem SHA-256 `3a8777c47369a8b8e833126b50311e79447a2cce0791552a519079b9bc205b9b`. Os grants temporários foram revogados, as concessões originais de definer foram restauradas, e a conta voltou a ficar bloqueada. Registro da aplicação `block01-principal-aplicacao.json`, SHA-256 `003c957710624f85a3fc582c9077f1b1bbc7eb203d16fce55acae3face44265f`.
