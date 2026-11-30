# Preparação para Implantação em Produção — `seaf-gestao-tarefas`

## 1. Veredito Técnico

**PRONTO PARA IMPLANTAÇÃO (pendências institucionais)**

Todos os bloqueios técnicos de código, pipeline, segurança de uploads, defesa em profundidade e artefatos de infraestrutura foram corrigidos e validados localmente:
- `npm run lint`: **0 erros** (backend limpo; 7 warnings não funcionais de Fast Refresh/hooks no frontend).
- `npm run test`: **592/592 testes aprovados** no backend (`test:safe`, 0 falhas, 0 skips) e **244/244 testes aprovados** no frontend (26 arquivos, 0 falhas).
- `npm run build` com `VITE_API_URL=/api/v1`: **OK** (`frontend/dist` gerado sem `localhost:3001` ou valores de `.env`).
- `npm run prisma:validate`: **OK** (`schema.prisma` e 11 migrações validados).
- Artefatos completos (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, `infra/nginx/default.conf`, `.env.production.example`, `scripts/deploy-migrations.sh`, `scripts/healthcheck.js`, `infra/systemd/seaf-api.service`, `infra/logrotate/seaf`, `.github/workflows/ci.yml`) criados e coerentes entre si.

A liberação efetiva em produção permanece condicionada às **pendências institucionais** listadas na seção 5 (aprovação formal de exceção MFA, SMTP institucional, domínio/certificado TLS, provisão de segredos no cofre, backup/restore no host real e autorização de janela).

---

## 2. Arquivos Criados e Modificados

### Fase 0 — Auditoria Inicial
- Criado: `docs/AUDITORIA-SEGURANCA-PRE-DEPLOY.md`

### Fase 1 — Pipeline Verde (Lint, Testes e Dependências)
- Modificados (Frontend Lint):
  - `frontend/src/layout/NotificationsMenu.tsx`
  - `frontend/src/pages/KanbanDndIntegration.test.tsx`
  - `frontend/src/pages/ReportsPage.tsx`
  - `frontend/src/tasks/AdvancedColorPicker.tsx`
  - `frontend/src/tasks/TaskCreateModal.tsx`
  - `frontend/src/tasks/TaskDetailModal.test.tsx`
  - `frontend/src/tasks/TaskDetailModal.tsx`
  - `frontend/src/tasks/task-colors.ts`
  - `frontend/src/tasks/chat/TaskChatPanel.test.tsx`
  - `frontend/src/tasks/chat/TaskChatPanel.tsx`
  - `frontend/src/tasks/chat/chat-attachment.validation.test.ts`
  - `frontend/src/tasks/chat/useChatAttachments.ts`
  - `frontend/src/tasks/chat/useChatMessageSender.test.tsx`
  - `frontend/src/tasks/chat/useChatMessageSender.ts`
  - `frontend/src/tasks/chat/useTaskChat.ts`
- Modificados (Testes Backend & Dependências):
  - `backend/test/chat/chat-scanner-real-homologation.test.js`
  - `backend/test/persistence/integration-guard.test.js`
  - `package-lock.json` (resolução das 8 vulnerabilidades moderate em `minimatch` via `npm audit fix`)

### Fase 2 — Correções de Segurança e Defesa em Profundidade
- Modificados:
  - `backend/src/config/env.js`
  - `backend/src/app.js`
  - `backend/src/shared/security/tokens.js`
  - `backend/src/middlewares/correlation-id.js`
  - `backend/src/modules/auth/auth.routes.js`
  - `backend/src/modules/attachments/attachment.service.js`
  - `backend/src/modules/attachments/attachment.routes.js`
  - `backend/src/modules/chat/chat-attachment.service.js`
  - `backend/src/modules/chat/chat.routes.js`
  - `backend/src/modules/chat/chat.controller.js`
  - `backend/src/modules/images/image.controller.js`
  - `backend/src/modules/outbox/outbox.service.js`
- Criado (Testes de Hardening):
  - `backend/test/security/pre-deploy-hardening.test.js`

### Fase 3 — Artefatos de Implantação e Documentação
- Criados:
  - `Dockerfile`
  - `.dockerignore`
  - `docker-compose.yml`
  - `infra/nginx/default.conf`
  - `infra/nginx/certs/README.md`
  - `infra/systemd/seaf-api.service`
  - `infra/logrotate/seaf`
  - `.env.production.example`
  - `scripts/deploy-migrations.sh`
  - `scripts/healthcheck.js`
  - `.github/workflows/ci.yml`
- Modificados:
  - `.env.example`
  - `package.json`
  - `docs/DEPLOYMENT-RUNBOOK.md`
  - `README.md`
- Criado (Fase 4 — Entregável):
  - `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md`

---

## 3. Resultados dos Comandos (Fase 4)

