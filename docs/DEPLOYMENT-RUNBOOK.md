# SEAF — Preparação para implantação e recuperação

Data: 2026-11-12. Este documento é um procedimento para revisão institucional, não uma autorização de implantação. Nenhuma infraestrutura externa foi configurada na Fase 9.

> Política vigente solicitada em 2026-11-12: login somente por e-mail e senha, inclusive ADMIN MASTER. TOTP foi removido por mudança explícita de requisito; a exceção ao MFA do SDD 07 está **pendente de aprovação institucional formal**. Produção permanece **NÃO APTO**. Consulte `AUTHENTICATION-SECURITY.md` e a seção 14 de `PHASE-9-VALIDATION.md`. Recuperação por e-mail e ensaio SQL local foram preservados; SMTP real, HTTPS e operação institucional continuam pendentes.

## Pré-condições e bloqueios

- Aprovar o relatório `PHASE-9-VALIDATION.md`, a versão do código e a janela de mudança.
- Definir domínio, responsáveis, volume, disponibilidade, retenção, RPO e RTO. Os números de carga local não dimensionam um servidor institucional.
- Obter aprovação institucional formal da exceção de MFA: a política técnica solicitada usa apenas e-mail/senha, com risco residual em contas administrativas críticas. Não tratar a retirada de TOTP como homologação ou cumprimento de MFA.
- Recuperação está integrada à outbox; homologar SMTP real e entrega ao destinatário institucional antes de liberar produção.
- O restore SQL local foi ensaiado; homologar restauração coordenada com imagens/cofre, tempos e evidências no ambiente institucional.
- O modelo inicial é uma instância de API. Rate limit é em memória por processo; proxy e múltiplas réplicas exigem validação específica.

## Infraestrutura

Node.js >=22.12, npm compatível com o lockfile e MariaDB 10.11.x InnoDB são os requisitos de software atuais. A atualização de `file-type` exige Node >=22; o ambiente validado usa Node 24.16. Windows/PowerShell é suportado para desenvolvimento. XAMPP com root sem senha é somente configuração local e não é recomendação de produção.

Separar teste, homologação e produção, com contas de banco e diretórios diferentes. O usuário runtime do banco deve ter somente os privilégios de leitura/gravação exigidos; uma conta de migração separada aplica DDL e triggers na janela de manutenção. Não usar root, phpMyAdmin público ou portas MariaDB expostas externamente. Restringir acesso à API ao proxy/firewall; o servidor atual escuta a porta configurada e não implementa TLS próprio.

Executar a API como serviço sob usuário dedicado sem privilégios administrativos, com restart controlado e diretório de trabalho `backend`. Servir somente `frontend/dist` pelo servidor web. Reservar volume persistente privado para imagens e volume separado para backups criptografados; não usar o diretório de release como storage persistente.

## Variáveis de ambiente

Segredos pertencem ao cofre institucional ou ao arquivo local protegido por ACL; nunca ao Git, pacote público, screenshot ou log. Copiar `.env.example` apenas como modelo e preencher localmente. Não levar o `.env` pessoal ao serviço.

| Variável | Configuração de produção |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Porta interna da API; liberar somente ao proxy |
| `DATABASE_URL` | URL `mysql://` da conta runtime no banco aprovado; caracteres especiais da senha devem ser codificados para URL |
| `DB_TRANSPORT`, `DB_TLS_CA_FILE` | TLS estrito por padrão. Fornecer arquivo PEM da CA aprovada e usar a identidade do servidor na URL. Ver [S07](MARIADB-TLS-S07.md). |
| `TEST_DATABASE_URL` | Exclusivamente `seaf_gestao_test`; não é usada pelo runtime |
| `RUN_DATABASE_INTEGRATION` | `0` no runtime; `1` apenas no processo de teste |
| `JWT_ACCESS_SECRET` | Segredo aleatório exclusivo de pelo menos 32 bytes; guardado em cofre |
| `AUTH_DATA_ENCRYPTION_KEY` | 32 bytes aleatórios em 64 caracteres hexadecimais; chave independente para recuperação de senha via outbox, com backup protegido; não descartar chaves históricas de arquivos MFA sem autorização |
| `ACCESS_TOKEN_TTL_SECONDS` | Padrão atual 900; validar política institucional |
| `REFRESH_TOKEN_TTL_DAYS` | Padrão atual 30; refresh opaco rotativo, hash no banco |
| `PASSWORD_RESET_TTL_MINUTES` | Padrão atual 30; entrega via outbox/Nodemailer requer SMTP configurado |
| `COOKIE_SECURE` | `1`; HttpOnly e SameSite Strict já definidos pelo código |
| `CORS_ORIGINS` | Origens HTTPS exatas aprovadas; sem wildcard |
| `APP_BASE_URL` | URL HTTPS pública aprovada, utilizada nos links de notificações |
| `VITE_API_URL` | Definir no build; preferir `/api/v1` com proxy na mesma origem |
| `IMAGE_STORAGE_PATH` | Caminho absoluto privado, persistente, com ACL da conta de serviço |
| `MAIL_ENABLED` | `1` somente após aprovação e teste do SMTP |
| `MAIL_HOST`, `MAIL_PORT` | SMTP institucional; 465 usa TLS direto, demais portas exigem STARTTLS; certificado válido e TLS >=1.2 |
| `MAIL_USER`, `MAIL_PASS` | Conta dedicada, segredo em cofre |
| `MAIL_FROM`, `MAIL_FROM_NAME` | Remetente institucional autorizado; validar SPF/DKIM/DMARC com a equipe de correio |
| `LOGIN_RATE_WINDOW_MINUTES`, `LOGIN_RATE_MAX_ATTEMPTS` | Padrões atuais 15 minutos/10 tentativas; medir comportamento atrás do proxy |

