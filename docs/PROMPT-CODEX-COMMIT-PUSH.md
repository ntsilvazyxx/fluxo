# Prompt — Commit e push da preparação de implantação (Codex)

> Repositório: `C:\fluxo` · branch atual: `feature/kanban-refactor` · remote: `origin` (`https://github.com/ntsilvazyxx/fluxo.git`)

---

Você é o engenheiro responsável por fechar a preparação de implantação do sistema `seaf-gestao-tarefas`. Faça **commit e push** de todas as alterações locais deste working tree. Não faça deploy, não inicie serviços, não aplique migrações e não altere o código.

## Regras obrigatórias

1. **Nunca** commite segredos reais, `.env`, `.env.production`, `.seaf-local.env`, `backend/storage/`, certificados, logs ou artefatos de teste.
2. Antes do `git add`, rode `git status --short --untracked-files=all` e `git check-ignore -v .env .env.production .seaf-local.env backend/storage/`. Se algo sensível aparecer como não ignorado, **pare** e reporte.
3. Confirme que `.env.production.example` **não** está ignorado e será incluído (`git status` deve mostrar `?? .env.production.example`). Ele continha apenas placeholders; se contiver valor real, pare.
4. Não use `git add .` às cegas se houver arquivos suspeitos. Não use `--force`, `--amend`, `reset --hard`, `clean -fd` ou `push --force`.
5. Não faça merge para `main`, não crie tag e não dispare deploy. O push é apenas da branch `feature/kanban-refactor`.
6. Se o push for rejeitado, **não** forçe: reporte o erro e aguarde decisão.
7. O veredito técnico continua `PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`; commit/push **não** significa liberação em produção.

## Validações antes do commit

- `git diff --check` sem erros de whitespace.
- `sh -n scripts/docker-entrypoint.sh` OK (no Windows: `& 'C:\Program Files\Git\bin\sh.exe' -n scripts/docker-entrypoint.sh`).
- `npm run lint` → 0 erros.
- `npm run test` → verde (backend 592/592 + frontend 244/244).
- `VITE_API_URL=/api/v1 npm run build` e `npm run prisma:validate` → OK.
- Confirmar que `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md` mantém o veredito e a seção "8. Correções Pós-Relatório".

## Commit

Faça **um único commit** com todas as alterações (código, hardening de segurança, Dockerfile/compose/nginx, CI, scripts, templates, docs e prompts), usando esta mensagem:

```
chore(deploy): prepara implantação em produção com Docker, nginx e CI

Adiciona Docker multi-stage com ClamAV fail-closed, compose MariaDB/API/web,
config nginx TLS, template .env.production.example, CI, runbook e hardened
de uploads/anexos. Inclui auditoria de segurança e plano de implantação.
```

Use `git add -A` somente depois das verificações acima. Se o `git diff --cached --name-only` mostrar algum arquivo sensível, `git restore --staged` daquele arquivo e pare.

## Push

```bash
git push -u origin feature/kanban-refactor
```

## Entregável

Reporte:

- `git log -1 --oneline` (hash do novo commit).
- `git status --short` (deve ficar limpo, exceto avisos de CRLF).
- `git show --stat --oneline HEAD` (resumo dos arquivos).
- Resultado do push (branch e remote), confirmando que **nenhum** deploy, push para `main` ou migração foi executado.
- Lista das pendências institucionais que continuam em aberto.
