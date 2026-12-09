# Aplicação permanente do Bloco 02

## Estado atual

As seis migrações foram qualificadas somente em `seaf_hml_ref_block02`.
Nenhuma migração foi aplicada em `seaf_gestao_hml_test` ou `seaf_gestao_hml`.

## Primeiro destino — banco de testes

Aplicação somente após aprovação técnica e operacional específica para `seaf_gestao_hml_test`.

Pré-condições:

- Preservar as 15 migrações anteriores.
- Preparar novo manifesto exclusivo do Bloco 02.
- Confirmar hashes reais dos seis arquivos SQL.
- Confirmar TLS, CA, SAN, janela UTC e conta temporária.
- Criar backup verificável antes de DDL.
- Confirmar o prefixo estrutural aprovado.
- Confirmar mínimos grants aditivos e revogação.
- Confirmar que o backend está parado durante a janela.

Critérios:

- 21 migrações concluídas sem rollback.
- 14 novas tabelas presentes.
- Índices, constraints e FKs consistentes.
- 38 triggers preservados.
- Dados anteriores preservados e zero órfãos.
- Compatibilidade Prisma/MariaDB.
- Testes integrados aprovados.
- Conta temporária revogada.

## Segundo destino — banco principal

Só após aceite formal separado do banco de testes.

O procedimento exige evidência do teste, integração, recuperação e aprovação técnica/operacional.

Pré-condições adicionais:

- Backup completo do banco principal.
- Plano de restauração localizado e ensaiado.
- Manifesto exclusivo, não reutilizando qualquer assinatura anterior.
- Aceite específico do banco de testes.
- Janela operacional separada.
- Presença da operação habilitada para parar/retomar serviços.

## Histórico

O novo lote deverá registrar somente após execução bem-sucedida de cada instrução:

- nome da migração;
- checksum;
- horários;
- contagem de instruções;
- ausência de rollback;
- assinatura estrutural final.

## Não autorizado

- Aplicação sem novo aceite.
- Uso do manifesto ou da assinatura do Bloco 01.
- Alteração da 3306.
- Prisma Migrate conectado.
- `db push`, `reset` ou edição de migrações aplicadas.
- Uso do projeto original.