O código recusa startup em `production` com segredo JWT curto/modelo, cookie sem Secure, URLs HTTP ou lista de CORS vazia. Isso não verifica certificado, qualidade aleatória do segredo, conectividade SMTP ou segurança do host.

## HTTPS, domínio e proxy

Usar certificado válido, redirecionamento HTTP → HTTPS e renovação monitorada. Manter SPA e API na mesma origem evita diferenças de site nos cookies Strict. Não alterar SameSite para acomodar uma topologia sem revisão e testes.

O proxy deve:

1. Encaminhar `/api/v1/` para a API preservando método, caminho, headers e cookies; não fazer cache de respostas autenticadas.
2. Servir assets versionados com cache longo e `index.html` com revalidação. Para rotas SPA, retornar `index.html`; nunca usar esse fallback em `/api/v1`.
3. Limitar upload a um valor ligeiramente acima de 10 MiB por causa do multipart (por exemplo, 12 MiB). A API continua limitando cada imagem a 10 MiB e a dez imagens ativas por ciclo.
4. Definir timeouts coerentes com transações curtas e upload, e bloquear acesso direto externo à API e ao banco.
5. Aplicar headers também ao frontend estático: CSP revisada (`script-src 'self'`, conexões para a API aprovada e `img-src 'self' blob:` como ponto de partida), `nosniff`, política de referer e proteção contra framing. Helmet da API não configura headers do servidor estático.
6. Validar rate limiting com clientes distintos. `trust proxy` não está habilitado: não confiar automaticamente em `X-Forwarded-For` recebido do cliente. Atrás de proxy, o limite da API pode agregar todos os usuários no IP do proxy; impor limites adicionais no proxy e homologar a cadeia de confiança antes da liberação.

## Sequência de implantação (não executada)

1. Confirmar commit aprovado e ausência de segredos/backups na release. Fazer snapshot de configuração protegida e backup consistente de banco + imagens. Pausar gravações e o worker durante o snapshot quando não houver estratégia coordenada.
2. Em homologação separada, executar `npm.cmd ci`, gerar o Prisma Client, rodar as validações e produzir `frontend/dist` com `VITE_API_URL` definitivo.
3. Conferir host, nome do banco, versão e checksums de migrações. Se a release exigir DDL, aguardar a aprovação do procedimento de migração do S07. O Prisma Migrate está bloqueado e a credencial de DDL deve permanecer separada da conta runtime.
4. Executar `npm.cmd run db:seed` quando necessário: sincroniza somente os perfis. Não há credencial administrativa padrão. Na instalação inicial, fornecer as variáveis `SEAF_BOOTSTRAP_ADMIN_*` só no processo de bootstrap e removê-las depois.
5. Instalar a release e configurar serviço da API (`npm.cmd start --workspace backend`) e servidor estático. Não usar `npm run dev`, `node --watch` ou Vite dev server em produção.
6. Validar `/api/v1/health` para liveness e `/api/v1/health/ready` para a conexão MariaDB. Validar SMTP e fila separadamente, depois login, refresh, logout e cookie Secure no navegador HTTPS.
7. Validar perfis e escopos, upload e leitura autenticada, entrega de notificações e SMTP com contas institucionais de homologação aprovadas. Liberar tráfego somente após aceite.

## Outbox e arquivos

O servidor atual inicia um worker embutido que processa outbox e agenda lembretes a cada minuto. Não existe CLI de worker independente nesta versão. Planejar uma única instância inicialmente. Claim usa CAS; envios SMTP têm semântica pelo menos uma vez, e uma falha após envio antes da confirmação pode gerar duplicação externa. O desligamento chama `stop()`, mas não aguarda explicitamente todos os efeitos em andamento: pausar e verificar a fila antes de manutenção.

Monitorar `PENDING`, `PROCESSING`, `FAILED`, idade do evento mais antigo, número de tentativas e `email_deliveries`. A recuperação de `PROCESSING` órfão ocorre após 30 minutos. Não editar manualmente eventos de negócio ou histórico para destravar a fila; investigar e definir procedimento de replay idempotente com auditoria.

Imagens usam staging, metadados transacionais, promoção e compensação de falhas capturadas. Não há job periódico de reconciliação após crash abrupto. Até existir esse job, prever inventário por leitura de staging/objects versus metadados, quarentena e revisão autorizada; não excluir arquivos automaticamente. A exclusão lógica preserva arquivos e histórico. Storage nunca deve ser publicado como pasta estática. Antivírus, quota e retenção dependem de política institucional.

## Backup, recuperação e rollback

Definir RPO/RTO, responsáveis, criptografia, rotação, retenção e cópia fora do host. Preservar também a chave JWT e a configuração por canal seguro separado; não colocar segredos em dumps compartilhados.

