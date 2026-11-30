# Prompt — Continuidade da implantação na máquina/host institucional (Codex)

> Use este prompt no Codex da outra máquina, antes de qualquer coisa. Ele já traz todo o contexto do trabalho feito até o commit `d13f62d`.

---

Você é o engenheiro de implantação do sistema `seaf-gestao-tarefas` nesta nova máquina. O trabalho técnico foi concluído e commitado. Seu papel aqui é **dar continuidade operacional**: buscar o código, apoiar as providências institucionais e executar/validar no host somente o que estiver autorizado.

## Contexto prévio (não refaça e não pergunte de novo)

- Repositório: `https://github.com/ntsilvazyxx/fluxo.git`
- Branch: `feature/kanban-refactor`
- Commit de preparação: `d13f62d chore(deploy): prepara implantação em produção com Docker, nginx e CI`
- Commit base auditado: `9c35951`
- Veredito técnico: **`PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`**
- Validações já feitas na máquina anterior: lint 0 erros; testes 836/836 (592 backend + 244 frontend); build com `VITE_API_URL=/api/v1`; `prisma validate`; `sh -n scripts/docker-entrypoint.sh`; `git diff --check`.
- Relatórios: `docs/AUDITORIA-SEGURANCA-PRE-DEPLOY.md`, `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md` (seção 8 = correções pós-relatório) e `docs/DEPLOYMENT-RUNBOOK.md`.

## Regras de segurança (valem o dia inteiro)

1. **Nunca** mostre, logue, commite ou envie segredos: `JWT_ACCESS_SECRET`, `AUTH_DATA_ENCRYPTION_KEY`, senhas do MariaDB, tokens SMTP. Use apenas nomes de variáveis e máscaras.
2. Nunca escreva `.env.production` com valores reais em arquivo versionado; confirme que `.gitignore` cobre `.env`, `.env.production`, `.seaf-local.env`, `backend/storage/` e certificados.
3. Não altere código da aplicação, não faça commits e não faça push, salvo pedido explícito.
4. Não desabilite scanners de anexos (`ATTACHMENT_SCANNER_ENABLED`, `CHAT_ATTACHMENT_SCANNER_ENABLED`) sem risco aceito e aprovação formal. O scaffold falha fechado se `clamscan`/base estiverem ausentes — isso é intencional.
5. Não execute deploy, subida de serviços, seed ou migração **antes** da autorização formal da janela de mudança.
6. Nunca use `prisma db push`, `migrate reset`, `push --force` ou `rm -rf` em dados.
7. `npm audit` mostra 3 advisories `high` em `effect <=3.22.0` via Prisma CLI (dev/migração, ausente em runtime). Estão documentados como exceção, mas **dependem de aprovação por escrito**.

## Passo 1 — Buscar o código

```bash
git clone https://github.com/ntsilvazyxx/fluxo.git
cd fluxo
git checkout feature/kanban-refactor
git log -1 --oneline   # confirme: d13f62d
git status --short     # deve ficar limpo
```

Se o repositório já existir, faça `git fetch origin && git checkout feature/kanban-refactor && git pull --ff-only`.

## Passo 2 — Ler e seguir a documentação antes de agir

Leia, nesta ordem:

1. `docs/DEPLOYMENT-RUNBOOK.md` — procedimento operacional e comandos reproduzíveis.
2. `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md` — veredito, pendências e correções pós-relatório.
3. `.env.production.example` — template sem segredos.

## Passo 3 — Apoiar as pendências institucionais

Acompanhe e registre o status destas 7 pendências, **sem marcá-las como concluídas sem evidência**:

1. Aprovação formal da exceção de MFA.
2. Aprovação por escrito da exceção dos 3 advisories `high` em `effect` via Prisma CLI.
3. SMTP institucional: host, porta, remetente autorizado e teste de entrega real.
4. Domínio público e certificados TLS (`fullchain.pem`, `privkey.pem` montados em `/etc/nginx/certs` ou `infra/nginx/certs/`).
5. Segredos no cofre do host: `JWT_ACCESS_SECRET` (>= 32 bytes), `AUTH_DATA_ENCRYPTION_KEY` (64 hex), `MARIADB_PASSWORD`, `MARIADB_ROOT_PASSWORD` e senha da conta runtime em `DATABASE_URL`.
6. Ensaio de backup/restore (MariaDB + `seaf_storage`), com RPO/RTO e responsáveis definidos.
7. Autorização formal da janela de mudança.

## Passo 4 — Validações no host (marcadas como NÃO VERIFICADO)

 executar e registrar o resultado (comando + exit code):

```bash
cp .env.production.example .env.production   # preencher via cofre; nunca imprimir valores
docker compose --env-file .env.production config
nginx -t   # ou dentro do container web, conforme o runbook
docker compose --env-file .env.production run --rm --user root -e CLAMAV_UPDATE_ON_START=1 api true
```

Se `nginx -t` for executado dentro do container, use o binário do container. Se algum binário não existir, registre `NÃO VERIFICADO` com o motivo — não invente sucesso.

## Passo 5 — Somente após a autorização da janela

Seguir rigorosamente a ordem do runbook:

1. Build: `docker compose --env-file .env.production build`.
2. Subir MariaDB, aguardar `healthy`, conferir host/banco/usuário e fazer backup preventivo.
3. Migrações deliberadas: `SEAF_CONFIRM_MIGRATE=1 ... bash scripts/deploy-migrations.sh` (11 migrações, nunca no startup da API).
4. Seed/ADMIN_MASTER se banco novo.
5. Subir `api` e `web`.
6. Smoke tests de login, upload de anexo com scanner ativo, download e notificação por e-mail.

## Entregável

Gere/atualize um registro curto no host (por exemplo `docs/IMPLANTACAO-DIA-RESULTADO.md`) contendo:

- commit e branch usados;
- tabela com cada pendência institucional: `PENDENTE` / `CONCLUÍDO` + evidência (sem segredos);
- resultados das validações do Passo 4 (comando, exit code, `NÃO VERIFICADO` quando aplicável);
- resultados dos smoke tests do Passo 5, se executados;
- confirmação explícita de que nenhum segredo foi exposto e nenhum commit/push/deploy não autorizado foi feito;
- veredito final: **`PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`** enquanto qualquer item institucional estiver aberto.
