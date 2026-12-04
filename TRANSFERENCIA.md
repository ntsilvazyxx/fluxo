# Transferencia do FLUXO para outra maquina

## Estado confirmado

- Projeto: `C:\Projetos\Fluxo-HML`
- Branch: `homologacao`
- Remoto: `https://github.com/ntsilvazyxx/fluxo.git`
- MariaDB: `127.0.0.1:3307`
- Server ID: `330700`
- Banco exportado: `seaf_hml_ref_block02`
- A porta `3306` e o projeto `C:\Projetos\Fluxo` nao foram alterados.

## Arquitetura e stack

- Frontend: React, Vite, Tailwind CSS e JavaScript/TypeScript.
- Backend: Node.js, Express e Prisma.
- Banco: MariaDB com UTC/datas administrativas controladas pelas regras do projeto.
- Arquitetura: monolito modular por modulos.

Versoes verificadas:

- Node.js: `26.13.0`
- npm: `11.20.0`
- Prisma: `7.10.1`
- @prisma/client: `7.10.1`
- MariaDB: `10.11.16-MariaDB`
- Server ID: `330700`

## Instalacao

```powershell
git clone https://github.com/ntsilvazyxx/fluxo.git
Set-Location C:\Projetos\Fluxo
git switch homologacao
npm.cmd install
npm.cmd run prisma:generate --workspace backend
npm.cmd run prisma:validate --workspace backend
npm.cmd run build --workspace frontend
```

O clone deve ser feito em uma pasta de trabalho de homologacao. Nao copie `.env`, credenciais, backups SQL ou `.artifacts`.

## Configuracao segura

1. Copie `.env.example` para `.env`.
2. Gere novos valores hexadecimais para `JWT_ACCESS_SECRET` e `AUTH_DATA_ENCRYPTION_KEY`.
3. Configure contas exclusivas de MariaDB e a CA TLS.
4. Nao reutilize senhas, tokens ou chaves desta maquina.
5. Mantenha `LOGIN_RATE_MAX_ATTEMPTS=10`.
6. Mantenha `DB_TRANSPORT=tls` para a porta 3307.
7. Nao envie `.env` ou credenciais ao Git.

Impacto da rotacao:

- Sessões existentes sao invalidadas.
- Dados sellados pela chave anterior nao sao automaticamente legiveis com a chave nova.
- Password reset tokens e outros valores protegidos podem depender da chave anterior.
- Antes de alternar para uma chave nova em dados reais, exporte, verifique e planeje migracao/deciframento controlado.
- O conjunto atual foi validado com dados sintéticos; nao confirme restauracao criptografada sem chave e plano separados.

## Backup

Arquivo externo ao Git:

`C:\Projetos\Fluxo-Transferencia\seaf_hml_ref_block02.sql`

SHA-256:

`51e661529cf5bcad6cb3d6b1ece99b7de6c5d95c7b62318ade9021a138efee66`

O arquivo e um dump MariaDB oficial. Preserva estrutura, dados sintéticos, índices, constraints, FKs, triggers, histórico Prisma, charset e collation.

### Importacao pelo HeidiSQL

1. Criar um schema descartável novo.
2. Selecionar charset `utf8mb4` e collation `utf8mb4_unicode_ci`.
3. Executar o SQL pelo cliente da conexao dedicada.
4. Validar `_prisma_migrations` com 21 registros concluidos.
5. Validar tabelas, 119 FKs, constraints, índices e triggers.
6. Criar uma conta exclusiva de restauracao com TLS.
7. Revogar a conta temporária apos a importacao.

### Definidores dos triggers

O dump contem triggers. O inventario atual registra `root@127.0.0.1` como definidor único dos 37 triggers exportados.

Em outra maquina:

- confirme a existencia da conta definidora esperada;
- preserve o SQL de `CREATE TRIGGER`;
- nao remova ou reescreva gatilhos para passar o importador;
- execute a importacao por conta administrativa autorizada;
- depois crie contas de runtime sem privilégio de trigger ou DDL, conforme a separação de papel.

Ha uma divergencia historica a documentar: a qualificação previa 38 triggers, mas o inventario exportado do schema descartavel encontrou 37. O numero aprovado no banco permanente nao deve ser presumido.

## Estado das migrações

Migrações versionadas confirmadas no banco exportado:

- 15 migrações homologadas anteriores mais os 15/11/2026 Bloco 01.
- Seis migrações candidatas do Bloco 02 existem no worktree:
  - `20261204130000_task_deliberations`
  - `20261204131000_administrative_catalog`
  - `20261204132000_task_process_binding`
  - `20261204133000_task_diligences`
  - `20261204134000_administrative_leaves`
  - `20261204135000_task_administrative_manifestations`

O dump registra 21 entradas concluidas no `_prisma_migrations`, incluindo 15 anteriores e seis candidatas.

Nenhuma aplicacao permanente esta autorizada.

## Estado dos SDDs

- HML-04: implementado offline e parcialmente conectado; complementacao, reencaminhamento e anexos exigem campanha independente.
- HML-05: catalogo relacional e rascunhos implementados; publicaçao normativa oficial e atualizacao retroativa permanecem bloqueadas.
- HML-06: fluxo básico implementado; campanha sequencial das tres diligencias, quarta bloqueada, anexos e escalonamento requerem conclusao.
- HML-07: relogio, suspensoes, afastamentos e manifestacao implementados; redistribuicao, prorrogação, sobreposição e prazos ligados a devolucao exigem homologacao.

## Testes e pendencias

Ultimos resultados registrados:

- Backend completo: 685 testes aprovados.
- Frontend: 263 testes aprovados.
- Prisma Validate e Generate: aprovados.
- Build: aprovado.
- ESLint: zero erros e sete avisos.
- Homologacao visual: desktop/mobile e quatro perfis executados no schema descartavel.
- Qualificacao estrutural: 60 tabelas, 119 FKs, 279 constraints, 236 índices e 37 triggers no banco descartável.

Pendencias:

- Cinco divergencias normativas.
- Atualização retroativa.
- Publicação normativa.
- Diligencias sequenciais completas.
- Redistribuição excepcional.
- Prorrogação dentro/fora do limite.
- Suspensões sobrepostas em banco permanente.

## Política S07

- MariaDB somente pela 3307.
- TLS com CA local.
- Contas separadas de runtime e DDL.
- Runtime sem CREATE, ALTER, DROP, REFERENCES, TRIGGER, SUPER ou GRANT OPTION.
- Nenhum Prisma Migrate ou db push conectado.
- Migracao permanente requer aprovação específica para o banco de testes e outro aceite para o banco principal.
- Nenhuma aplicacao permanente foi realizada.

## Proxima etapa

1. Importar o dump em schema descartável na outra maquina.
2. Confirmar `_prisma_migrations`, estrutura e triggers.
3. Configurar backend HML com conta de runtime exclusiva.
4. Executar cenarios independentes HML-04 a HML-07.
5. Confirmar os cinco pontos normativos.
6. Preparar aprovacao separada para `seaf_gestao_hml_test`.
7. Aplicar o lote apenas após autorizacao e repetir o processo no banco principal.