Para MariaDB InnoDB, planejar dump consistente com `mariadb-dump`/`mysqldump`, `--single-transaction`, `--routines`, `--triggers` e `--events`, incluindo `_prisma_migrations`. Não passar senha na linha de comando; usar arquivo de opções protegido. Evitar DDL concorrente durante o dump. Capturar imagens na mesma janela de consistência, manifestar checksums e testar a leitura do backup. Não usar `bdseaf.sql`: ele não contém os dados necessários à recuperação.

O ensaio de recuperação deve ocorrer em instância descartável aprovada, separada dos bancos existentes. Confirmar destino antes de importar, restaurar banco + objetos compatíveis, conferir versão e migrações, FKs, triggers, contagens, hashes de arquivos, histórico, sessões e login; medir RTO e perda de dados em relação ao RPO. Não foi executado um restore destrutivo em `seaf_gestao_test` ou em desenvolvimento nesta fase.

Rollback de código: pausar tráfego e worker, preservar logs saneados, retornar à release anterior somente se compatível com o schema. A estabilização adicionou a migração MFA e, posteriormente, a compensatória de arquivamento descrita abaixo. O código TOTP antigo espera outros nomes de tabelas/coluna; não basta retornar o código. Rollback com mudança incompatível de banco exige plano DBA e recuperação coordenada do backup, com aprovação por possível perda de gravações posteriores. Não apagar migrações, remover triggers, executar SQL inverso improvisado ou resetar o banco.

## Monitoramento e segurança operacional

Monitorar latência p50/p95/p99, 4xx/5xx/429/409, pool de conexões, deadlocks, tempo de consultas, CPU/RSS/heap, disco, quota de imagens, idade da outbox, falhas SMTP, expiração de certificado e sucesso/idade dos backups. Encaminhar logs para destino protegido com rotação e retenção; alertas precisam de responsável e teste de acionamento.

Os logs HTTP de falha incluem identificador de correlação, tipo e código; não incluem stack/query/payload. Não habilitar debug Prisma com argumentos em produção nem registrar Authorization, cookies, token de recuperação, senha, destinatário ou conteúdo de e-mail. Erros internos genéricos exigem diagnóstico em canal restrito sem reintroduzir payloads nos logs.

Checklist de liberação:

- [x] Login por e-mail/senha e recuperação preservados e testados localmente; TOTP removido tecnicamente.
- [ ] Exceção de segurança para ausência de MFA aprovada formalmente pela instituição, com risco e controles aceitos.
- [ ] Recuperação de senha e controles de autenticação homologados na infraestrutura institucional.
- [ ] SMTP institucional, remetente e TLS aprovados; e-mail real de teste autorizado entregue.
- [ ] Domínio, certificado, CORS, cookie Secure e proxy validados.
- [ ] Contas de serviço e banco com menor privilégio; acesso administrativo restrito.
- [ ] Volume privado persistente, quota, retenção e recuperação de imagens definidas.
- [ ] Backup e restore ensaiados, RPO/RTO aprovados.
- [ ] Monitoramento e alertas testados; procedimento de incidentes e replay da fila aprovado.
- [ ] Fluxos por perfil aprovados pelos usuários, incluindo gestão de usuários/equipes e política de auditoria.
- [ ] Navegadores/dispositivos institucionais e carga representativa homologados.
- [ ] Segurança de dependências revisada, release e rollback aprovados.
- [ ] Autorização explícita para implantação obtida.

## Estabilização — procedimento atualizado de autenticação e SMTP

**Migrações:** manter `20261112233000_auth_mfa_sessions` exatamente como aplicada. A revisão por senha adiciona `20261113001000_retire_mfa_preserve_history`: renomeia `auth_challenges` → `legacy_mfa_auth_challenges`, `mfa_credentials` → `legacy_mfa_credentials` e `user_sessions.mfaVerifiedAt` → `legacyMfaVerifiedAt`. Apenas arquiva; nenhum dado é descartado, nenhum índice/FK/trigger é removido. Modelos e coluna arquivados são ignorados pelo cliente Prisma e não participam da autenticação. As cinco migrações estão aplicadas exclusivamente em `seaf_gestao_test`. Para outro destino, obter autorização específica, backup, janela sem gravações e conferir a conexão antes de aplicar toda a cadeia. Não editar/pular migrações antigas, usar `db push`, reset ou recriar bancos. Desenvolvimento não foi modificado nesta revisão.

**Chave de proteção:** provisionar `AUTH_DATA_ENCRYPTION_KEY`, exatamente 64 caracteres hexadecimais de 32 bytes aleatórios, independentemente de `JWT_ACCESS_SECRET`. Não há fallback ou chave padrão. Guardá-la em cofre com backup separado e ACL restrita; sem a chave, a recuperação padrão por e-mail não funciona e em produção o startup é recusado. Login por senha não usa essa chave. Rotação exige procedimento de recifragem dos tokens pendentes; manter chaves históricas dos arquivos legados até decisão formal de retenção/descarte. Nenhum valor real foi adicionado a `.env.example` ou ao Git.

**Autenticação solicitada:** todos os perfis, inclusive ADMIN MASTER, usam e-mail/senha e recebem a sessão normal após validação. Não cadastrar aplicativo, QR Code ou códigos de segundo fator. TOTP não tem opção de reativação nesta versão. Argon2id, falhas genéricas, rate limiting, JWT curto, refresh rotativo, cookie HttpOnly/SameSite/Secure em HTTPS, revogação e autorização backend foram preservados. ADMIN MASTER continua sem acesso gerencial irrestrito.

