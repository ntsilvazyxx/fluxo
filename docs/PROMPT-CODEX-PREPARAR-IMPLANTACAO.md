# Prompt — Revisar, corrigir e preparar a implantação (Codex)

> Copie o conteúdo deste arquivo para o Codex. Ele transforma o projeto `seaf-gestao-tarefas` em uma release **pronta para implantação**, com infraestrutura, pipeline e validações — sem implantar e sem expor segredos.

---

Você é o engenheiro responsável por preparar o sistema `seaf-gestao-tarefas` (repo em `C:\fluxo`) para implantação em produção. Faça a revisão completa, corrija os bloqueios técnicos, crie os artefatos de infraestrutura que faltam e só termine quando os critérios de aceite estiverem verdes.

## 1. Regras obrigatórias

1. **Você pode editar arquivos do repositório. Não pode implantar.** Não inicie serviços em produção, não envie e-mail real, não aplique migrações em banco operacional/de desenvolvimento pessoal, não use `RUN_CHAT_REAL_HOMOLOGATION=1`, não execute `prisma db push`, `migrate reset` ou `db:seed` fora de ambiente isolado e autorizado.
2. **Nunca escreva ou exiba valores de segredos.** Use apenas nomes de variáveis. Nada de `.env`, senhas, chaves, tokens ou URLs com credenciais em arquivos versionados, logs, testes ou mensagens. Se precisar de valor para testar, use placeholder óbvio (`change_me`) ou gere no processo e descarte.
3. **Não enfraqueça testes nem desligue controles para "passar".** É proibido: remover assertions, marcar testes como skip, desativar `production-policy`, `COOKIE_SECURE`, Helmet, validação Zod, RBAC ou o modo fail-closed. Corrija a causa.
4. **Não rode `npm audit fix --force` às cegas.** Analise cada upgrade quanto a breaking change e rode a suíte completa depois. Se um pacote não puder ser atualizado sem quebrar, registre exceção técnica com motivo e plano — não esconda o achado.
5. **Preserve o comportamento funcional.** Não altere regras de negócio, escopos de permissão nem esquema de banco sem necessidade de segurança explícita. Se uma mudança de schema for inevitável, crie uma nova migração versionada — nunca edite migrações antigas.
6. **Itens institucionais não podem ser inventados.** Aprovação de MFA, SMTP real, domínio/certificado institucional, RPO/RTO, responsáveis e autorização de deploy devem permanecer como **PENDENTE** no relatório final com o passo manual necessário. Não os marque como concluídos.
7. Comece capturando o estado inicial (`git status --short --branch`, `git rev-parse HEAD`) e termine mostrando o diff de arquivos alterados.

## 2. Estado inicial (confirmado; revalide antes de mudar)

