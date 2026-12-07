# Relatório Final de Homologação Integrada — SDD-HML-11

Data: 07/12/2026  
Ambiente homologado: `C:\Projetos\Fluxo-HML`, branch `homologacao`, MariaDB `10.11.16` em `127.0.0.1:3307` (`server_id = 330700`, TLS 1.3 `TLS_AES_256_GCM_SHA384`), API `:3011`, Frontend `:5174`.  
Isolamento confirmado: projeto original `C:\Projetos\Fluxo` (`feature/kanban-refactor`, `dfd24ba`) e instância MariaDB `3306` preservados sem alterações.

---

## 1. Parecer técnico consolidado

A homologação integrada (**SDD-HML-11**) está **APROVADA** no ambiente HML completo (`seaf_gestao_hml_test` e `seaf_gestao_hml` em 21 migrações), com todas as validações estruturais, funcionais, visuais, de segurança, integridade referencial, auditoria, desempenho e estabilidade aprovadas — preservadas integralmente as **cinco divergências normativas** e o **procedimento excepcional de atualização retroativa** como pendências institucionais (sem publicação provisória como definitiva).

---

## 2. Situação individual dos 12 SDDs

| SDD | Escopo | Situação | Evidências principais |
| --- | --- | --- | --- |
| **SDD-HML-00** | Isolamento, ambiente dedicado 3307, TLS 1.3 S07, guards e baseline 14 migrações | **HOMOLOGADO** | `VALIDATION-REPORT.md`, `DATABASE-ISOLATION.md`, `Get-HmlHealth.ps1` OK, TLS 1.3 obrigatório, `ACCOUNT LOCK` nas contas definidoras |
| **SDD-HML-01** | Links vinculados a tarefas (`task_links`, B-1.1.0) | **HOMOLOGADO** | `APROVACAO-BLOCO-01.md`, regressão conectada e link vinculado validado na tarefa `#18` (`seaf_gestao_hml`) |
| **SDD-HML-02** | Anexos com staging, limites, prévia e ClamAV | **HOMOLOGADO** | Upload de 3 PNGs examinados pelo ClamAV na tarefa `#18` (deliberação, abertura e resposta de diligência), `phase6.test.js` (11 uploads concorrentes) aprovado |
| **SDD-HML-03** | Carga ativa e alerta não bloqueante | **HOMOLOGADO** | `/tasks/eligible-assignees` validado no principal, outbox interno de sobrecarga e regressões do Bloco 01 |
| **SDD-HML-04** | Deliberações (encaminhamento, complementação, reencaminhamento, decisões, anexos e auditoria) | **HOMOLOGADO** | `bloco02-sdd04-10.test.js` no banco de testes + fluxo real na tarefa `#18` no principal + capturas `06`, `14` e `15` |
| **SDD-HML-05** | Catálogo processual parametrizável e versionado | **HOMOLOGADO (com pendências institucionais preservadas)** | Criação/versionamento fictício futuro, vínculo imutável à tarefa, RBAC 403 ao Gestor e bloqueio 409 de publicação normativa sem decisão institucional (`04`, `07`) |
| **SDD-HML-06** | Diligências, limites 1–3, bloqueio da 4ª, anexos e acompanhamento | **HOMOLOGADO** | `bloco02-sdd04-10.test.js` (1–3 + bloqueio 409 da 4ª) + Diligência 1 com anexos ClamAV e encerramento na tarefa `#18` (`05`, `09`, `10`, `12`, `15`) |
| **SDD-HML-07** | Relógio administrativo, suspensões sobrepostas, afastamentos, redistribuição excepcional, prorrogações e manifestação | **HOMOLOGADO** | Isolamento do relógio, sobreposição diligência+afastamento+devolução, redistribuição excepcional sem reinício, prorrogação concorrente idempotente, bloqueio 409 da 2ª prorrogação e manifestação (`bloco02-sdd04-10.test.js` + tarefa `#18` + `15`) |
| **SDD-HML-08** | E-mails simulados (`MAIL_ENABLED=0`), recuperação e confirmação de recebimento | **HOMOLOGADO** | `auth-stabilization.test.js` e `bloco02-sdd04-10.test.js` (recuperação simulada sem SMTP real), **0 e-mails reais enviados** (`email_deliveries.sentAt IS NOT NULL = 0`), confirmação de recebimento clicada pelo Técnico em `/diligencias` no navegador real (`09`, `10`) |
| **SDD-HML-09** | Notificações, vencimentos de diligências, escalonamento, deduplicação e descarte de avisos obsoletos | **HOMOLOGADO** | `diligence-escalation.test.js`, `notification-lifecycle-events.test.js`, `bloco02-sdd04-10.test.js` (intermediária vs última vencida, 0 duplicatas, descarte obsoleto) e `/notificacoes` em navegador real (`11`) |
| **SDD-HML-10** | Kanban, dashboard e indicadores administrativos | **HOMOLOGADO** | `kanban.test.js`, `task-administrative-indicators.test.js`, `bloco02-sdd04-10.test.js`, 263 testes de frontend e capturas desktop/tablet/mobile (`01`, `02`, `03`, `08`, `13`, `16`, `17`, `19`) |
| **SDD-HML-11** | Homologação integrada ponta a ponta | **HOMOLOGADO** | Consolidação de 700 testes offline backend, 263 frontend, 14/14 suítes conectadas no teste, 20 capturas em Chrome real no principal, latências 1–38 ms (login 86 ms), 0 órfãos, 38 triggers, auditoria append-only e estabilidade dos serviços |