**Segundo fator retirado e arquivos preservados:** serviços TOTP, cadastro, códigos e endpoints `/auth/mfa*` foram removidos; rotas antigas retornam 404. Credenciais, hashes de códigos e desafios existentes foram preservados sem classificação/descarte; não utilizá-los para autenticar. Restringir acesso aos arquivos legados/backups via ACL e privilégios do DBA; o ignore do Prisma não substitui essas proteções. Não divulgar segredos nem apagar registros manualmente. A aprovação institucional da exceção continua obrigatória.

**Recuperação de senha:** `/recuperar-senha` solicita o e-mail com resposta genérica. O serviço grava hash do token e evento de outbox na mesma transação; o token da mensagem é cifrado. O worker entrega o link temporário por Nodemailer, respeitando expiração e invalidando mensagens de tokens antigos/usados. O link usa `#token=...`, removido da URL pela interface, sem token em query string ou logs. Reset é de uso único, invalida os demais tokens pendentes e revoga sessões. Não consulta nem modifica arquivos MFA. O notifier padrão deixou de ser no-op; não configurar callbacks de teste no servidor de produção.

**SMTP:** TLS direto em porta 465; nas demais, STARTTLS é obrigatório. Certificados são verificados, TLS mínimo 1.2, `logger`/`debug` desligados e acesso de anexos por URL/arquivo desativado. Configurações adicionais: `MAIL_CONNECTION_TIMEOUT_MS=10000`, `MAIL_GREETING_TIMEOUT_MS=10000`, `MAIL_SOCKET_TIMEOUT_MS=30000`. Alterações devem ser positivas e compatíveis com a rede aprovada. Falhas geram estado de entrega `FAILED` e backoff da outbox; mensagens de erro são genéricas e não contêm token/senha. Sem SMTP ativo, a recuperação não registra sucesso fictício; ficará em retry/falha até configuração e deve gerar alerta.

**Informações necessárias da SEAF:** host/FQDN e porta, TLS direto ou STARTTLS, cadeia de certificados/CA institucional, método de autenticação ou relay autorizado, usuário/segredo entregues por cofre, remetente autorizado, SPF/DKIM/DMARC, limites de envio, conectividade/firewall, domínio público do link, responsáveis por falhas e retenção. OAuth2, se exigido pela instituição, requer integração específica antes da liberação; não foram usados credenciais reais ou servidores externos nesta fase.

**Sessões existentes:** em janela coordenada e somente após aceite institucional, aplicar a cadeia de migrações e liberar o código compatível. O campo histórico não condiciona sessões; sessões ainda ativas permanecem sujeitas à validade/revogação existente, sem exigir recadastro. Sessões revogadas não são reativadas. Não alterar permissões da Fase 8. O backup deve incluir chaves necessárias por canal separado do dump. Um rollback deve ser planejado com o DBA, preservando novos dados e arquivos legados.

## Ensaio de restauração isolado executado

Comando local: `node quality/restore-rehearsal.js`. O script valida origem `seaf_gestao_test`, cria destino novo `seaf_restore_test_<UUID>` e recusa nome já existente. Exporta com `--single-transaction --routines --events --triggers --hex-blob --skip-add-drop-table`, sem `--databases`/USE. Não importa em desenvolvimento nem no banco de testes. Credenciais são transmitidas somente ao processo local; dump e relatório permanecem em `.artifacts/`, ignorado pelo Git.

O ensaio compara dados de todas as tabelas por contagem e SHA-256, histórico/ciclos, migrações, definições de triggers (somente CRLF/LF normalizado), índices e constraints. FKs compostas são verificadas em conjunto com a semântica de NULL do MariaDB. A proteção append-only da auditoria é testada no clone. Não há operação de exclusão/recriação de banco, e clones de tentativas anteriores ficam preservados para inspeção. Os números finais e nomes dos destinos constam no relatório de validação e `.artifacts/restore-result.json`.

Isso é ensaio local de **banco**, não certificação do backup operacional de produção. Arquivos privados de imagens, chaves de cofre, agendamento criptografado/off-host, RPO/RTO institucional, restauração em host independente e teste de alertas continuam exigindo homologação institucional. Os dados sintéticos de MFA restaurados são cifrados com chaves efêmeras de teste e não constituem credenciais operacionais recuperáveis.

## Repetição na máquina do serviço sem implantação

Para continuar o desenvolvimento amanhã: transportar somente código versionado e lockfile, instalar Node compatível/XAMPP, criar os bancos locais vazios somente se ausentes, configurar um `.env` próprio e aplicar migrações e seed nos destinos conferidos. Se já existirem dados, preservar e verificar compatibilidade; não importar estrutura que contém `DROP TABLE`. Criar o administrador por bootstrap somente quando não houver outro. Os usuários criados no banco pessoal não acompanham o Git.

---

## Topologia e Artefatos Implementados (Pré-Implantação 2026-11-29)

Os artefatos operacionais padronizados para implantação em instância única estão versionados no repositório:

