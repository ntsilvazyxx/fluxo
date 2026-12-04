# Transferência do Fluxo para outra máquina

Checkpoint de desenvolvimento do Bloco 02 em `homologacao`, a partir de
`dfd24ba03e1e6a9106488f1e3e193d33f6027e84`. O projeto de origem é
`C:\Projetos\Fluxo-HML`. Consulte o [HANDOFF](docs/homologacao/HANDOFF.md)
para o histórico das campanhas e decisões de homologação.

## Arquitetura e versões

O Fluxo é um monólito modular. O frontend React 19 usa Vite, TypeScript,
Tailwind CSS, React Router e Vitest. A API REST Express 5 está em
`backend/src`, sob `/api/v1`. Ela reúne tarefas, Kanban, autenticação, equipes,
anexos, chat, notificações, catálogo processual, deliberações, diligências e
relógio administrativo. Prisma e o adaptador MariaDB fazem a persistência.
O outbox processa notificações, lembretes e recuperação de senha. Os objetos de
anexo, imagem e chat ficam no armazenamento privado do servidor. O SQL guarda
seus metadados, e os binários exigem transferência e verificação separadas quando
necessários para uma campanha.

| Componente | Versão verificada |
| --- | --- |
| Node.js | 26.13.0 |
| npm | 11.20.0 |
| MariaDB | 10.11.16 |
| Prisma CLI e Client | 7.10.1 |

## Código e dependências

A branch `homologacao` já contém o checkpoint de código
`e7ca431623aba5e4f1bf411880d027c81262e9b0`. Clone na pasta `Fluxo-HML`.
O guard HML usa o nome do checkout e o diretório de dados da instância
dedicada para verificar o isolamento.

```powershell
git clone --branch homologacao --single-branch https://github.com/ntsilvazyxx/fluxo.git C:\Projetos\Fluxo-HML
Set-Location C:\Projetos\Fluxo-HML
npm.cmd ci
npm.cmd run prisma:validate
npm.cmd run prisma:generate
npm.cmd run test:safe --workspace backend
npm.cmd run test --workspace frontend
npm.cmd run lint
npm.cmd run build
```

O remoto é público e essa visibilidade recebeu autorização institucional.
O checkpoint já estava no GitHub quando a auditoria final confirmou que uma
senha de fixture do histórico ainda é válida no snapshot. A publicação da
revisão final do guia e das regras de quebra de linha ficou suspensa.
O build estático sai em `frontend/dist` e `dist`.

## MariaDB, certificados e ambiente

1. Provisione uma instância MariaDB 10.11 dedicada, vinculada a
   `127.0.0.1:3307`, com `server_id=330700` e diretório de dados
   `.artifacts/hml-mariadb/data` dentro do checkout. Crie a CA de homologação
   ou use a CA aprovada e emita o certificado do servidor com SAN IP
   `127.0.0.1`. Configure no servidor o certificado, a chave privada e a
   cadeia. O backend e o HeidiSQL recebem somente a CA PEM e verificam cadeia
   e identidade do servidor. Proteja a chave do servidor com ACL restrita.
2. Use `.env.example` como base para um `.env` local com ACL restrita.
   Configure `NODE_ENV=development`, `FLUXO_ENV=HML`, `PORT=3011`,
   `VITE_FLUXO_ENV=HML`, `VITE_API_URL=/api/v1`,
   `SEAF_LOCAL_API_PORT=3011` e `CORS_ORIGINS` e `APP_BASE_URL` iguais a
   `http://localhost:5174`. Mantenha `COOKIE_SECURE=0` no HTTP local,
   `MAIL_ENABLED=0`, `LOGIN_RATE_MAX_ATTEMPTS=10`,
   `RUN_DATABASE_INTEGRATION=0` e `RUN_CHAT_REAL_HOMOLOGATION=0`.
3. Para o Bloco 02 descartável, use `HML_DISCARDABLE_REF=1`,
   `DB_TRANSPORT=tls` e `DB_TLS_CA_FILE` apontando para a CA.
   `DATABASE_URL` e `TEST_DATABASE_URL` precisam do alvo
   `seaf_hml_ref_block02` em `127.0.0.1:3307` e de uma conta descartável
   esperada pelo guard (`seaf_hml_ref_app_v2` ou `seaf_hml_ref_app`).
   Provisione uma senha nova e escape seus caracteres reservados na URL
   `mysql://`. Use uma conta administrativa autorizada, separada do runtime,
   para importar. A conta de runtime deve ter DML apenas no schema descartável.
