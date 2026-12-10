# Relatório de Homologação em VM Limpa (`SDD-DEPLOY-01`)

**Situação final:** **VM bloqueada por pendências técnicas** (nenhuma VM limpa está acessível ou provisionada a partir deste host no momento; documentação, modelo `.env.vm.example` e scripts idempotentes de pré-verificação e provisionamento foram preparados e validados localmente).

---

## 1. Identificação

| Item | Valor observado |
|---|---|
| Host de diagnóstico | Microsoft Windows 11 Pro (10.0.26300, AMD64, 16 vCPUs, 31,75 GB RAM, 310,08 GB livres em `C:`) |
| Hypervisors / Containers locais | Hyper-V: ausente · Docker: ausente · VirtualBox: ausente · WSL: não instalado |
| Repositório | `https://github.com/ntsilvazyxx/fluxo.git` |
| Branch | `feature/kanban-refactor` |
| Commit base (`HEAD` / `origin`) | `aca0698127ad797a30a5998a243f41ca3c1684f0` |
| Working tree local | Alterações homologadas localmente ainda não commitadas/publicadas (aguardando autorização) |
| Data do relatório | 10/12/2026 |
| Versões locais verificadas | Node.js `v26.13.0`, npm `11.20.0`, Git `2.56.0.windows.4`, MariaDB `10.11.16`, ClamAV `1.5.5`, Prisma `7.10.1` |

---

## 2. Resultado da Fase 0 (Pré-verificação do repositório)

- Nenhum arquivo `.env`, `.seaf-local.env`, chave privada `.key`/`.pem` ou dump `.sql` está rastreado no Git (`git ls-files`).
- Política S07 de migrações confirmada em [deploy-integration-migrations.js](file:///C:/Projetos/Fluxo/backend/scripts/deploy-integration-migrations.js): `npm run db:migrate:deploy` é bloqueado intencionalmente (`blockPrismaMigrate`), exigindo o executor S07 homologado.
- Config do Playwright confirmada em [playwright.config.js](file:///C:/Projetos/Fluxo/playwright.config.js): API E2E na porta `3109`, Frontend E2E na porta `4179`, `chromium`, usando `quality/test-database.js`.

---

## 3. Banco de dados na VM

| Item | Estado na VM limpa |
|---|---|
| Schema da aplicação e testes na VM | Pendente de criação da VM |
| Migrações / Tabelas / FKs / Triggers / TLS / Privilégios | Pendente de provisionamento da VM |

---

## 4. Testes (última execução verificada no checkout atual `C:\Projetos\Fluxo`)

| Categoria | Referência | Executado neste ciclo | Aprovado | Reprovado | Ignorado | Observação |
|---|---:|---:|---:|---:|---:|---|
| Backend (offline) | 721 | 715 | 715 | 0 | 0 | Executado via `npm --prefix backend test` |
| Frontend | 269 | 267 | 267 | 0 | 0 | Executado via `npm --prefix frontend test` |
| Integração MariaDB | 119 | 0 | 0 | 0 | 0 | Aguardando VM limpa (e M22 em `seaf_gestao_test_v21` no ambiente original) |
| E2E Playwright | A confirmar | 0 | 0 | 0 | 0 | Aguardando VM limpa com Chromium instalado |

Demais verificações estáticas no checkout atual:
- `npm --prefix backend run lint`: **0 erros e 0 avisos**
- `npm --prefix backend run prisma:validate`: **aprovado**
- `npm --prefix frontend run build` (`tsc --noEmit && vite build`): **aprovado** (`708ms`)
- `git diff --check`: **aprovado**

---

## 5. Homologação funcional, segurança e infraestrutura na VM

- **Homologação funcional dos 4 perfis, armazenamento privado na VM, ClamAV na VM, backup/restauração e reinicialização da VM:** **Pendente** (VM limpa ainda não criada/acessível).
- **Pré-verificação local (`node scripts/vm-preflight.mjs`):** 13 de 14 checagens aprovadas no host de desenvolvimento (apenas `AUTH_DATA_ENCRYPTION_KEY` não estava definida no `.env` local de desenvolvimento, pois o launcher usa `.seaf-local.env`).

---

## 6. Problemas encontrados e pendências

| ID | Descrição | Causa | Impacto | Classificação | Solução proposta | Situação |
|---|---|---|---|---|---|---|
| DEPLOY-01 | Nenhuma VM limpa acessível/instalada neste host (`Hyper-V`, `Docker`, `VirtualBox` e `WSL` ausentes) | Infraestrutura de VM ainda não provisionada | Impede execução das Fases 2 a 13 na VM | **P0** | Criar VM Ubuntu 24.04 LTS (ou Windows Server) e executar [INSTALACAO-VM.md](file:///C:/Projetos/Fluxo/docs/deploy/INSTALACAO-VM.md) com `scripts/vm-provision.sh` / `vm-provision.ps1` | Pendente de ambiente VM |
| DEPLOY-02 | Melhorias recentes em `C:\Projetos\Fluxo` ainda não commitadas nem publicadas em `origin/feature/kanban-refactor` | Restrição explícita aguardando autorização de commit/push | A VM precisa clonar o commit exato com as últimas alterações | **P0** | Autorizar commit local e `git push origin feature/kanban-refactor` após revisão final | Pendente de autorização |
| INST-01..04 | Cinco divergências normativas, 32 anexos históricos, SMTP institucional e aceite institucional | Dependências institucionais conhecidas (Seção 20) | Não bloqueia homologação técnica da VM, mas bloqueia produção | **P1** (institucional) | Manter `MAIL_ENABLED=0` e aguardar definição institucional | Pendente institucional |

---

## 7. Artefatos criados para `SDD-DEPLOY-01`

- [.env.vm.example](file:///C:/Projetos/Fluxo/.env.vm.example)
- [vm-preflight.mjs](file:///C:/Projetos/Fluxo/scripts/vm-preflight.mjs)
- [vm-provision.sh](file:///C:/Projetos/Fluxo/scripts/vm-provision.sh)
- [vm-provision.ps1](file:///C:/Projetos/Fluxo/scripts/vm-provision.ps1)
- [INSTALACAO-VM.md](file:///C:/Projetos/Fluxo/docs/deploy/INSTALACAO-VM.md)
- [MANUTENCAO-VM.md](file:///C:/Projetos/Fluxo/docs/deploy/MANUTENCAO-VM.md)
- [RELATORIO-HOMOLOGACAO-VM.md](file:///C:/Projetos/Fluxo/docs/deploy/RELATORIO-HOMOLOGACAO-VM.md)