- **Containers:** [`Dockerfile`](../Dockerfile) multi-stage (`node:22-slim` para API não-root com usuário `node`, e `nginx:1.27-alpine` servindo `frontend/dist` compilado com `VITE_API_URL=/api/v1`) e [`.dockerignore`](../.dockerignore).
- **Orquestração:** [`docker-compose.yml`](../docker-compose.yml) com `mariadb:10.11` (sem porta pública, volume `seaf_mariadb_data`), `api` (volume `seaf_storage` em `/app/backend/storage`, `TRUST_PROXY=1`) e `web` (nginx nas portas `80`/`443` com volume `./infra/nginx/certs:/etc/nginx/certs:ro`).
- **Proxy Reverso & TLS:** [`infra/nginx/default.conf`](../infra/nginx/default.conf) com redirecionamento HTTP→HTTPS, `client_max_body_size 22m`, proxy `/api/v1/` sem cache e sem fallback de SPA, headers de segurança/CSP para estático, cache imutável em `/assets/` e revalidação em `index.html`.
- **Template de Produção:** [`.env.production.example`](../.env.production.example) contendo todas as variáveis obrigatórias (sem segredos reais).
- **Supervisão e Logs:** `docker-compose.yml` (`restart: unless-stopped`) ou [`infra/systemd/seaf-api.service`](../infra/systemd/seaf-api.service) para hosts sem container; rotação em [`infra/logrotate/seaf`](../infra/logrotate/seaf).
- **CI:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) validando lint, testes seguros, build com `VITE_API_URL=/api/v1`, `prisma validate`, `npm audit` e smoke build Docker.

### Comandos Reproduzíveis de Build, Migração, Backup e Verificação

1. **Build de produção** (o compose lê `.env.production`; nunca use o `.env` pessoal):
   ```bash
   cp .env.production.example .env.production  # preencher segredos via cofre antes do build
   docker compose --env-file .env.production build
   ```
2. **Base ClamAV (scanners habilitados no template):** popular o volume `seaf_clamav_db` antes de subir a API e repetir conforme a política de assinaturas:
   ```bash
   docker compose --env-file .env.production run --rm --user root -e CLAMAV_UPDATE_ON_START=1 api true
   ```
   O entrypoint falha em fechado se `clamscan` ou a base estiverem ausentes, impedindo upload sem verificação. Se a instituição optar por desabilitar os scanners, usar `ATTACHMENT_SCANNER_ENABLED=0` e `CHAT_ATTACHMENT_SCANNER_ENABLED=0` com risco aceito e aprovação formal.
3. **Subida dos serviços:**
   ```bash
   docker compose --env-file .env.production up -d
   ```
4. **Aplicação deliberada de migrações (11 migrações versionadas; nunca no startup automático):**
   ```bash
   SEAF_CONFIRM_MIGRATE=1 DATABASE_URL="mysql://seaf_migrator:***@mariadb:3306/seaf_gestao_prod" bash scripts/deploy-migrations.sh
   ```
5. **Backup consistente do MariaDB (antes de migrações e em rotina agendada):**
   ```bash
   mariadb-dump --defaults-extra-file=/etc/seaf/backup.cnf \
     --single-transaction --routines --triggers --events \
     seaf_gestao_prod > /var/backups/seaf/db_$(date +%F_%H%M).sql
   ```
6. **Verificações operacionais pós-subida (separadas do liveness):**
   - **Liveness HTTP:** `GET /api/v1/health` (retorna `200`; não verifica banco, SMTP ou outbox).
   - **Banco:** executar `npm run db:check` ou `SELECT 1` + conferir `_prisma_migrations`.
   - **Outbox & SMTP:** conferir `outbox_events` (`PENDING`/`FAILED`) e `email_deliveries` após teste autorizado de entrega.

### Itens Institucionais Permanecendo como PENDENTE

- [ ] Aprovação formal da exceção de MFA (uso exclusivo de e-mail/senha).
- [ ] Provisionamento de `JWT_ACCESS_SECRET` (>= 32 bytes) e `AUTH_DATA_ENCRYPTION_KEY` (64 hex) em cofre institucional.
- [ ] Homologação de SMTP institucional, remetente e entrega real autorizada.
- [ ] Domínio oficial e certificados TLS (`fullchain.pem` e `privkey.pem` em `/etc/nginx/certs`).
- [ ] Ensaio de backup/restore coordenado (banco + storage) no host institucional com RPO/RTO e responsáveis definidos.
- [ ] Autorização formal de janela e implantação em produção.
- [ ] Aprovação por escrito da exceção técnica dos 3 advisories *high* em `effect <=3.22.0` via `prisma`/`@prisma/config` (CLI de dev/migração; ausente em runtime) e plano de acompanhamento upstream.

## SDD-STORAGE-01 — Homologação e operação do armazenamento de anexos

Esta seção documenta a migração M23 (`20261211120000_database_attachment_storage`), já promovida para `backend/prisma/migrations/`. Nos modelos `.env.example`, `.env.production.example` e `.env.vm.example`, os drivers permanecem com padrão `local`; no ambiente funcional (`seaf_gestao_functional`), após o aceite e a aplicação da M23 em 11/12/2026, os três drivers operam ativos em `database` via `.seaf-local.env`.

### Arquitetura e configuração