| Comando / Verificação | Resultado | Observação |
| :--- | :--- | :--- |
| `npm run lint` | **PASS (0 erros)** | Backend 0 problemas; Frontend 0 erros, 7 warnings pré-existentes |
| `npm run test` | **PASS (836/836)** | Backend: **592/592** (`test:safe`, 0 fail, 0 skip); Frontend: **244/244** (26 arquivos) |
| `VITE_API_URL=/api/v1 npm run build` | **PASS** | Bundle gerado em `2.33s`; `dist/assets/*.js` com **0 ocorrências** de `localhost:3001` ou `.env` |
| `npm run prisma:validate` | **PASS** | `schema.prisma` válido (11 migrações versionadas) |
| `npm audit --package-lock-only --audit-level=high` | **EXCEÇÃO DOCUMENTADA** | 0 moderate (corrigido `minimatch`); 3 high em `effect <=3.22.0` via `prisma`/`@prisma/config` (CLI de dev/migração; **não** usado em runtime pelo `@prisma/client`; fix automático propõe downgrade breaking para `prisma@6.12.0`). |
| `docker compose config` | **NÃO VERIFICADO** | Binário `docker` não instalado neste host Windows |
| `nginx -t` | **NÃO VERIFICADO** | Binário `nginx` não instalado neste host Windows |
| Higiene Git (`git status` / `.gitignore` / `.dockerignore`) | **PASS** | `.env`, `.seaf-local.env`, `backend/storage`, `frontend/dist`, `.artifacts` e `node_modules` ignorados; nenhum segredo real versionado |

---

## 4. Achados Corrigidos e Evidências

1. **Staging legado antes de RBAC/quota/scanner (`A01`):**
   - *Correção:* `ATTACHMENT_TECHNICAL_MAX_BYTES` reduzido de 1 GiB para 10 MiB; `assertCanStage` valida papel e quota (`ATTACHMENT_USER_QUOTA_BYTES`) **antes** do `multer` gravar em disco; rate limiter por usuário; limpeza garantida em falhas; suporte a scanner fail-closed (`ATTACHMENT_SCANNER_ENABLED`).
   - *Evidência:* `backend/test/security/pre-deploy-hardening.test.js` (upload de `ADMIN_MASTER` retorna `403` sem criar diretório em `tmpdir()` ou storage; scanner indisponível retorna `503`).
2. **Upload do chat antes de validação/participação e vazamento em erro (`A02`):**
   - *Correção:* `chat.routes.js` valida `taskId` UUID, cabeçalhos UUID, `content-length`, rate limit e chama `assertCanStage` (participação ativa + lockState + quotas) **antes** do `multer`; error handler de rota limpa `seaf-chat-staged-*` em qualquer falha intermediária; `chat.controller.js` aguarda limpeza no `finally`.
   - *Evidência:* `backend/test/security/pre-deploy-hardening.test.js` (usuário sem participação retorna `403` sem criar diretório `seaf-chat-staged-*` em `tmpdir()`).
3. **Validação UUID em rotas legadas de anexos (`M06`):**
   - *Correção:* `idParamSchema` com `z.string().uuid()` em `GET /tasks/:id`, `GET /:id/content` e `DELETE /:id`.
   - *Evidência:* `backend/test/security/pre-deploy-hardening.test.js` (`GET /api/v1/task-uploads/nao-e-uuid/content` retorna `400`).
4. **Defesa em profundidade (`M01`–`M05`):**
   - JWT com `iss: 'seaf-api'` e `aud: 'seaf-client'` (`tokens.js`);
   - `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff` padronizados em downloads autenticados (`image.controller.js`, `attachment.routes.js`, `chat.controller.js`);
   - `X-Correlation-Id` validado contra `^[A-Za-z0-9._:-]{1,100}$` (`correlation-id.js`);
   - `outbox.service.js` usando `config.appBaseUrl` sem fallback `localhost`;
   - `trustProxy` explícito em `app.js` e throttle por conta em `auth.routes.js`.
   - *Evidência:* `backend/test/security/pre-deploy-hardening.test.js`.

---

## 5. Riscos Residuais (PENDENTES Institucionais)