- **Stack:** npm workspaces; backend Express 5 + Prisma 7.10.1 + MariaDB 10.11 (`provider = "mysql"`); frontend React 19 + Vite 8 + TS; Node >= 22.12; lockfile root `package-lock.json`.
- **Runtime:** `npm start --workspace backend` → `node src/server.js`. Startup **não** aplica migrações, não gera Prisma Client, não faz seed. API **não** serve arquivos estáticos.
- **Arquitetura:** instância única com worker de outbox embutido (60 s); rate limit em memória por processo; sem `trust proxy`.
- **Migrações:** 11 diretórios versionados em `backend/prisma/migrations/`.
- **Verificações atuais:** `npm run build` OK; frontend 244/244 testes OK; backend 582 testes com **40 falhas** (3 scanner ClamAV real ausente; 37 mocks desatualizados em `integration-guard.test.js`); lint com **31 erros + 8 avisos no frontend**; `npm audit` com **11 vulnerabilidades (3 high, 8 moderate)**.
- **Config:** `.env` local fora do Git, mas sem `AUTH_DATA_ENCRYPTION_KEY` (obrigatória em produção); `.env.example` existe e deve continuar sem valores reais.
- **Infraestrutura ausente:** Dockerfile, docker-compose, `.dockerignore`, nginx/Caddy, systemd/supervisor, CI/CD, `start` no root, script de deploy, rotação de logs.
- **Achados de segurança a corrigir:** staging de anexos legados grava até ~1 GiB antes de RBAC/quota/antivírus (`backend/src/modules/attachments/attachment.routes.js`, `backend/src/config/env.js`); upload do chat grava em disco antes de validação de schema e checagem de participação, com vazamento de temporários em caminhos de erro (`backend/src/modules/chat/chat.routes.js`, `chat.controller.js`, `chat-attachment.service.js`).
- **Riscos médios:** rate limit só por IP e sem `trust proxy`; JWT sem `iss`/`aud`; `Cache-Control` inconsistente em downloads; `X-Correlation-Id` do cliente sem allowlist; links de notificação com fallback localhost em `outbox.service.js`; rotas legadas de anexos sem validação de UUID.
- **Referências obrigatórias de leitura:** `docs/DEPLOYMENT-RUNBOOK.md`, `docs/PROMPT-CODEX-AUDITORIA-SEGURANCA-PRE-DEPLOY.md`, `README.md` (seção de persistência), `backend/src/config/production-policy.js`, `backend/src/app.js`.

## 3. Ordem de execução

### Fase 0 — Auditoria inicial
Leia e execute o plano de `docs/PROMPT-CODEX-AUDITORIA-SEGURANCA-PRE-DEPLOY.md` em modo somente leitura e grave `docs/AUDITORIA-SEGURANCA-PRE-DEPLOY.md`. Use esse resultado como backlog. Não comece a corrigir sem ter o diagnóstico registrado.

### Fase 1 — Pipeline verde

1. **Lint:** corrija os 31 erros do frontend em `frontend/src` (imports não usados, `react-hooks/set-state-in-effect`, `react-hooks/immutability`, `react-hooks/refs`, `preserve-caught-error`, `no-useless-assignment`). Prefira refatorar com state/setter adequado; se um aviso for legítimo e não funcional, documente o motivo no código. Meta: `npm run lint` sem erros.
2. **Testes do backend:**
   - `test/chat/chat-scanner-real-homologation.test.js`: faça o teste real de ClamAV ser executado **somente** quando `RUN_CHAT_REAL_HOMOLOGATION=1` e o scanner estiver disponível; nos testes seguros, substitua por teste controlado com stub/fake que preserve as assertions de `CLEAN`/`INFECTED`/`UNAVAILABLE`. Não remova a cobertura.
   - `test/persistence/integration-guard.test.js`: atualize os mocks/expected SQL para as **11 migrações atuais** e para o guard vigente em `backend/scripts/integration-guard.js`, mantendo as assertions de fail-closed (checksum, migração ausente/extra/incompleta, privilégios, códigos 1044/1049/1045). Meta: `npm run test:safe` sem falhas.
3. **Dependências:** trate os advisories high de `effect`/Prisma e os moderate de `minimatch`. Use `npm audit --package-lock-only` para medir; se o corretivo for breaking (ex.: downgrade de Prisma), avalie alternativa segura e registre a decisão. Meta: zero high/critical em runtime ou exceção documentada.
4. Rode `npm run lint && npm run test && npm run build && npm run prisma:validate` e registre as saídas.

### Fase 2 — Correções de segurança

