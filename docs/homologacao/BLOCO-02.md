# Bloco 02 — Implementação e lote candidato

## Baseline e isolamento

Worktree `C:\Projetos\Fluxo-HML`, branch `homologacao`. A referência operacional dos bancos HML continua com 15 migrações e assinatura `5d592aab12d0e853d5d541970fdc29696ffc659c1b499ccaf05436a299b74f42`. O planejador B-1.1.0 foi utilizado offline. As pendências candidatas ficam fora das pastas operacionais. Nenhuma DDL foi executada.

## Entregas presentes no código

| SDD | Implementado | Pendente |
| --- | --- | --- |
| 04 | Solicitação, decisão fundamentada e reencaminhamento, eventos append-only pela API, anexos vinculados, pendências da autoridade, auditoria e outbox interno. | Comprovar concorrência, RBAC e anexos no MariaDB real e validar visualmente. |
| 05 | Modelo relacional, classificação e CRUD de criação, rascunhos, submissão, histórico, comparação básica, aprovação local de versões fictícias com data futura e trava por ação, vínculo com uma versão e calendário da equipe. | Publicação normativa e delegação explícita, vigência de inativação de regra publicada, transição excepcional e simulação de impacto, configuração de referência persistida, marco de envio pelo analista. |
| 06 | Rascunho, envio oficial manual, recebimento, resposta, encerramento e cancelamento, com limites, ordem acumulada, anexos e auditoria. Caixa destinada ao usuário e confirmação autenticada de recebimento em escopo mínimo. Painel no detalhe, acompanhamento paginado por situação e indicadores no Kanban. | Resposta e anexos destinados ao destinatário interno sem ampliar a visibilidade da tarefa, filtros de equipe/responsável/tipo na UI, agendamento de avisos por vencimento, encerramento pendente e escalonamento. |
| 07 | Contagem em dias úteis pelo calendário versionado, fim de semana e feriado, saldo original, resposta antecipada, combinação de períodos e cálculo independente de risco de vigência. Afastamentos, retorno efetivo, redistribuição excepcional e reinício autorizado possuem serviços, política e migração candidata aditiva. | Integrar devoluções operacionais às suspensões sobrepostas, limitar prorrogações pela regra publicada e homologar manifestação e recalculo no MariaDB. |

### Endpoints e telas

- `GET/POST /api/v1/tasks/:taskId/deliberations`, `POST .../:id/decision` e `POST .../:id/resubmit`. A autoridade designada pode decidir se conservar competência e escopo. Secretário e gestor consultam `GET /api/v1/tasks/deliberations/pending` e `/deliberacoes`.
- `GET /api/v1/process-catalog`; `POST /categories`, `/types`, `/actions`, `/versions` e `/versions/:id/transition` sob o mesmo prefixo. A tela está em `/processos-e-prazos`. `POST /api/v1/tasks` mantém o formato anterior e aceita a classificação opcional `process`.
- `GET/POST /api/v1/tasks/:taskId/diligences`, `POST .../:id/events` e `GET /api/v1/tasks/diligences/overview` na tela `/diligencias`. Os envios exigem referência oficial, sem integração automática com SIGADOC. As escritas usam chave de idempotência e bloqueio do agregado.
- A seleção do tipo de tarefa preserva o contrato da tarefa comum. O prazo administrativo da tarefa processual é calculado separadamente. O painel de diligências mostra a vigência sem suspendê-la junto com a análise.

## Quadro informado pelo Secretário

O texto do pedido é a referência disponível no worktree para esta etapa. O documento normativo original não foi localizado nos arquivos do projeto; as referências a seguir são minuta, sem publicação institucional.

