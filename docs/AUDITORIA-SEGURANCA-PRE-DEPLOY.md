# Auditoria de Segurança Pré-Implantação — `seaf-gestao-tarefas`

## 1. Veredito

**NO-GO**

O sistema apresenta arquitetura sólida de autenticação, RBAC e política *fail-closed* para variáveis de produção, porém **não está apto para implantação** no estado atual devido a: (1) pipeline vermelho (31 erros de lint no frontend, 40 falhas no backend em `test:safe`, 1 timeout intermitente no Vitest e 3 vulnerabilidades *high* em `npm audit`); (2) gravação de uploads em disco antes da autorização/validação e vazamento de temporários em erro nos fluxos de anexos legados e do chat; (3) ausência completa de artefatos de implantação (Dockerfile, compose, proxy TLS, CI/CD e script de migração); e (4) pendências institucionais obrigatórias (aprovação de MFA, SMTP real, domínio/TLS, RPO/RTO e `AUTH_DATA_ENCRYPTION_KEY`).

---

## 2. Resumo Executivo

| Severidade | Quantidade | Situação |
| :--- | :---: | :--- |
| **CRÍTICO** | 0 | Nenhum segredo real encontrado no código versionado |
| **ALTO** | 5 | Uploads antes de RBAC/validação, vazamento de tmp, ausência de infra/proxy TLS, pipeline vermelho, `localhost:3001` no bundle atual |
| **MÉDIO** | 6 | Rate limit só por IP sem `trust proxy`, JWT sem `iss`/`aud`, `Cache-Control` inconsistente, `X-Correlation-Id` sem allowlist, fallback `localhost` em `outbox.service.js`, rotas legadas de anexos sem Zod UUID |
| **BAIXO** | 2 | Referências desatualizadas no `README.md` ("seis migrações"), warnings de React Fast Refresh/hooks |
| **NÃO VERIFICADO** | 5 | SMTP real, aprovação de exceção MFA, domínio/certificado institucional, backup/restore em host institucional, `docker compose config`/`nginx -t` (ausentes no estado inicial) |

---

## 3. Tabela de Achados