| Variável | Arquivos | Padrão |
| --- | --- | --- |
| `ATTACHMENT_STORAGE_DRIVER` | Tarefas, diligências e deliberações | `local` |
| `IMAGE_STORAGE_DRIVER` | Imagens de tarefas | `local` |
| `CHAT_ATTACHMENT_STORAGE_DRIVER` | Anexos de mensagens | `local` |

Os valores aceitos são `local` e `database`. O backend carrega o `.env` na raiz da aplicação. O `iniciar_seaf.bat` passa os três valores de `.seaf-local.env` ao backend quando definidos no perfil. Mantenha as configurações de staging, scanner e volume. O volume com marcador `.seaf-task-files-volume` continua necessário para tarefas, diligências, deliberações e imagens. O chat usa `CHAT_ATTACHMENT_STORAGE_PATH` para staging e quarentena. O driver do chat é independente da chave `CHAT_ATTACHMENT_STORAGE_ENABLED`.

O fluxo de tarefas usa `task_files` para reserva, aprovação, quotas e estado. A diligência e a deliberação vinculam `task_attachments` ao registro oficial. As imagens usam a mesma reserva. O chat registra uploads aprovados em `chat_attachment_uploads` e publica os respectivos metadados em `chat_message_attachments`. A M23 adiciona `task_file_binaries` e `chat_attachment_binaries` (renomeadas pela M24 para `armazenamento_anexos_tarefas_diligencias` e `armazenamento_anexos_chat`), com um `LONGBLOB` por registro pai. Os metadados e a auditoria permanecem nas tabelas existentes. Listagens consultam os metadados e, quando necessário, apenas a chave do binário. Downloads passam pelo controle de acesso existente e conferem tamanho e SHA-256.

O ClamAV e as validações de formato continuam antes da publicação. A transação insere o binário junto com a publicação. A limpeza posterior atua sobre staging de novos uploads e pode ser retomada. A transferência de objetos históricos preserva os originais. A escolha do driver vale por categoria. O driver `database` só habilita downloads com binário íntegro no MariaDB. Registros sem aprovação verificável precisam de análise específica, ainda que exista um arquivo com hash correspondente.

### Ensaio isolado antes da ativação

1. Vincule a candidata M23 ao procedimento **Diagnosticar → Aplicar → Verificar** do S07. Use uma instância descartável aprovada, com datadir, porta e conta distintos, TLS estrito e uma restauração da M22. Confira identidade, histórico de migrações e tabela `task_file_gate`. O ensaio precisa de autorização para provisionar o destino e executar o DDL.
2. Aplique a M23 pelo mecanismo S07 homologado para esse destino. Exercite o upload com ClamAV, a publicação, o download, RBAC, os limites, a concorrência e a exclusão lógica. Inclua tarefa, diligência, deliberação, imagem e chat. Simule uma falha antes do commit e outra após o commit, seguida de retomada. Verifique que consultas de listagem não retornam a coluna binária.
3. Teste arquivos pequenos e próximos aos limites existentes. Meça latência, RSS, espaço InnoDB, log binário e duração de backup/restauração. Faça a exportação no HeidiSQL, restaure em destino autorizado separado e compare as contagens e o digest do verificador.
4. Resolva a divergência entre a contagem atual do banco funcional e a evidência histórica da M22. Faça novo inventário sobre a origem confirmada antes de solicitar o aceite de ativação.

