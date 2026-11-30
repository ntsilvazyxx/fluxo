# S05 — Expiração de sessão por inatividade

## Padrões propostos para homologação

| Configuração | Valor inicial |
|---|---:|
| `SESSION_PRIVILEGED_IDLE_SECONDS` para ADMIN MASTER e Secretário | 900 s |
| `SESSION_IDLE_SECONDS` para Gestor e Técnico | 1.800 s |
| `SESSION_ABSOLUTE_SECONDS` desde o login | 28.800 s |
| `ACCESS_TOKEN_TTL_SECONDS` | até 900 s |
| `SESSION_WARNING_SECONDS` antes do prazo mais próximo | 120 s |
| `SESSION_ACTIVITY_INTERVAL_SECONDS` entre registros persistidos por sessão | 15 s |

Os valores dependem de aceite da Secretaria antes de produção. Usar valores consistentes em todas as instâncias e sincronizar os relógios da API e do MariaDB. O intervalo de registro precisa ser menor que as duas janelas de inatividade. A antiga configuração `REFRESH_TOKEN_TTL_DAYS` deixa de controlar a sessão. O cookie recebe somente o tempo absoluto restante, arredondado para baixo.

## Contrato e comportamento

Login e refresh retornam metadados de prazo em `data.timing`. `POST /api/v1/auth/activity` exige JWT vigente e responde com `data.timing`, inclusive se o sinal chegar durante o intervalo mínimo. A atualização usa o relógio UTC do banco depois de bloquear usuário e sessão, na ordem da S02. O middleware e o refresh também exigem que a sessão ainda esteja dentro dos dois prazos e sem revogação.

O navegador envia um sinal sem conteúdo quando detecta clique, toque ou tecla não repetida em uma aba visível, ou quando o titular confirma **Continuar sessão**. Esse sinal não comprova presença humana diante de um cliente comprometido. Polling, carregamento, visibilidade e refresh não avançam a atividade. O botão só renova a janela de inatividade e o servidor recusa a tentativa após qualquer prazo. No encerramento, a interface cancela as solicitações protegidas pendentes, impede novas tentativas automáticas e encaminha ao login.

Abas na mesma origem coordenam as operações sobre o cookie com Web Locks. O armazenamento local propaga apenas identificador de sessão, prazos e motivo de encerramento. Nenhum token ou conteúdo de interação passa por esse canal. O cabeçalho `x-seaf-session` vincula refresh e logout iniciados por uma aba à sessão que ela conhece. Homologar em contexto seguro com Web Locks e armazenamento local habilitados. Sem Web Locks, o servidor ainda invalida o refresh anterior a cada rotação e uma disputa entre abas pode exigir novo login.

## Implantação coordenada, sem execução nesta entrega

1. Aprovar a janela e avisar sobre a necessidade de entrar novamente. Fazer backup. Suspender o tráfego de autenticação e parar todas as instâncias da versão anterior, incluindo qualquer réplica que possa receber refresh.
2. Aplicar a migração aditiva com a conta autorizada. Confirmar que as sessões existentes têm `lastActivityAt` nulo. O código novo as rejeita por desenho. Marcar essas sessões não revogadas como revogadas em procedimento separado, aprovado pelo DBA, para que também fiquem invalidadas em eventual rollback. A operação deve atingir somente linhas com `lastActivityAt IS NULL AND revokedAt IS NULL` e usar o horário UTC do banco.
3. Gerar o Prisma Client do mesmo commit e subir backend e frontend juntos. Confirmar que um cookie pré-implantação não obtém token novo e que um novo login aplica os dois prazos. Para evitar diferenças de política durante rollback, manter bloqueadas as rotas autenticadas até confirmar a revogação das sessões antigas e a versão liberada.

## Homologação isolada

- Usar MariaDB isolado, navegador com duas abas na mesma origem e um segundo perfil de navegador, com contas fictícias. Confirmar que atividade numa aba atualiza a mesma sessão, que o refresh das duas abas é serializado e que a expiração de uma sessão preserva uma sessão independente.
- Exercitar polling contínuo, suspensão de aba, clique próximo ao limite, recuperação de foco, perda de rede e cancelamento de requisições. Verificar o aviso no navegador, incluindo teclado, e confirmar novo login no teto absoluto.
- Com conexões MariaDB independentes, segurar o bloqueio até cruzar o prazo e confirmar que o sinal tardio e o refresh falham. Repetir com revogação S02 e S03. Conferir o JWT e o cookie emitidos perto do teto absoluto.
