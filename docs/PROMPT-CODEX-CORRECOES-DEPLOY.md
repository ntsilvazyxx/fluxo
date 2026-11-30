# Prompt — Correções operacionais de implantação (Codex)

> Use este prompt para replicar ou validar, em outra máquina, os dois ajustes operacionais identificados na revisão dos artefatos de deploy do projeto em `C:\fluxo`.

---

Você é o engenheiro de implantação do sistema `seaf-gestao-tarefas`. Aplique e valide **somente** as duas correções operacionais abaixo. Não faça deploy, não exponha segredos e não altere a lógica da aplicação.

## Regras

1. Não inicie serviços em produção, não aplique migrações, não envie e-mail real.
2. Nunca escreva valores de segredos em arquivos ou logs — apenas nomes de variáveis e placeholders (`change_me`).
3. Não desabilite os scanners de anexos para "facilitar" a subida. Se desabilitá-los, isso só pode ser orientação documentada com risco aceito e aprovação formal.
4. Preserve o veredito técnico existente: `PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`.

## Correção 1 — ClamAV na imagem da API

Os scanners de anexos são fail-closed e o template de produção os habilita, mas a imagem da API não tinha `clamscan`. Corrija:

1. `Dockerfile`, estágio `api`: instale `clamav` e `clamav-freshclam`, crie `/var/lib/clamav` com permissão do usuário `node` e limpe o cache do apt.
2. Crie `scripts/docker-entrypoint.sh` (POSIX `sh`): se `ATTACHMENT_SCANNER_ENABLED=1` ou `CHAT_ATTACHMENT_SCANNER_ENABLED=1`, exija `clamscan` e um arquivo de assinatura (`daily.cvd/.cld`, `main.cvd/.cld`, `bytecode.cvd/.cld`) em `CLAMAV_DB_PATH` (padrão `/var/lib/clamav`); se `CLAMAV_UPDATE_ON_START=1` e a base estiver ausente, execute `freshclam`; se ainda faltar base, falhe com mensagem clara. Termine com `exec "$@"`.
3. Use o script como `ENTRYPOINT` e mantenha `CMD ["node", "src/server.js"]`. O healthcheck continua chamando `node /app/scripts/healthcheck.js` diretamente.
4. `docker-compose.yml`: monte volume nomeado `seaf_clamav_db` em `/var/lib/clamav` no serviço `api` e declare o volume.
5. `.env.production.example`: documente `CLAMAV_UPDATE_ON_START=0` e `CLAMAV_DB_PATH=/var/lib/clamav`.
6. `docs/DEPLOYMENT-RUNBOOK.md`: documente o bootstrap da base:
   `docker compose --env-file .env.production run --rm --user root -e CLAMAV_UPDATE_ON_START=1 api true`
   e a cadência de atualização das assinaturas.

## Correção 2 — Variáveis do MariaDB no template

O `docker-compose.yml` exige `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD` e `MARIADB_ROOT_PASSWORD`, mas o template não as trazia. Corrija:

1. Adicione as quatro variáveis a `.env.production.example`, sem valores reais (`change_me_from_vault`), com comentário de que são lidas pelo compose.
2. Atualize o runbook para usar `docker compose --env-file .env.production build|up|config`, nunca o `.env` pessoal.
3. Acrescente às pendências institucionais a aprovação por escrito da exceção dos 3 advisories *high* em `effect <=3.22.0` via Prisma CLI (ausente em runtime).

## Validação obrigatória

- `sh -n scripts/docker-entrypoint.sh` (use `C:\Program Files\Git\bin\sh.exe` no Windows).
- `git diff --check` sem avisos de whitespace.
- `npm run lint`, `npm run test`, `npm run build`, `npm run prisma:validate` — todos verdes.
- Confirmar que `.env.production.example` não contém segredo real e que `.gitignore`/`.dockerignore` continuam cobrindo `.env`, `.seaf-local.env`, `backend/storage/` e artefatos.
- `docker compose config` e `nginx -t` se os binários existirem; caso contrário, registre `NÃO VERIFICADO`.

## Entregável

Atualize `docs/PREPARACAO-IMPLANTACAO-RESULTADO.md` com uma seção curta "Correções Pós-Relatório", listando arquivos alterados, resultados da validação e confirmando que o veredito técnico permanece `PRONTO PARA IMPLANTAÇÃO (pendências institucionais)`. Não mude o commit base auditado.
