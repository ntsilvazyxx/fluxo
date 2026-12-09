# Plano único de homologação conectada — Bloco 02

## Estado atual

As seis migrações do Bloco 02 estão no diretório de candidatos e não foram aplicadas.
O manifesto candidato é `C:\Projetos\Fluxo-HML\scripts\hml-migration-manifest-BLOCO02-candidate.json`.
O SHA-256 do manifesto é `1154bb0bf5a54d03814a2864cd0abbe65d14f4c69ab408bb5e0f0439cb42a384`.

## Destino autorizado por etapa

1. Banco descartável isolado na instância `127.0.0.1:3307`.
2. Após a qualificação do descarte, banco `seaf_gestao_hml_test`.
3. Após aceite técnico e operacional distinto, banco `seaf_gestao_hml`.

Nenhuma alteração é autorizada na porta `3306`, em bancos DEV, no projeto original ou em produção.

## Precondições obrigatórias

- Confirmação da branch `homologacao` e do diretório `C:\Projetos\Fluxo-HML`.
- Confirmação de TLS, CA, SAN, MariaDB 10.11.16 e Server ID `330700`.
- Prefixo de 15 migrações homologadas confirmado nos dois bancos HML.
- Hash real de cada arquivo SQL conferido contra o manifesto.
- Backup protegido antes de qualquer DDL.
- Conta temporária exclusiva, com grants limitados ao lote.
- Janela UTC registrada.
- Manifesto novo aprovado; a assinatura do Bloco 01 não pode qualificar um manifesto diferente.

## Aplicação

- Criar somente um schema descartável novo.
- Preservar os bancos HML existentes.
- Executar somente `CREATE TABLE` aditivo, sem `ALTER TABLE`, `DROP TABLE`, triggers ou inserção normativa.
- Integrar a leitura das seis migrações ao executor homologado em uma revisão de manifesto distinta.
- Executar uma migração por vez na referência descartável.
- Confirmar `_prisma_migrations`, tabelas, índices, FKs, integridade referencial e ausência de órfãos após o lote.
- Repetir o ensaio de falha controlada e restauração.
- Revogar grants temporários e restaurar o estado da conta aplicadora.

## Campanha MariaDB

- Aplicação e rollback controlado no banco descartável.
- Aplicação no banco de testes somente após aceite da qualificação descartável.
- Regressão estrutural do prefixo de 15 migrações.
- Testes de integração dos módulos de deliberação, catálogo, vínculo processual, diligência, afastamento e manifestação.
- Isolamento RBAC: ADMIN MASTER, Secretário, Gestor e Técnico.
- Concorrência entre decisões, eventos de diligência e registros de afastamento.
- Idempotência com repetição da mesma chave e `expectedVersion`.
- Locks e ausência de transição dupla sob duas requisições concorrentes.
- Preservação de anexos e deduplicação da infraestrutura existente.
- Auditoria e outbox para todas as escritas.

## Prazos administrativos

- Contagem em dias úteis com feriados e expediente versionados.
- Exclusão do marco inicial e inclusão do vencimento.
- Cenário original de 15 dias, consumo de quatro dias e saldo de 11.
- Envio de diligência suspendendo e preservando o saldo.
- Resposta após três dias úteis retomando exatamente o saldo restante.
- Suspensões sobrepostas de diligência, afastamento e devolução.
- Encerramento de uma causa sem retomada quando outra causa permanece ativa.
- Última diligência vencida encerrando sem atendimento e retomando o prazo.
- Vigência independente da suspensão da análise.
- Manifestação até o limite parametrizado.
- Prorrogação antes do vencimento, com limite, adicional e justificativa parametrizados.

## Homologação visual

- Desktop, tablet e celular.
- Deliberação: solicitação, decisão, complementação e reencaminhamento.
- Catálogo: categorias, tipos, ações, rascunho, aprovação fictícia futura e inativação.
- Tarefa processual: seleção de ação e vigência.
- Diligência: rascunho, envio, recebimento, resposta, anexos e encerramento.
- Afastamento: abertura, previsão, retorno efetivo e redistribuição excepcional.
- Manifestação: referência oficial e data efetiva.
- Kanban: indicação de deliberação e diligência sem criar quarta coluna.
- Regressão do Bloco 01: links, anexos, carga ativa e fluxo anterior.

## Critérios objetivos de aprovação

- Todas as seis migrações aplicadas em ordem com hashes íntegros.
- Nenhum `ALTER TABLE`, `DROP TABLE`, trigger novo ou dado normativo aplicado fora do manifesto aprovado.
- Estrutura final igual ao inventário aprovado.
- Dados anteriores preservados e zero órfãos.
- 15 migrações anteriores preservadas e novas migrações visíveis sem rollback.
- Suíte conectada aprovada para RBAC, concorrência, idempotência e auditoria.
- Valores divergentes não publicados como definitivos.
- Homologação visual sem overflow ou ação sem contrato.
- Regressão dos Blocos 01 e testes automatizados aprovada.
- Revogação da conta temporária e restauração de grants confirmada.