4. Gere valores independentes de 32 bytes em hexadecimal para
   `JWT_ACCESS_SECRET` e `AUTH_DATA_ENCRYPTION_KEY`, mantendo-os no local
   protegido de configuração. Prepare os diretórios privados de mídia,
   o marcador do volume S04 e o ClamAV conforme a
   [configuração HML](docs/homologacao/ENVIRONMENT.md). Após aprovar o destino
   e conferir os seletores do guard, inicie `npm.cmd run dev` e verifique
   `/api/v1/health` e `/api/v1/health/ready` na porta 3011 e a tela
   `http://localhost:5174/login`. Os launchers
   `scripts/Start-Hml.ps1`, `Stop-Hml.ps1` e `Get-HmlHealth.ps1`
   pertencem à rotina HML existente. Os scripts `hml-block02-*.mjs`
   incluem operações de provisionamento, gravação e limpeza. Leia seus
   alvos e pré-condições antes de executar qualquer um.

A [S07](docs/MARIADB-TLS-S07.md) exige TLS 1.2 ou superior com CA explícita e
validação do host por padrão. A exceção explícita de loopback vale apenas para
desenvolvimento ou teste nos destinos previstos. O ensaio nativo existente é
restrito a esse modo, e o DBA aprova o uso de clientes externos de backup e
restauração. O Prisma CLI permanece limitado a operações offline de schema.
Veja o [procedimento da alternativa B](docs/homologacao/ALTERNATIVA-B.md) para
o caminho de DDL qualificado.

### Rotação de chaves

A rotação do segredo JWT invalida os tokens de acesso assinados com a chave
anterior. Sessões de refresh são tratadas separadamente e precisam de
revogação controlada caso a intenção seja encerrar todos os logins. A rotação
da chave AES-256-GCM faz com que o código deixe de conseguir abrir registros
selados pela chave anterior. O token de recuperação no outbox é um exemplo.
Para recuperar conteúdo necessário, o responsável precisa da chave original
associada ao registro e de preservar o identificador usado como contexto de
autenticação. Planeje a abertura e resselagem em ambiente isolado, ou expire e
reemita os artefatos efêmeros de teste por procedimento autorizado. O inventário
encontrou 28 eventos de recuperação com conteúdo selado, todos processados, e
zero tokens de recuperação com validade ativa. Nenhum teste de restauração
criptográfica foi executado.

## Backup, classificação e integridade

- Arquivo local protegido e fora do Git em
  `C:\Projetos\Fluxo-Transferencia\seaf_hml_ref_block02.sql`.
- Tamanho de 7.831.732 bytes. O arquivo adjacente `.sql.sha256` registra
  `51e661529cf5bcad6cb3d6b1ece99b7de6c5d95c7b62318ade9021a138efee66`.
- A reexportação independente via `mariadb-dump` conferiu com o arquivo,
  exceto pelo horário no rodapé. A conexão conferiu a identidade do servidor,
  usou TCP, validou CA e SAN e negociou TLS 1.3. O snapshot InnoDB foi obtido
  em transação única com triggers, rotinas, eventos e dados binários em
  hexadecimal habilitados.
- Inventário ao vivo e no dump com 60 tabelas InnoDB, 236 índices, 279
  constraints (119 FKs, 60 PKs, 63 UNIQUE e 37 CHECK), 37 triggers, zero
  views, procedures, functions ou eventos e 21 registros de migração
  concluídos. O schema e todas as tabelas usam `utf8mb4_unicode_ci`.
- O clone herdou a base de testes descrita como fictícia na documentação
  HML. As 572 contas usam endereços reservados de exemplo/teste ou seguem a
  fixture `.local` da suíte de autorização. Os 598 alertas genéricos do
  scanner SQL corresponderam a UUIDs. A comparação com seis valores da
  configuração local encontrou zero correspondências no Git e no dump.
- Uma senha de fixture presente no histórico do Git ainda corresponde a
  21 hashes exportados, dos quais 14 pertencem a contas ativas. A consulta
  também encontrou 56 sessões sem revogação e dentro da validade. O snapshot
  integral preserva esses registros e o ciphertext de autenticação.
  Mantenha o arquivo sob ACL restrita. A origem de todos os campos livres
  e dos binários externos ainda exige confirmação. O eventual destino
  restaurado precisa de uma operação autorizada para retirar as credenciais
  de fixture e revogar as sessões antes de habilitar o runtime.

### Importação pelo HeidiSQL

1. Com autorização do DBA para o cliente e destino, confira o SHA-256 com
   `Get-FileHash -Algorithm SHA256 -LiteralPath <backup.sql>`.