| Item | Situação | Responsável | Ação Necessária |
| :--- | :--- | :--- | :--- |
| Exceção de MFA (login apenas por e-mail/senha) | **PENDENTE** | Segurança da Informação / Gestão Institucional | Emitir aprovação formal documentando o risco residual em contas `ADMIN_MASTER` e `SECRETARY` |
| SMTP institucional e remetente autorizado | **PENDENTE** | Equipe de Correio / Infraestrutura | Fornecer host/porta TLS, credenciais no cofre, validar SPF/DKIM/DMARC e homologar envio real |
| Domínio público e certificados TLS | **PENDENTE** | Infraestrutura / Redes | Provisionar FQDN e montar `fullchain.pem` + `privkey.pem` em `/etc/nginx/certs` |
| Cofre de segredos (`JWT_ACCESS_SECRET`, `AUTH_DATA_ENCRYPTION_KEY`) | **PENDENTE** | Infraestrutura / Operações | Gerar chaves aleatórias exclusivas (64 hex para `AUTH_DATA_ENCRYPTION_KEY`) fora do Git |
| Backup/restore coordenado e RPO/RTO | **PENDENTE** | DBA / Infraestrutura | Ensaiar `mariadb-dump` + restore de `seaf_storage` em host descartável e formalizar RPO/RTO |
| Monitoramento, alertas e aprovação de deploy | **PENDENTE** | Operações / Gestor do Produto | Configurar coleta de logs, alertas de outbox/disco/TLS e aprovar janela de mudança |
| Advisory `effect <=3.22.0` (`prisma` CLI devDependency) | **EXCEÇÃO** | Engenharia SEAF | Acompanhar atualização upstream do Prisma 7 com `effect >3.22.0`; sem impacto em runtime |

---

## 6. Passos Manuais Restantes para o Dia da Implantação

1. Obter aprovação formal da janela de mudança, exceção de MFA e responsáveis por RPO/RTO.
2. Provisionar o arquivo `.env.production` no host a partir de `.env.production.example`, preenchendo `JWT_ACCESS_SECRET`, `AUTH_DATA_ENCRYPTION_KEY` (64 hex), `DATABASE_URL` (conta runtime de menor privilégio), `CORS_ORIGINS`, `APP_BASE_URL` e credenciais SMTP do cofre.
3. Montar os certificados TLS institucionais (`fullchain.pem` e `privkey.pem`) em `infra/nginx/certs/` e validar a configuração com `docker compose config` e `nginx -t`.
4. Executar o build das imagens (`docker compose build`) garantindo `VITE_API_URL=/api/v1`.
5. Subir o banco (`docker compose up -d mariadb`), aguardar `healthy`, conferir host/banco/usuário e executar backup preventivo (se houver dados prévios).
6. Aplicar as 11 migrações deliberadamente via `SEAF_CONFIRM_MIGRATE=1 DATABASE_URL="..." bash scripts/deploy-migrations.sh` e sincronizar perfis (`npm run db:seed`) / criar `ADMIN_MASTER` inicial (`npm run admin:bootstrap`) se banco novo.
7. Subir `api` e `web` (`docker compose up -d api web`) e validar separadamente: liveness (`/api/v1/health`), consulta ao banco (`_prisma_migrations`), login HTTPS com cookie `Secure`, upload/download autenticado e envio real de teste na outbox/SMTP.

---

## 7. Commit Auditado

- **Base auditada inicial:** `9c35951346af79f44a66057ea51bd109698abe9e` (`feature/kanban-refactor`)
- **Data da preparação:** 2026-11-29
- **Observação:** Alterações locais prontas para revisão e commit autorizado (nenhum commit, push, migração em produção ou deploy executados).

---

## 8. Correções Pós-Relatório (revisão independente)

Dois gaps operacionais foram corrigidos após a emissão deste relatório:

1. **ClamAV na imagem da API:** `Dockerfile` (estágio `api`) agora instala `clamav` e `clamav-freshclam`, cria `/var/lib/clamav` e usa `scripts/docker-entrypoint.sh`, que falha em fechado se os scanners estiverem habilitados e o binário/base de assinaturas estiverem ausentes. `docker-compose.yml` monta o volume `seaf_clamav_db`; o procedimento de bootstrap da base está no `DEPLOYMENT-RUNBOOK.md`, seção "Comandos Reproduzíveis".
2. **Variáveis do MariaDB no template:** `.env.production.example` agora inclui `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD` e `MARIADB_ROOT_PASSWORD`, exigidas pelo compose, além de `CLAMAV_UPDATE_ON_START`. O runbook passou a usar `docker compose --env-file .env.production ...`.
3. **Exceção de dependência:** a aprovação por escrito dos 3 advisories *high* em `effect` via Prisma CLI foi acrescentada à lista de pendências institucionais do runbook.

**Validações pós-correção:** `sh -n scripts/docker-entrypoint.sh` (OK), `git diff --check` (sem avisos), `npm run lint` (0 erros), `npm run test` (Backend 592/592, Frontend 244/244), `VITE_API_URL=/api/v1 npm run build` (OK), `npm run prisma:validate` (OK), `git check-ignore` (`.env`, `.seaf-local.env`, `backend/storage/`, `.artifacts/` ignorados); `docker compose config` e `nginx -t` **NÃO VERIFICADO** (binários ausentes no host Windows).

O veredito técnico permanece **PRONTO PARA IMPLANTAÇÃO (pendências institucionais)**.