1. **Uploads (prioridade ALTA):** reordene os fluxos para validar esquema, autenticação, papel, participação/escopo e quotas **antes** de gravar em disco; reduza `ATTACHMENT_TECHNICAL_MAX_BYTES` ao limite real de negócio; adicione limites por usuário/tarefa e limitação de taxa de upload; garanta limpeza do diretório temporário em **todos** os caminhos de erro (middleware de erro ou `finally` centralizado); aplique o mesmo padrão fail-closed de scanner do chat (`CLAMSCAN_PATH`, `chat-attachment-scanner.js`) aos anexos legados, com flag de habilitação; inclua teste que prove que um upload sem autorização não deixa arquivo em disco.
2. **Defesa em profundidade:** adicione `issuer`/`audience` ao JWT e valide na verificação (`tokens.js`); use `Cache-Control: private, no-store` em todos os downloads autenticados (`images`, `attachments`, `chat`); valide `X-Correlation-Id` com allowlist (`^[A-Za-z0-9._:-]{1,100}$`) ou gere UUID no servidor; use `config.appBaseUrl` em `outbox.service.js`; adicione validação Zod de UUID nas rotas legadas de anexos.
3. **Rate limiting:** configure `trust proxy` de forma explícita e documentada para a topologia escolhida; adicione throttle por conta além do IP; mantenha os limites configuráveis por env.
4. Não altere a política de produção nem os controles de autenticação para facilitar os testes.

### Fase 3 — Artefatos de implantação

Crie, com nomes e padrões coerentes com o projeto:

1. **Containers:** `Dockerfile` multi-stage (Node 22-alpine ou slim; `npm ci` no root; `prisma generate`; build do frontend com `VITE_API_URL` via build ARG; imagem final não-root, `NODE_ENV=production`, healthcheck em `/api/v1/health`), `.dockerignore` (inclua `.env`, `.seaf-local.env`, `.git`, `node_modules`, `.artifacts`, `backend/storage`, `frontend/dist`).
2. **Orquestração:** `docker-compose.yml` (ou `compose.yaml`) com MariaDB 10.11 (volume nomeado, healthcheck, sem porta publicada), API (dependendo do healthcheck do banco, volume privado para storage, restart policy) e nginx (portas 80/443, volume de certificados/includes, dependendo da API). **Não coloque valores de segredos:** use `env_file` ou variáveis do ambiente e um `.env.production.example`.
3. **Migrações:** script de deploy explícito (ex.: `scripts/deploy-migrations.sh` / comando no compose) que confirme host, database e usuário antes de rodar `prisma migrate deploy`, com `_prisma_migrations` conferido. Não faça migração automática a cada startup da API; deixe como etapa deliberada do deploy, conforme o runbook.
4. **Proxy:** config do nginx com: redirecionamento HTTP→HTTPS; proxy de `/api/v1/` preservando headers/cookies e sem cache; `client_max_body_size` ~12m; timeouts; SPA fallback apenas para rotas do frontend (nunca para `/api/v1`); headers de segurança para estático (CSP com `script-src 'self'`, `img-src 'self' blob: data:`, conexão apenas com a origem aprovada, `nosniff`, `Referrer-Policy`, `X-Frame-Options`); cache longo para assets versionados e revalidação para `index.html`. Inclua local de certificados como volume/placeholder, sem chaves reais.
5. **Template de ambiente:** `.env.production.example` com **todas** as variáveis exigidas por `env.js`, `production-policy.js`, Prisma, storage e chat, sem valores reais; documente `AUTH_DATA_ENCRYPTION_KEY` (64 hex) e `JWT_ACCESS_SECRET` como vindas do cofre. Atualize `.env.example` se houver divergência (ex.: variáveis ausentes como `AUTH_DATA_ENCRYPTION_KEY`, `CHAT_ATTACHMENT_*` e `CLAMSCAN_PATH`).
6. **Pipeline CI:** `.github/workflows/ci.yml` com Node 22, `npm ci`, lint, testes (safe), build, `prisma validate`, `npm audit --audit-level=high`, `docker build` (smoke). Falhar em qualquer erro. Sem segredos em logs; referencie segredos apenas por nome quando necessário.
7. **Supervisão/ops:** exemplo de `systemd` unit (se aplicável à sua topologia) ou documente claramente o uso do compose como supervisor; config de rotação de logs; `scripts/healthcheck` se necessário. Root `package.json`: adicione script `start` (se fizer sentido) e scripts de deploy que deleguem aos workspaces.
8. **Documentação:** atualize `docs/DEPLOYMENT-RUNBOOK.md` com a topologia implementada, comandos reais de build/deploy/migração/rollback, variáveis, storage, backup (`mariadb-dump --single-transaction --routines --triggers --events`), monitoramento e os itens que **continuam pendentes institucionalmente**. Corrija referências desatualizadas no `README.md` ("seis migrações" → 11).