2. Crie uma nova sessão TCP/IP no HeidiSQL para `127.0.0.1:3307` com conta
   administrativa temporária autorizada. Ative TLS com verificação de CA e
   identidade. Consulte `SELECT @@port, @@server_id, VERSION();` e
   `SHOW SESSION STATUS LIKE 'Ssl_version';` antes do import.
3. Crie e selecione um schema descartável vazio com
   `CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`. Para aproveitar o
   guard existente na campanha do Bloco 02, use um novo
   `seaf_hml_ref_block02` na instância dedicada de destino. O dump usa o
   schema selecionado na sessão. Em **Arquivo → Executar arquivo SQL**,
   selecione o dump e UTF-8. Trate o primeiro erro como falha do ensaio.
4. Compare estrutura, FKs, definidores, histórico e contagens de dados, e
   teste a execução dos triggers no schema descartável. Revogue os
   privilégios da conta temporária ao encerrar. A restauração conectada
   deste arquivo ainda precisa de ensaio autorizado.
   [Ajuda do HeidiSQL](https://www.heidisql.com/help.php?place=installer)

Todos os 37 triggers do dump têm `DEFINER=root@127.0.0.1`. A conta exata
deve existir no destino, com privilégios requeridos pelo corpo dos triggers.
Criar triggers com definidor diferente da conta usada para importar requer
privilégio administrativo apropriado para definir a identidade. Preserve o
SQL original e mantenha a conta do aplicativo separada. O snapshot anterior
tem 38 triggers. A diferença verificada é
`trg_audit_events_append_only_update`, criado pela migração
`20261111171000_add_integrity_constraints` e ausente no clone atual. O
discrepante afeta a proteção contra atualização de auditoria. Investigue a
causa e valide o catálogo antes de qualquer aplicação permanente.

## Migrações, validações e retomada

As 21 entradas concluídas em `_prisma_migrations` correspondem, por SHA-256,
aos 14 SQLs em `backend/prisma/migrations/`, ao incremento
`20261203150000_task_links` em `hml-pending/` e aos seis SQLs do Bloco 02
em `hml-candidates/`. O [inventário do Bloco 02](docs/homologacao/BLOCO-02.md)
lista os seis nomes e o manifesto candidato. O executor de qualificação do
clone usa `scripts/hml-migration-manifest-BLOCO02-executor.json`. A
documentação registra 15 migrações nas bases HML permanentes do Bloco 01.
Nenhuma migração foi executada nesta transferência.

| SDD | Evidência existente e cenário pendente |
| --- | --- |
| HML-04 | Deliberação e trilha implementadas. Repetir envio, complementação, reencaminhamento, decisão e anexo com fixture em andamento. |
| HML-05 | Criação de categoria pelo Secretário e rejeição ao Gestor verificadas. Confirmar publicação oficial, marco de envio e procedimento retroativo. |
| HML-06 | Fluxo e worker de lembrete/escalonamento implementados. Comprovar diligências 1, 2 e 3, bloqueio da quarta, anexos, conclusão e escalonamento conectado. |
| HML-07 | Relógio, afastamento, retorno e manifestação implementados. Comprovar redistribuição excepcional, prorrogação dentro/acima do limite e suspensões sobrepostas, inclusive por devolução. |

Validação offline desta transferência com Prisma Validate e Generate
aprovados, 685 testes do backend sem falhas ou ignorados, 263 testes em 29
arquivos do frontend, ESLint com zero erros e sete avisos no frontend,
build de produção e `git diff --check` aprovados. Uma cópia limpa conferiu
os bytes dos 21 SQLs e quatro manifestos e passou oito testes dos planos.
Há campanha histórica de API e visual no clone,
com quatro perfis e captura mobile. As respostas 400/422 dos fluxos
avançados permanecem pendentes de homologação.

A próxima etapa é obter autorização para a restauração TLS, confirmar a
classificação dos dados e reconciliar o trigger de auditoria. Em seguida,
provisione a instância da outra máquina, valide o restore e rode a campanha
independente a partir de uma fixture em andamento para HML-04, 06 e 07.
Registre cada resultado e avance HML-05 após decisão institucional. Os cinco
pontos normativos são o marco do parecer de celebração/aditivo, os prazos de
distribuição e de primeira diligência na prestação de contas, o prazo de
análise de demais doações e o prazo de complementação após apontamento
jurídico. A atualização retroativa segue pendente. Após esses aceites, siga a
[ordem de aprovação para os bancos permanentes](docs/homologacao/BLOCO02-PERMANENT-APPLICATION.md).
