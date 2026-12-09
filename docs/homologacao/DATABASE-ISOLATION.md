# Isolamento da instância MariaDB HML

## Instância provisionada

| Item | Valor verificado |
| --- | --- |
| Binários | MariaDB 10.11.16 de `C:\xampp\mysql\bin` |
| Endpoint | TCP `127.0.0.1:3307`, somente IPv4 loopback |
| Identidade | `server_id=330700`, processo `mariadbd.exe` separado |
| Diretório de dados | `C:\Projetos\Fluxo-HML\.artifacts\hml-mariadb\data` |
| Opções e logs | `data/my.ini` e `logs/`, árvores exclusivas e protegidas por ACL local |
| Instância compartilhada | TCP 3306, PID 33416 durante a verificação de desligamento e reinício da HML |

O provisionamento usou `mariadb-install-db.exe --datadir=<diretório HML novo> --port=3307 --config=<template HML> --silent`. A instância carrega somente o arquivo de opções dedicado por `--defaults-file`. A credencial administrativa foi configurada em bootstrap offline e armazenada localmente sob ACL restrita. O processo roda sob o usuário atual. A instalação de um serviço do Windows ficou fora deste procedimento. [Instalação das tabelas de sistema no Windows](https://mariadb.com/docs/server/server-management/install-and-upgrade-mariadb/installing-mariadb/installing-system-tables-mariadb-install-db/mariadb-install-db-exe) · [Execução de múltiplas instâncias](https://mariadb.com/docs/server/server-management/starting-and-stopping-mariadb/running-multiple-mariadb-server-processes)

## Evidência de privilégios

- `seaf_hml_app@127.0.0.1` tem `SELECT, INSERT, UPDATE, DELETE` exclusivamente em `seaf_gestao_hml`.
- `seaf_hml_test@127.0.0.1` tem os mesmos quatro privilégios exclusivamente em `seaf_gestao_hml_test`.
- As duas contas listaram apenas os próprios schemas e `information_schema`. Receberam erro MariaDB 1044 ao selecionar o outro schema HML, os nomes `seaf_gestao_dev`, `seaf_gestao_functional`, `seaf_gestao_test`, `seaf_chat_homologation`, `test`, `test_hml_probe`, `seaf_guard_unauthorized_probe` e `mysql` na instância dedicada.
- Foram constatadas zero contas anônimas e zero concessões de schema anônimas ou de `PUBLIC` após revogar os dois grants padrão de `PUBLIC` em `test` e `test\_%` apenas na instância nova. O schema de sistema gerado pelo inicializador e o schema `test` permanecem sob controle administrativo.
- A administração usa conta e arquivo de credenciais dedicados, separados das duas URLs da aplicação. As demais entradas de `root` criadas pelo instalador foram bloqueadas no servidor HML. O supervisor faz parada graciosa por conta local com privilégio exclusivo `SHUTDOWN`; ele valida servidor, datadir, interface e o PID registrado antes do comando.
- O estado dos dois schemas HML é zero tabelas de aplicação, charset `utf8mb4` e collation `utf8mb4_unicode_ci`. A evidência sanitizada de concessões está em `.artifacts/hml-mariadb/isolation-report.json`.

## Operação

```powershell
Set-Location C:\Projetos\Fluxo-HML
.\scripts\Start-Hml.ps1 -DatabaseOnly
.\scripts\Get-HmlHealth.ps1 -DatabaseOnly
.\scripts\Stop-Hml.ps1 -DatabaseOnly
```

Os guards dos dois bancos validam porta, identidade retornada pelo servidor, datadir e usuário conectado. A tentativa com URL na porta 3306 é recusada antes de conexão. A sonda de banco valida isolamento mesmo com o schema vazio. A inicialização completa exige também as migrações e a assinatura estrutural aprovadas.

## Recursos anteriores na 3306

Uma consulta somente leitura na porta 3306 confirmou os dois schemas HML anteriores, zero tabelas nesses schemas e as duas contas anteriores bloqueadas. Um plano de limpeza futuro deve listar os objetos e seus proprietários, confirmar ausências de tabelas, conexões e dependências, prever backup de metadados e obter aprovação específica para cada remoção. A validação desta rodada não depende dessa limpeza.

## Rechecagem antes da aprovação

Em 2 de dezembro de 2026 as sondas autenticadas confirmaram a instância 3307, ID 330700, MariaDB 10.11.16, charset e collation esperados, zero tabelas em cada schema, `have_ssl=DISABLED` e `log_bin=OFF`. A 3306 e o frontend 5174 continuavam ativos. A porta do backend HML, 3011, continuava sem listener. A futura configuração TLS se limita à instância dedicada e requer aprovação. [Plano definitivo de migração](MIGRATION-APPROVAL-PLAN.md)

## Continuidade do executor

A configuração TLS foi preparada em área separada. A instância dedicada seguiu ativa, sem reinício nesta etapa. O cliente DDL recusa outra porta, identidade, conta ou schema. [Executor](EXECUTOR-MIGRACOES.md)
