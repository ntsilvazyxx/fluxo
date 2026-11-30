# S07 — Transporte MariaDB

`DB_TRANSPORT=tls` é o padrão em qualquer ambiente. O valor `DB_TLS_CA_FILE` deve apontar para um arquivo PEM de CAs válido e acessível ao processo. A URL deve usar `mysql://`, sem query string ou fragmento. Use o DNS que identifica o servidor no certificado ou um IP correspondente ao SAN de IP. O driver recebe a cadeia de CAs explícita, validação obrigatória, identidade vinculada ao host, TLS mínimo 1.2 e redirecionamento desabilitado. A aplicação usa a mesma política para todas as novas conexões do pool, inclusive após falhas.

Em desenvolvimento ou teste, a exceção requer `NODE_ENV=development` ou `test`, `DB_TRANSPORT=loopback` e destino textual `127.0.0.1` ou `[::1]`. Remova `DB_TLS_CA_FILE` do ambiente nesse modo. O modo de exceção não resolve nomes por DNS e é recusado em produção. O launcher Windows mantém sua restrição a IPv4 e usa os valores de `DB_TRANSPORT` e `DB_TLS_CA_FILE` definidos em `.seaf-local.env`. Para o MariaDB funcional local sem TLS, configure `DB_TRANSPORT=loopback` nesse arquivo.

## Matriz de clientes

| Caminho | Controle |
|---|---|
| API, outbox, reconciliação de anexos, seed, bootstrap, `db:check` e verificação de homologação | Cliente Prisma com pool protegido. O seed mantido pelo repositório é `npm run db:seed`, que usa diretamente o cliente Node. |
| Preflight, verificação de migrations, diagnóstico comparativo e probes dos guards | Driver protegido pelas mesmas opções. Os destinos, contas e seletores anteriores de integração continuam restritos. O diagnóstico testa driver direto, pool e Prisma sem imprimir metadados de senha ou erros brutos. |
| Integração, homologação de chat e qualidade | Prisma protegido. Os runners com acesso real resumem o resultado do subprocesso para evitar imprimir exceções com dados sensíveis. A execução segura desabilita a integração com banco. |
| Utilitários nativos no ensaio de restauração | Somente exceção explícita de loopback, com protocolo TCP e sem arquivos de opções implícitos. São bloqueados antes de iniciar para TLS, produção e destinos remotos. O segredo não vai para a linha de comando. A política de clientes externos de backup depende do DBA. |
| Prisma Migrate e CLI conectado | Bloqueados também em loopback com as configurações do repositório. O wrapper aprovado para deploy termina antes de carregar configuração ou iniciar processo. A configuração do CLI permite apenas operações locais de schema e não entrega datasource. O Prisma 7.10.1 passa a URL como argumento no pré-check do schema engine. Falta uma forma homologada de garantir TLS estrito e evitar essa exposição. |

O bloqueio do CLI vale para os pontos de entrada do repositório. Antes de liberar migrations, o DBA e a operação precisam aprovar e homologar um mecanismo de entrega de credencial sem argumentos sensíveis e provar as verificações TLS do cliente de DDL. Até lá, mantenha a credencial de DDL indisponível para a conta da aplicação e para os jobs de release. Não use um arquivo de configuração alternativo para contornar o bloqueio.

## Sondas, indisponibilidade e operação

- `GET /api/v1/health` continua avaliando o processo. `GET /api/v1/health/ready` responde `503` até uma consulta bem-sucedida usando a política selecionada. Em TLS a consulta também exige cifra na sessão. Configuração ausente ou inválida encerra a inicialização com mensagem sanitizada.
- Requisições roteadas para operações da API compartilham a sonda em andamento e recebem `503` quando ela falha. Polling interno de cinco segundos permite iniciar o outbox após a primeira validação. Outbox e reconciliação verificam disponibilidade antes de obter trabalho novo. Após recuperação, o processo mantém uma única instância do worker. Uma operação em andamento ainda pode falhar entre a sonda e a consulta real.
- As mensagens de erro dos comandos usam texto fixo e omitem detalhes de exceções. Desabilite `DEBUG` e tracing de rede/TLS do Node ao operar o banco. Acompanhe o custo da sonda no pool e os tempos de resposta em homologação.
- A implantação precisa de CA fornecida por canal protegido e distribuição aprovada, hostname do banco, janela de rotação e observabilidade da prontidão. Recicle os processos após mudança da CA. Não altere controles de transporte no servidor ou na infraestrutura antes do aceite do DBA.

## Homologação isolada

1. Com banco descartável, contas fictícias e CA de teste, valide conexão do pool e de cada cliente direto permitido por DNS e, se usado, por IP com SAN. Confira a cifra e a versão TLS da própria sessão. Exercite cargas concorrentes e reciclagem do pool.
2. Refaça com CA ausente, ilegível e incorreta, cadeia incompleta, certificado expirado, SAN divergente e TLS incompatível. Verifique readiness, pausa de trabalho, mensagens sanitizadas e recuperação com apenas um worker.
3. Aponte para um servidor isolado que aceite conexão em claro e tenha TLS desativado. Verifique falha e ausência de autenticação ou tentativa em claro no tráfego. Confirme que a exceção só funciona nos endereços literais previstos em desenvolvimento/teste.
4. Inspecione os processos e logs com valores fictícios. Verifique o bloqueio do CLI e do cliente nativo remoto antes de qualquer conexão. Para futura liberação de DDL, homologue em separado TLS estrito e ausência de credenciais nos argumentos e logs do processo.

Os testes simulados avaliam opções, decisões de roteamento e comportamento durante falhas. Negociação TLS, cadeia real, SAN de um certificado emitido, tráfego sem fallback e Prisma Migrate continuam fora da evidência local.
