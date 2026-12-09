# Homologação local do FLUXO

**Status em 4 de dezembro de 2026** — SDD-HML-00 e Bloco 01 concluídos. Frontend, backend e MariaDB exclusivo estão ativos. O banco principal e o de testes têm 15 migrações verificadas. Links, anexos e carga ativa foram homologados no navegador com o backend real. Nenhum commit, push ou merge foi realizado.

A equipe fictícia **Bloco 01 — Equipe Fictícia** e as tarefas #16 e #17 permitem rever os cenários pelo perfil Gestor de Operações. As capturas desktop e mobile estão em `.artifacts/block01-visual-real/`. Veja o [relatório de validação](./VALIDATION-REPORT.md) e o [handoff](./HANDOFF.md).

| Ambiente | Diretório | Banco principal | Frontend | Backend |
| --- | --- | --- | --- | --- |
| Atual | `C:\Projetos\Fluxo` | `seaf_gestao_functional` | `http://localhost:5173` | `3010` pelo inicializador, `3001` na execução direta |
| HML | `C:\Projetos\Fluxo-HML` | `seaf_gestao_hml` | `http://localhost:5174/login` | `http://127.0.0.1:3011/api/v1` |
| Testes HML | Mesmo worktree, MariaDB 3307 | `seaf_gestao_hml_test` | Campanhas automatizadas | Executor de integração isolado |

A branch local `homologacao` parte de `dfd24ba`. As alterações permanecem no worktree para revisão; a branch original e `main` não foram modificadas.

## Acesso rápido

- **Frontend:** `http://localhost:5174/login`
- **Backend:** `http://127.0.0.1:3011/api/v1` (health em `/health`, prontidão em `/health/ready`)
- **MariaDB:** `127.0.0.1:3307`, schema `seaf_gestao_hml`
- **Banner obrigatório:** “AMBIENTE DE HOMOLOGAÇÃO — DADOS DE TESTE”, no login e dentro do aplicativo.

As senhas dos usuários fictícios ficam no arquivo protegido `.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json` (ignorado pelo Git e com ACL restrita). Não copie senhas para documentos, capturas ou tickets.

| Perfil | E-mail fictício | Uso na HML |
| --- | --- | --- |
| Admin Master | `admin@fluxo.example.test` | Administração de usuários, equipes e visão geral. |
| Secretário | `secretario@fluxo.example.test` | Criação de tarefas, encaminhamentos e supervisão. |
| Gestor | `gestor@fluxo.example.test` | Equipe Operações HML. |
| Técnico | `tecnico@fluxo.example.test` | Execução das atribuições da Operações HML. |
| Gestor Administrativo | `gestor.adm@fluxo.example.test` | Equipe Acompanhamento Administrativo HML. |
| Técnico Administrativo | `tecnico.adm@fluxo.example.test` | Execução das atribuições administrativas. |
| Recuperação | `teste.recuperacao.hml@fluxo.example.test` | Teste do pedido de recuperação; a entrega fica desabilitada em HML. |

Equipes: **Operações HML** e **Acompanhamento Administrativo HML**. Calendários: dois, publicados em `America/Cuiaba`.

## Operação em PowerShell

```powershell
Set-Location C:\Projetos\Fluxo-HML
.\scripts\Test-HmlConfig.ps1
.\scripts\Start-Hml.ps1
.\scripts\Get-HmlHealth.ps1
.\scripts\Stop-Hml.ps1
```

Para iniciar somente partes:

```powershell
.\scripts\Start-Hml.ps1 -DatabaseOnly
.\scripts\Start-Hml.ps1 -FrontendOnly
.\scripts\Get-HmlHealth.ps1 -DatabaseOnly
.\scripts\Stop-Hml.ps1 -FrontendOnly
```

Se o PowerShell local bloquear os wrappers `.ps1`, use `node scripts/hml-services.mjs start`, `node scripts/hml-services.mjs health` e `node scripts/hml-services.mjs stop`. As checagens de banco exigem depuração e tracing desativados no terminal.

Após o start, confirme HTTP 200 em `http://localhost:5174/login`, `http://127.0.0.1:3011/api/v1/health` e `http://127.0.0.1:3011/api/v1/health/ready`. Em caso de falha, consulte `.artifacts/hml-supervisor.log`, `.artifacts/hml-backend.log` e `.artifacts/hml-frontend.log`. O limitador de login é em memória: após dez tentativas em quinze minutos, reinicie o backend para limpar o estado.

## Banco e HeidiSQL

A sessão `FLUXO - HOMOLOGAÇÃO` usa `127.0.0.1:3307`, schema `seaf_gestao_hml`, a conta exclusiva `seaf_hml_app@127.0.0.1` e TLS com a CA local. Crie uma **nova** sessão e não altere a sessão original. O passo a passo e a configuração do schema de testes estão em [Configuração da HML](ENVIRONMENT.md#sessão-dedicada-no-heidisql).

## Documentos

- [Configuração, HeidiSQL e backup](ENVIRONMENT.md)
- [Decisões de implementação e proposta de provisionamento](IMPLEMENTATION-DECISIONS.md)
- [Resultados e evidências](VALIDATION-REPORT.md#conclusão-da-homologação-com-dados-fictícios--3-de-dezembro-de-2026)
- [Dados fictícios e integração](INTEGRATION-PLAN.md#execução-concluída-em-3-de-dezembro-de-2026)
- [Isolamento e operação do MariaDB dedicado](DATABASE-ISOLATION.md)
- [Plano de aprovação das migrações](MIGRATION-APPROVAL-PLAN.md)
- [Falhas conhecidas e limitações](KNOWN-ISSUES.md#limitações-observadas-na-homologação--3-de-dezembro-de-2026)

## Limites desta rodada

- A instância original em `127.0.0.1:3306` e o worktree `C:\Projetos\Fluxo` não foram alterados.
- Nenhuma migração foi reaplicada e nenhum dado real foi usado.
- A entrega de recuperação de senha permanece desabilitada (`MAIL_ENABLED=0`); o pedido responde de forma genérica e o outbox registra a falha esperada.
- A criação de subtarefa e o comentário legado retornam 410 por decisão funcional vigente.
- O atraso natural não foi aguardado; as regras de prazo são cobertas pelos testes de integração.
- A conta exclusivamente de leitura do HeidiSQL ainda depende de autorização; a sessão documentada usa a conta da aplicação com uso somente de `SELECT`.

O histórico das etapas anteriores (S07, alternativa B, executor e campanha de integração) permanece em [Resultados e evidências](VALIDATION-REPORT.md) e [Falhas conhecidas](KNOWN-ISSUES.md).
