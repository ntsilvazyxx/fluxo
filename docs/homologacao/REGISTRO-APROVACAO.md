# Registro de aprovação para preenchimento

**Situação atual** — pendente. A autorização disponível cobre implementação e testes offline.

| Campo | Preenchimento pelo DBA e operação |
| --- | --- |
| Chamado e escopo | Aprovar em conjunto emissão/instalação da cadeia TLS, ativação, reinício apenas da instância dedicada, ensaio, contas temporárias, execução dos lotes e retirada dos grants. |
| Instância, schemas e ordem | `127.0.0.1:3307`, ID 330700, datadir `.artifacts/hml-mariadb/data`. Teste `seaf_gestao_hml_test` antes da HML principal `seaf_gestao_hml`. |
| Versão, cliente e hashes | Executor 1.0.0, MariaDB Connector/Node.js 3.5.4 e SHA-256 emitido por `Planejar` após registrar as chaves públicas. Anexar inventário das 14 migrações e hashes. |
| TLS | CA aprovada com SHA-256, certificado SAN IP 127.0.0.1, TLS 1.2/1.3, prova de cadeia, identidade, cifra, recusa de conexão insegura e ausência de credenciais em processos/logs. |
| Contas e grants | Contas `seaf_hml_ddl_test` e `seaf_hml_ddl_app` com `REQUIRE SSL`, lista exata de grants, estratégia do definidor dos triggers e procedimento de revogação. |
| Ensaio, auditoria e recuperação | Identificar referência de estrutura e triggers, evidência de restauração descartável, logs da janela, responsável pela recuperação e ponto de parada. |
| Janela e pessoas | Registrar início e fim UTC, com até oito horas, nome do operador e identificação dos responsáveis pela aprovação técnica e operacional. |
| Assinaturas | Fornecer as chaves públicas Ed25519 das autoridades por canal confiável. As chaves privadas ficam com os respectivos responsáveis. |

## Formato aceito pelo executor

Cadastrar as duas chaves públicas distintas em `scripts/hml-migration-trust.json` após validação de procedência. Executar `Planejar` novamente, pois a confiança pública faz parte do hash do executor. O envelope JSON externo contém `payload`, `technical` e `operational` em Base64. O `payload` contém os bytes UTF-8 do JSON assinado pelas duas autoridades e cada campo de assinatura contém a assinatura Ed25519 desses mesmos bytes.

O JSON assinado deve incluir:

- `ticket`, `from`, `until`, `operator`, `technicalApprover`, `operationalApprover`.
- `version`, `connector`, `host`, `port`, `instanceId`, `dataDirectory`, `database`, `mode` e `account`.
- `manifestSha256`, `executorSha256` e `caSha256`.
- `structure` e `triggers` com os SHA-256 do ensaio, coletados pelo procedimento aprovado usando `readStructureFingerprints`. Os triggers devem usar o definidor esperado em cada schema.
- `tlsEvidence`, `recoveryEvidence` e `grants`. A lista de grants contém os privilégios em ordem alfabética, separados por vírgulas, seguidos de ` ON ` e do escopo literal. O executor verifica `REQUIRE SSL` separadamente.
- No banco principal, `testAcceptance` com o SHA-256 do aceite dos testes reais. Antes de executar no principal, colocar o documento de teste com esses bytes em `.artifacts/hml-mariadb/logs/hml-test-acceptance.json`.

A mesma decisão formal pode cobrir o plano inteiro. Cada combinação de modo e schema usa um envelope com escopo próprio. O aceite da execução no banco de teste precede o envelope efetivo para o principal. [Política S07](../MARIADB-TLS-S07.md) · [Operação do executor](EXECUTOR-MIGRACOES.md)