O limite da coluna é 20 MiB. Os limites HTTP de cada fluxo e as quotas continuam a valer. A gravação via conector usa parâmetro binário e verifica `@@SESSION.max_allowed_packet` na transação, com 4 KiB de margem. O processo limita a quatro as transferências binárias simultâneas. Cada transferência pode carregar um objeto inteiro, além dos buffers internos do conector. O staging continua consumindo espaço temporário. O banco, os logs e as cópias crescem com o total de binários retidos, inclusive os associados a metadados excluídos logicamente. O dump hexadecimal usa aproximadamente dois caracteres por byte, além do SQL. Dimensione o pacote do cliente e do servidor conforme o maior comando real de restauração. [Variáveis do MariaDB](https://mariadb.com/docs/server/server-management/variables-and-modes/server-system-variables#max_allowed_packet)

### Inventário, transferência e conferência

Execute na raiz da aplicação. Configure o destino com o perfil protegido da operação. O relatório tem uma linha JSON por registro e um resumo agregado. Guarde o relatório individual em local protegido.

```powershell
node backend/scripts/attachment-storage-transfer.js --inventory-functional
node backend/scripts/attachment-storage-transfer.js --inventory
node backend/scripts/attachment-storage-transfer.js --verify
```

Use `--inventory-functional` para o inventário somente leitura de `seaf_gestao_functional@127.0.0.1:3306`, com o perfil `.seaf-local.env`. Use `--inventory` para o destino configurado em `DATABASE_URL`. Depois da aplicação autorizada da M23, pause novos uploads, drene o staging pendente e use uma conta de transferência aprovada pelo S07. Substitua o alvo do exemplo pela identidade autorizada.

```powershell
node backend/scripts/attachment-storage-transfer.js --transfer 'schema_autorizado@host-do-certificado:3306'
node backend/scripts/attachment-storage-transfer.js --verify
```

A transferência exige TLS e correspondência literal do destino. O processo verifica o arquivo pela chave original, grava em transação, relê os bytes e confere o SHA-256. Na retomada, relê os binários já gravados. `TRANSFERRED` e `ALREADY_VERIFIED` indicam sucesso por item. Trate registros ausentes, divergentes ou sem aprovação antes de decidir o corte. A presença de um arquivo com outra chave é insuficiente para vinculá-lo ao registro histórico. O código de saída 2 da transferência indica que há itens a revisar.

### Backup SQL e restauração pelo HeidiSQL

1. Em uma janela consistente, registre o resultado de `--verify` na origem. No HeidiSQL, use **Export database as SQL** e selecione estrutura, dados em **INSERT**, os objetos do schema e as tabelas binárias. Use saída em arquivo SQL. Preserve o histórico de migrações, triggers e vínculos. Confira que o arquivo representa o binário com literais hexadecimais e que o tamanho do maior `INSERT` cabe no destino. [Exportação SQL do HeidiSQL](https://www.heidisql.com/help.php#export)
2. Em um destino vazio aprovado, com TLS e versão compatível, confira nomes de schemas e comandos `USE` do dump. Selecione o schema de restauração e execute o arquivo por **File → Run SQL file**, com a codificação da exportação. Guarde o dump com o mesmo controle de acesso aplicado ao banco. [Importação SQL do HeidiSQL](https://www.heidisql.com/help.php#import)
3. Aponte `--verify` para a restauração. Compare `binaryCounts`, os totais por categoria e `verifiedDigest` com a origem. O verificador relê os bytes e só inclui no digest entradas com tamanho e SHA-256 válidos. Confira também a estrutura, o histórico S07 e um download autorizado de cada tipo com o driver `database`. O código de saída 2 indica divergências em binários gravados. Revise separadamente os itens `MISSING_BINARY`.

### Reversão

Antes de gravar anexos exclusivamente no banco, volte os drivers afetados para `local` e reinicie com os volumes originais em uso. Preserve as tabelas aditivas e o catálogo de transferência. Depois da primeira gravação exclusiva no MariaDB, pause novas publicações e preserve os binários. Para voltar ao driver local, prepare e homologue a reidratação dos novos objetos pelos caminhos esperados, confira SHA-256 e teste os downloads antes de mudar o driver. Uma reversão que envolva restaurar um backup anterior depende de aprovação para reconciliar gravações ocorridas após o snapshot.

### Resultado da homologação isolada em 11/12/2026

- A M23 foi aplicada em `seaf_gestao_test_v22` na instância existente `127.0.0.1:3313`, ID `331300`, com TLS 1.3 e executor DDL separado. Os 22 checksums anteriores foram conferidos. O SHA-256 da candidata é `f466e2621f840c72b226ce631c3fd7e7ac56ade727e404be6217eb7326b9aea9`.
- A sessão Prisma confirmou `max_allowed_packet=64 MiB`. A campanha HTTP publicou e baixou anexos de tarefa, diligência, imagem e chat. Conferiu tamanho e SHA-256 e recusou os downloads de um usuário externo. O maior anexo tinha 19 MiB. O ClamAV 1.5.5 aprovou os arquivos de prova e recusou um texto marcado por uma assinatura de teste exclusiva da campanha. Uma tentativa anterior com assinaturas desatualizadas recusou o upload.
- O ensaio de importação dos quatro binários repetiu os downloads com volumes físicos vazios. O dump completo foi restaurado em uma cópia fria do schema de teste em `127.0.0.1:3315`, ID `331500`, também em TLS 1.3. A comparação confirmou a estrutura e os digests das 64 tabelas, 7.380 linhas e 10 binários. A exportação e a restauração usaram o conector Node com a política S07. A interface do HeidiSQL ficou para a homologação do procedimento operacional.
- O rollback reidratou os quatro arquivos em novos volumes locais, conferiu os hashes e repetiu os downloads no driver `local`. As contas temporárias foram bloqueadas e tiveram os grants revogados. A instância de origem voltou a somente leitura e ao pacote de 16 MiB. As duas instâncias de ensaio foram desligadas.
- O dump pré-reset do funcional, conferido pelo checksum, contém 136 linhas em `task_files`, 38 em `task_attachments` e 98 em `task_images`. A rotina arquivada previa apagar essas tabelas. A consulta atual, em transação somente leitura, retornou zero nas três e confirmou 22 migrações. A evidência é compatível com a limpeza operacional. O relatório de conclusão do reset está ausente dos artefatos consultados, e o log binário está desativado na instância atual.
- A campanha `npm run check` passou com 739 testes de backend e 269 de frontend, TypeScript, build e Prisma Validate. O ESLint registrou zero erros e sete avisos. O banco funcional aguarda autorização específica para M23 e ativação do driver.

### Preparação da janela do funcional

O XAMPP iniciou `127.0.0.1:3306` com `--defaults-file=C:\xampp\mysql\bin\my.ini`. O valor atual em `[mysqld]` e nas sessões da aplicação é 1 MiB. A mudança proposta usa `SET GLOBAL max_allowed_packet=67108864` na janela e persiste `max_allowed_packet=64M` nessa seção do arquivo. O valor global passa a valer para conexões novas de **todos** os schemas da instância. Os buffers começam no valor de `net_buffer_length` e crescem conforme o volume de tráfego. A janela deve prever mais memória se vários clientes enviarem comandos grandes ao mesmo tempo. A aplicação será reciclada para abrir um pool novo. O plano dispensa reiniciar MariaDB. [Variáveis do MariaDB](https://mariadb.com/docs/server/server-management/variables-and-modes/server-system-variables#max_allowed_packet)

Na janela, confirme a ausência de sessões de aplicação no schema autorizado e faça o dump completo protegido antes do DDL. Registre o checksum e a assinatura dos dados preservados. Separe as contas de backup, DDL e aplicação conforme o procedimento S07. A conta temporária de DDL deve ter `REQUIRE SSL`, escopo exato, registro dos dois passos e bloqueio com revogação ao final. Confira 23 migrações, 64 tabelas, 124 FKs, zero órfãos e a assinatura dos 38 triggers. Exercite a auditoria com inserção, recusa de alteração e exclusão, e rollback da transação de prova.

A pré-verificação em leitura encontrou zero anexos anteriores. Repita o inventário dentro da janela para decidir se a transferência é necessária. Antes de ativar os drivers, confirme uma varredura conclusiva com a base de assinaturas ativa. A cópia testada em separado na pré-verificação aprovou a amostra benigna. A configuração de armazenamento persistente é selecionada no `.seaf-local.env` quando iniciada pelo `iniciar_seaf.bat`.

### Checklist do HeidiSQL no funcional

1. Abra uma sessão autorizada pelo DBA em `127.0.0.1:3306` com validação da CA e da identidade do servidor. Confira o schema `seaf_gestao_functional` e confirme a cifra da sessão com `SHOW SESSION STATUS LIKE 'Ssl_cipher'`.
2. Clique com o botão direito no schema e abra **Export database as SQL**. Selecione somente esse schema e marque todas as suas tabelas e objetos, incluindo triggers, `_prisma_migrations`, `armazenamento_anexos_tarefas_diligencias` e `armazenamento_anexos_chat`.
3. Use **Table(s) → Create**, **Data → INSERT** e **Output → Single .sql file**. Mantenha **Drop** desmarcado. Mantenha **Database(s) → Create** desmarcado quando o destino isolado já estiver provisionado. Use um arquivo em diretório protegido. [Exportação SQL do HeidiSQL](https://www.heidisql.com/help.php?place=btnHelpSQLExport)
4. Com destino validado em 64 MiB, use **Max INSERT size** de 49.152 KB como ponto de partida. Um binário de 20 MiB ocupa cerca de 40 MiB em hexadecimal. Confira no dump o maior comando, os literais hexadecimais nas tabelas binárias e os 38 triggers. Registre o SHA-256 do arquivo com `Get-FileHash -Algorithm SHA256`. [Tamanho das instruções de exportação](https://www.heidisql.com/help.php?place=btnHelpSQLExport)
5. Faça a restauração apenas em um destino isolado aprovado. Compare a estrutura, contagens e o `verifiedDigest` do modo `--verify` com a origem. A prova pela interface está pendente para a Etapa 3.

### Aplicação da M23 no funcional em 11/12/2026

O DBA aprovou o encerramento das quatro conexões ociosas do HeidiSQL no schema funcional. A identificação foi cruzada com as conexões TCP locais do HeidiSQL, e nenhuma das quatro mantinha transação InnoDB aberta. A pausa foi restrita ao frontend e ao backend do Fluxo. O MariaDB da porta `3306` manteve o mesmo processo.

O backup final por TLS inclui as 62 tabelas pré-M23, os 38 triggers e 272 registros. As duas cópias protegidas têm SHA-256 `21d807c7cd365bcfe4bef30c9299c6ca379a4fd72d63fe41ccb4d2a91406ad31`. O inventário final retornou zero anexos e imagens. O volume original foi copiado com conferência de hash, e a etapa de transferência foi dispensada.

O executor registrou 23 migrações, 64 tabelas, 124 chaves estrangeiras e zero órfãos. Os dados anteriores e o digest dos 38 triggers foram preservados. A prova de auditoria confirmou inserção, recusa de alteração e exclusão, e rollback da linha de prova. A conta temporária de DDL teve os privilégios revogados e o bloqueio foi confirmado por uma conexão recusada.

O servidor aplica 64 MiB às novas sessões e o valor foi persistido na seção `[mysqld]` do `my.ini` efetivamente utilizado. O ClamAV aprovou um arquivo benigno após a atualização da base diária, cuja versão anterior foi preservada. O perfil `.seaf-local.env` seleciona `database` para anexos, chat e imagens. O backend confirmou os três valores no início da execução. Frontend e prontidão da API retornaram HTTP 200 após o reinício do Fluxo.

A campanha funcional passou por login, consulta ao Kanban, criação e aceite de tarefa e publicação de quatro arquivos fictícios em tarefa, diligência, imagem e chat. O banco confirmou tamanho e SHA-256 de todos os binários. Os downloads continuaram funcionando após a limpeza do staging, com os objetos ausentes nos caminhos locais. Um usuário externo recebeu HTTP 404 em cada caso. A campanha confirmou três eventos de auditoria vinculados ao teste. As três contas sintéticas foram inativadas e suas sessões revogadas. A tarefa, os anexos e a trilha do teste foram preservados. O verificador independente confirmou três binários no catálogo de tarefas e um no chat, com digest `c67fb9b3f27eb977f21c0491a07cabe5edd143d5f3dafe2bc786f087b05116a6`.