| ID | Severidade | Título | Arquivo:Linha | Impacto | Recomendação Concreta | Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **A01** | ALTO | Staging legado grava até ~1 GiB em disco antes de RBAC/quota/scanner | `backend/src/modules/attachments/attachment.routes.js:37-44`, `backend/src/config/env.js:85` | Usuário autenticado sem permissão ou mal-intencionado pode consumir disco temporário com arquivos gigantes antes de qualquer checagem | Reduzir `ATTACHMENT_TECHNICAL_MAX_BYTES` ao limite real, validar escopo/permissões e quotas antes de gravar, aplicar scanner fail-closed e rate limit | ABERTO |
| **A02** | ALTO | Upload de chat grava em disco antes de Zod e checagem de participação, vazando temporários em erro de validação | `backend/src/modules/chat/chat.routes.js:108-113`, `backend/src/modules/chat/chat.controller.js:108-134` | Se `validate(stageAttachmentRouteSchema)` ou auth/role falhar antes do controller, o arquivo já foi gravado em `tmpdir()` e não é limpo | Validar parâmetros/esquema e autorização/participação/quotas **antes** do `multer`, e garantir limpeza de temporários em middleware de erro / `finally` centralizado | ABERTO |
| **A03** | ALTO | Pipeline de qualidade vermelho (lint, testes, advisories) | `frontend/src/*`, `backend/test/chat/chat-scanner-real-homologation.test.js`, `backend/test/persistence/integration-guard.test.js`, `package-lock.json` | Impede gate confiável de CI/CD; 31 erros de lint, 40 falhas backend, 3 high (`effect` via Prisma) e 8 moderate (`minimatch`) | Corrigir lint frontend, isolar teste real ClamAV sob flag, atualizar mocks de `integration-guard.test.js` para 11 migrações e auditar/documentar advisories | ABERTO |
| **A04** | ALTO | Bundle atual `frontend/dist` contém `http://localhost:3001` | `frontend/dist/assets/index-BXjHsnFV.js:228`, `PasswordRecoveryPage-DljGh5lR.js:1` | Build gerado com `.env` local falhará ao acessar API em produção | Gerar build de produção com `VITE_API_URL=/api/v1` via build ARG e validar ausência de `localhost:3001` | ABERTO |
| **A05** | ALTO | Ausência de artefatos de implantação, proxy TLS, CI e supervisão | Raiz do repositório | Sem Dockerfile, compose, nginx TLS, script de deploy/migração, CI ou rotação de logs | Criar Dockerfile multi-stage, compose, nginx TLS/CSP, `.env.production.example`, script de migração seguro e workflow CI | ABERTO |
| **M01** | MÉDIO | Rate limiting apenas por IP e sem `trust proxy` | `backend/src/app.js:24`, `backend/src/modules/auth/auth.routes.js:19-30` | Atrás de proxy reverso, todos os clientes compartilham o mesmo IP ou cabeçalhos podem ser forjados | Configurar `trust proxy` explícito para a topologia de proxy e adicionar throttle por conta além do IP | ABERTO |
| **M02** | MÉDIO | JWT Access Token sem `issuer` e `audience` | `backend/src/shared/security/tokens.js:12-26` | Tokens não validam emissor/audiência explícitos | Definir e validar `iss` e `aud` em `signAccessToken` e `verifyAccessToken` | ABERTO |
| **M03** | MÉDIO | `Cache-Control` inconsistente em downloads autenticados | `backend/src/modules/images/image.controller.js:29`, `backend/src/modules/attachments/attachment.routes.js:73-79` | Imagens usam `private, max-age=300` e anexos legados não definem `Cache-Control` nem `nosniff` | Padronizar `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff` em todos os downloads autenticados | ABERTO |
| **M04** | MÉDIO | `X-Correlation-Id` aceita string arbitrária do cliente | `backend/src/middlewares/correlation-id.js:4-6` | Possível injeção de caracteres indesejados em cabeçalho/log | Validar com allowlist `^[A-Za-z0-9._:-]{1,100}$` ou gerar UUID no servidor | ABERTO |
| **M05** | MÉDIO | Fallback `http://localhost:5173` em links de notificação da outbox | `backend/src/modules/outbox/outbox.service.js:216` | Links de e-mail podem apontar para `localhost` se `process.env.APP_BASE_URL` falhar | Utilizar `config.appBaseUrl` validado por `production-policy.js` | ABERTO |
| **M06** | MÉDIO | Rotas legadas de anexos sem validação Zod de UUID | `backend/src/modules/attachments/attachment.routes.js:72,73,80` | `req.params.id` repassado diretamente ao serviço/Prisma | Adicionar middleware `validate(...)` com `z.string().uuid()` | ABERTO |
| **B01** | BAIXO | `README.md` desatualizado ("seis migrações") | `README.md` | Documentação diverge das 11 migrações reais em `backend/prisma/migrations/` | Atualizar documentação para refletir as 11 migrações atuais | ABERTO |
| **B02** | BAIXO | Health check cobre apenas liveness HTTP | `backend/src/modules/health/health.controller.js:3-13` | `/api/v1/health` não testa MariaDB, SMTP ou fila outbox | Manter liveness explícito e documentar verificação separada de banco/SMTP/outbox no runbook | ABERTO |

---

## 4. Evidências de Comandos (Linha de Base — Fase 0)

- **Commit auditado:** `9c35951346af79f44a66057ea51bd109698abe9e` (`feature/kanban-refactor`)
- **Higiene de segredos (`git check-ignore` / `git ls-files`):** `.env`, `.seaf-local.env`, `frontend/dist`, `.artifacts` devidamente ignorados; nenhum arquivo `.env`, `.pem`, `.key`, `.pfx`, `.sql` ou dump sensível versionado indevidamente.
- **`npm run lint`:** Backend sem erros; Frontend **39 problemas (31 erros, 8 avisos)**.
- **`npm run test`:**
  - Backend (`test:safe`): **582 testes**, **542 aprovados**, **40 falhas** (3 em `chat-scanner-real-homologation.test.js` por ausência de `clamscan` local; 37 em `integration-guard.test.js` por mocks desatualizados).
  - Frontend (`vitest run`): 26 arquivos, 244 testes (**243 aprovados**, **1 falha por timeout** de 5000ms em `KanbanPageColorIntegration.test.tsx`).