| Grupo | Ação | Minuta |
| --- | --- | --- |
| Convênios e parcerias | Distribuir celebração ou aditivo | 1 dia útil |
| Convênios e parcerias | Parecer de celebração ou aditivo | 15 dias úteis de análise; diligências 7, 5 e 3 dias úteis; marco pendente (envio ao analista ou envio pelo analista) |
| Convênios e parcerias | Parecer sobre prorrogação de vigência | Manifestação até um dia antes do término; diligências conforme autorização da ação |
| Convênios e parcerias | Conclusão da análise e novo cronograma | 15 dias úteis |
| Prestação de contas | Distribuir | Pendência entre 1 e 2 dias úteis |
| Prestação de contas | Parecer | 50 dias úteis de análise; primeira diligência pendente entre 10 e 15; segunda de 10 e terceira de 5 dias úteis |
| Máquinas e implementos | Conferir documentação | 2 dias úteis, com uma diligência de 2 dias úteis |
| Demais doações | Analisar | Pendência entre 4 e 5 dias úteis; diligências de 3 e 2 dias úteis |
| Aquisições e contratações | Elaborar DFD | 10 dias úteis |
| Aquisições e contratações | Elaborar ETP e Termo de Referência | 20 dias úteis |
| Aquisições e contratações | Complementar após apontamento jurídico | Pendência entre 5 e 10 dias úteis |
| Aquisições e contratações | Corrigir erro material, de forma ou redação | 2 dias úteis |

## Candidato offline para revisão

Manifesto `scripts/hml-migration-manifest-BLOCO02-candidate.json`, SHA-256 `1154bb0bf5a54d03814a2864cd0abbe65d14f4c69ab408bb5e0f0439cb42a384`. Ele é um inventário de revisão, sem uso como token de execução. O manifesto ativo e a assinatura aprovada da B-1.1.0 continuam inalterados.

| Migration | Instruções CREATE TABLE | SHA-256 |
| --- | ---: | --- |
| `20261204130000_task_deliberations` | 3 | `deb98ba65151dd224f2d734284076862562c275556440e742199dccd172e9b82` |
| `20261204131000_administrative_catalog` | 5 | `0bb7e5ad351356e81ecaeef100c5424cf39534b65b7ca5c10b8a04e5a391fabe` |
| `20261204132000_task_process_binding` | 1 | `d271010c25890fad40792cb22fae154ece5bb3bb5d1c61bd8a9cfaacda38bea1` |
| `20261204133000_task_diligences` | 3 | `0bea3efa8b3cb3b344782c1e71e38e04151cb02ad8d3712cc9c5181f87d86cc0` |
| `20261204134000_administrative_leaves` | 1 | `07248b9c3532b9d729f98a236c42beb76f0d363304a5dca4af1c6a624cbd3d53` |
| `20261204135000_task_administrative_manifestations` | 1 | `f708552105138778daae3110ca5f92e43c64acf430cbeb167312c29057ffe9f8` |

O conjunto atual cria 14 tabelas, sem ALTER, DROP, modificações em tabelas existentes ou inserção de dados. A estrutura resultante ainda não foi medida. A qualificação exige definir a leitura versionada do novo manifesto no executor, preservar o catálogo ativo dos dois bancos e confirmar os grants de `CREATE` para as novas tabelas, `REFERENCES` apenas nos alvos das FKs, `INSERT/UPDATE` no histórico e leitura estrutural e de triggers conforme o procedimento homologado. O manifesto lista os alvos para conferência. A conta de execução e o conjunto final de grants exigem verificação real. O lote referencia tabelas que ele próprio cria; a concessão de REFERENCES antes de sua criação é um cenário novo a validar com CREATE restrito por tabela. O executor deverá exigir uma referência estrutural aprovada ao final de cada migração do lote e preservar as referências independentes de teste e principal.

Depois de consolidar a implementação e o lote, solicitar autorização para um schema descartável na 3307. Antes de DDL, conferir janela UTC, identidade, TLS, CA e SAN, versão, hashes, prefixo de 15 migrações e backup protegido. Aplicar exclusivamente o incremento na referência; comprovar estrutura, ausência de órfãos, preservação dos dados, recuperação em falha controlada e revogação. Solicitar aceites distintos para banco de testes e banco principal. Na referência real, a restauração deve reconduzir o histórico e o digest aos do backup, incluindo se o MariaDB gravar DDL antes de devolver erro. Nenhuma assinatura posterior ao Bloco 01 foi atribuída à execução pretendida.