---

## 3. Evidências técnicas consolidadas

### 3.1 Bancos HML (`127.0.0.1:3307`, ID `330700`, TLS 1.3)

- **`seaf_hml_ref_block02` (clone):** reparo S07 (`BLOCO02-AUDITORIA-20261207`) concluído — 22 migrações, 38 triggers (`105daee8...`), prova funcional de auditoria aprovada (`insertAccepted`, `updateBlocked`, `deleteBlocked`, `rollbackVerified`), definidor restrito e bloqueado, conta de prova removida.
- **`seaf_gestao_hml_test` (testes):** `B-1.2.1` (`BLOCO02-TESTE-20261207-R1`) — 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers, 0 órfãos, 17.570 linhas preservadas, **14/14 suítes conectadas aprovadas** (`bloco02-permanente-integracao.log`, SHA-256 `3b9cc135cf05f37978f5e2a1fb76f4d787b1a89448e05a91dcf38d014a258b05`), 18 grants residuais restaurados e `ACCOUNT LOCK`.
- **`seaf_gestao_hml` (principal):** `B-1.2.1` (`BLOCO02-PRINCIPAL-20261207-R1`) — backup quiescente conferido sem deriva (`2158d1d4408faac673fe0d70d84232eca6cdca846c5b2ec875e77b9f486bdc02`), 21 migrações, 60 tabelas, 119 FKs, 279 constraints, 236 índices, 38 triggers (`DEFINER=seaf_hml_ddl_app@127.0.0.1`), **0 órfãos**, 636 linhas preexistentes preservadas (`f4a6d57b...`), auditoria append-only comprovada antes e após a campanha visual (194 eventos acumulados), 18 grants residuais restaurados e `ACCOUNT LOCK`.

### 3.2 Qualidade, segurança, desempenho e navegador real

- **Suítes automatizadas:** Backend offline `700/700` (134 suítes), Frontend completo `263/263` (29 arquivos), Integração conectada `14/14` suítes, Prisma Validate/Generate OK, ESLint `0 erros` (7 avisos preexistentes no frontend), Build OK, `git diff --check` OK.
- **Segurança:** TLS 1.3 obrigatório, contenção de credenciais de fixture concluída no clone e teste (0 correspondências) e confirmada zerada em `seaf_gestao_hml`, rate limit de login validado (HTTP 429 ao exceder 10 tentativas por IP), ClamAV ativo nos uploads, `MAIL_ENABLED=0` (**0 e-mails reais enviados**), RBAC 403/404 verificado nos 4 perfis.
- **Navegador real (Chrome headless via Playwright em `http://localhost:5174`):** 20 capturas em `.artifacts/hml-mariadb/block02-visual-principal/` cobrindo os 4 perfis em **Desktop (`1440×900`)**, **Tablet (`768×1024`)** e **Mobile (`390×844`)**, com **zero overflow horizontal**, **zero `pageerror`** e **zero HTTP 500**.
- **Desempenho em `seaf_gestao_hml` (TLS 1.3):** `/health` 1 ms, `/health/ready` 2 ms, `/notifications` 7 ms, `/administrative-leaves` 9 ms, `/diligences/overview` 10 ms, `/administrative-manifestations` 12 ms, `/deliberations/pending` 14 ms, `/process-catalog` 16 ms, `/dashboard` 19 ms, `/kanban` 22 ms, `/tasks/:id/diligences` 22 ms, `/tasks/:id` 38 ms, `/auth/login` (Argon2id) 86 ms.

---

## 4. Pendências institucionais preservadas (fora do escopo técnico)

1. Marco inicial do parecer de celebração ou aditivo (envio ao analista vs envio pelo analista).
2. Prazo de distribuição na prestação de contas (1 vs 2 dias úteis).
3. Prazo da primeira diligência na prestação de contas (10 vs 15 dias úteis).
4. Prazo de análise de demais doações (4 vs 5 dias úteis).
5. Prazo de complementação após apontamento jurídico (5 vs 10 dias úteis).
6. Procedimento excepcional de atualização retroativa de tarefas já vinculadas a versões anteriores.

Nenhuma regra provisória foi publicada como norma definitiva.

---

## 5. Próxima etapa

Plano detalhado de integração ao projeto original disponível em [PLANO-INTEGRACAO-ORIGINAL.md](./PLANO-INTEGRACAO-ORIGINAL.md). A execução de qualquer alteração em `C:\Projetos\Fluxo`, na instância MariaDB `3306` ou operações Git (`commit`, `merge`, `push`) permanece bloqueada até autorização específica de Nathan.