- **`npm run build`:** Concluído em 1.91s (`frontend/dist`), com `localhost:3001` presente no bundle gerado com `.env` local.
- **`npm run prisma:validate`:** `schema.prisma` válido (11 diretórios de migração em `backend/prisma/migrations/`).
- **`npm audit --package-lock-only --audit-level=high`:** **11 vulnerabilidades (3 high, 8 moderate)** — `effect <=3.22.0` (high, via `@prisma/config`/`prisma`) e `minimatch` (moderate, via ESLint/`@typescript-eslint`).

---

## 5. Checklist de Aceite Pré-Implantação (Estado Inicial)

- [ ] Nenhum segredo real versionado e nenhum valor de `.env` no artefato de build *(PENDENTE: bundle atual contém `localhost:3001`)*.
- [ ] `npm run lint` sem erros, `npm run test` sem falhas, `npm run build` OK, `npm run prisma:validate` OK *(PENDENTE: lint e test vermelhos)*.
- [ ] `npm audit --package-lock-only --audit-level=high` sem vulnerabilidades high/critical em runtime ou exceção documentada *(PENDENTE)*.
- [ ] Achados de upload (A) e (B) corrigidos e cobertos por testes *(PENDENTE)*.
- [x] Política de produção (`production-policy.js`) implementada para HTTPS, CORS, `COOKIE_SECURE=1`, JWT >= 32 bytes e `AUTH_DATA_ENCRYPTION_KEY` de 64 hex.
- [ ] Proxy TLS configurado com redirecionamento, CSP estática, SPA fallback, limites de upload e `trust proxy` *(PENDENTE)*.
- [ ] Banco com contas separadas de runtime/migração e script explícito de `prisma migrate deploy` *(PENDENTE: artefatos de deploy ausentes; execução em produção é institucional)*.
- [ ] SMTP institucional homologado *(PENDENTE — institucional)*.
- [ ] Exceção formal de ausência de MFA aprovada *(PENDENTE — institucional)*.
- [ ] Backup e restore ensaiados no ambiente institucional; RPO/RTO definidos *(PENDENTE — institucional)*.
- [ ] Monitoramento, alertas, rotação de logs e procedimento de replay operacionais *(PENDENTE — infraestrutura/institucional)*.
- [ ] Autorização explícita para implantação obtida *(PENDENTE — institucional)*.

---

## 6. Riscos Residuais e Condicionantes de Liberação

1. **Exceção de MFA (Sistemas Críticos):** login apenas por e-mail/senha exige aprovação formal pela instituição.
2. **SMTP Institucional e Recuperação de Senha:** entrega real depende de servidor SMTP/TLS institucional homologado.
3. **Domínio, Certificados TLS e Cofre:** `JWT_ACCESS_SECRET` e `AUTH_DATA_ENCRYPTION_KEY` (64 hex) devem ser provisionados exclusivamente no cofre do host de destino.
4. **Worker Embutido e Rate Limit em Memória:** arquitetura pressupõe **instância única** da API; escalar réplicas requer migração de rate limit para store compartilhado e separação do worker de outbox.

---

## 7. Assinaturas

- **Auditor Técnico:** Engenharia SEAF (auditoria automatizada pré-implantação)
- **Responsável pela Infraestrutura:** *(PENDENTE — atribuição institucional)*
- **Responsável Institucional:** *(PENDENTE — atribuição institucional)*
- **Data:** 2026-11-29
- **Commit Auditado:** `9c35951346af79f44a66057ea51bd109698abe9e`