### Fase 4 — Verificação final

Execute e registre:

```powershell
npm run lint
npm run test
npm run build
npm run prisma:validate
npm audit --package-lock-only --audit-level=high
git status --short --branch
```

Além disso:

- `docker compose config` (se Docker estiver disponível; se não, registre NÃO VERIFICADO);
- `nginx -t` usando a config criada (se disponível);
- inspecione `frontend/dist/assets/*.js` para garantir que `localhost:3001`, segredos ou valores de `.env` **não** estejam embutidos;
- confirme que nenhum arquivo sensível entrou no Git (`git ls-files`) e que `.dockerignore`/`.gitignore` cobrem `backend/storage/`, `.env`, `.artifacts`, `dist`, `node_modules`;
- confirme que o healthcheck é liveness e que o runbook orienta verificação separada de banco, SMTP e outbox;
- confirme que o build não depende de segredos em tempo de execução além das variáveis documentadas.

## 4. Critérios de aceite (todos obrigatórios)

- [ ] `npm run lint`, `npm run test`, `npm run build`, `npm run prisma:validate` **sem erros**.
- [ ] `npm audit --package-lock-only --audit-level=high` sem high/critical em runtime, ou exceção documentada e aprovada por escrito.
- [ ] Achados de upload (staging antes de autorização, limpeza em erro, sem scanner/quota) corrigidos e cobertos por testes.
- [ ] Nenhum segredo real em arquivo versionado, bundle ou relatório; `.env`/`.seaf-local.env` continuam ignorados.
- [ ] Dockerfile, `.dockerignore`, compose, config do proxy, `.env.production.example`, script de migração e CI existem e são coerentes entre si.
- [ ] `frontend/dist` gerado com `VITE_API_URL` definitivo e sem fallback localhost.
- [ ] Runbook atualizado com a topologia real e comandos reproduzíveis; itens institucionais marcados como PENDENTE, não como concluídos.
- [ ] Relatório final entregue com veredito claro e pendências manualmente atribuídas.

## 5. Entregável final

Grave `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md` contendo:

1. **Veredito técnico:** `PRONTO PARA IMPLANTAÇÃO (pendências institucionais)` ou `AINDA BLOQUEADO`, com justificativa.
2. **Arquivos criados/modificados** (lista agrupada por fase).
3. **Resultados dos comandos** da Fase 4 (resumo, sem valores sensíveis).
4. **Achados corrigidos** e evidência/teste que os cobre.
5. **Riscos residuais** (MFA, SMTP, domínio/TLS institucional, backup/restore em host real, monitoramento/alertas, aprovação de deploy) com responsável e ação necessária.
6. **Passos manuais restantes para o dia da implantação**, numerados e na ordem correta.
7. **Commit auditado** (`git rev-parse HEAD`) e data.
8. **Handoff institucional:** tabela com cada pendência, área responsável (TI/infra, segurança, DBA, correio, negócio), evidência exigida para fechá-la e o que o código/Dockerfile/compose/runbook já fornecem para apoiar. Deixe explícito que nada disso foi executado pelo Codex.

**Regra de veredito:** se **todos os critérios técnicos** da Seção 4 estiverem verdes, o veredito DEVE ser `PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`. Itens institucionais pendentes **não** justificam `AINDA BLOQUEADO`; esse veredito é reservado para critério técnico não atendido. Se algum critério técnico não puder ser atendido, pare, explique o motivo e classifique como BLOQUEADO. Não declare prontidão sem evidência.
