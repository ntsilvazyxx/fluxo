# Configuração da HML

O worktree usa Node.js 26.13.0, npm 11.20.0, Prisma 7.10.1 e MariaDB 10.11.16 em instância dedicada `127.0.0.1:3307` com binários do XAMPP. Ambos os schemas HML foram criados com `utf8mb4` e `utf8mb4_unicode_ci` e têm 14/14 migrações aplicadas; o principal recebeu os dados fictícios e o de testes é usado pela integração. As contas dedicadas têm somente DML no schema correspondente. Os recursos da rodada anterior em 3306 seguem bloqueados. [Evidência de isolamento](DATABASE-ISOLATION.md)

| Variáveis | Uso na HML |
| --- | --- |
| `FLUXO_ENV`, `VITE_FLUXO_ENV`, `NODE_ENV` | `HML`, `HML` e `development`. O executor de integração usa `test` no subprocesso. |
| `DATABASE_URL`, `TEST_DATABASE_URL` | Conexões de contas distintas, rotacionadas na migração de endpoint para 3307. A validação de runtime rejeita 3306, servidor com outra identidade e schema divergente. |
| `DB_TRANSPORT` | Exceção `loopback` documentada na S07 para desenvolvimento e testes. |
| `PORT`, `SEAF_LOCAL_API_PORT`, `VITE_API_URL` | `3011`, `3011` e `/api/v1`. O proxy Vite conecta ao backend local em IPv4. |
| `CORS_ORIGINS`, `APP_BASE_URL` | `http://localhost:5174`. |
| `JWT_ACCESS_SECRET`, `AUTH_DATA_ENCRYPTION_KEY` | Valores independentes e exclusivos da HML. |
| `COOKIE_SECURE` | `0` no HTTP local. Cookie `seaf_hml_refresh` com `HttpOnly`, `SameSite=Strict` e escopo `/api/v1/auth`. |
| `MAIL_ENABLED` | `0` obrigatório. O adaptador existente simula a entrega sem SMTP. |
| `RUN_DATABASE_INTEGRATION`, `INTEGRATION_DATABASE_NAME` | Execução padrão desativada. Alvo `seaf_gestao_hml_test`; o executor exige habilitação explícita. |
| `RUN_CHAT_REAL_HOMOLOGATION` | `0` obrigatório no serviço HML. |
| `SEAF_BOOTSTRAP_ADMIN_*` | Nome e e-mail fictícios e senha armazenada no arquivo local para o bootstrap autorizado. |

O arquivo `.env` está excluído pelo Git. Sua ACL do Windows foi restringida ao proprietário, Sistema e Administradores. Os anexos, imagens e arquivos de chat da HML usam respectivamente `.artifacts/hml-storage/attachments`, `images` e `chat-attachments`. O código recusa junções e links ao resolver esses caminhos. Os testes reais usam o armazenamento temporário existente do executor de integração.

## Volume S04 e scanner da HML

Anexos e imagens publicados pelo S04 usam a raiz privada `.artifacts/hml-storage/attachments`, com objetos em `s04/`. O guard exige que `.seaf-task-files-volume` corresponda a `TASK_FILE_VOLUME_ID` e valida caminho canônico, espaço e quotas. Na HML, `TASK_FILE_PHYSICAL_BYTES` é 1 GiB, a margem é 64 MiB e `TASK_FILE_LEGACY_BYTES` é zero para o volume inicialmente vazio. Cada processo de integração cria volume temporário próprio com marcador independente.

O executável ClamAV já instalado é usado com a base privada em `.artifacts/hml-clamav/db` por `CLAMAV_DB_PATH`. Em 3 de dezembro de 2026, FreshClam atualizou somente essa cópia da base diária da versão 28193 para 28200. O teste de um PNG sintético confirmou um arquivo examinado e zero detecções. O runtime segue exigindo veredito conclusivo, validação de MIME e publicação privada. O procedimento de atualização e o log estão em `.artifacts/hml-clamav/freshclam.conf` e `.artifacts/hml-clamav/freshclam.log`. [Documentação do ClamAV](https://docs.clamav.net/manual/Usage/SignatureManagement.html)

## Sessão dedicada no HeidiSQL

A sessão abaixo está pronta para uso. Crie-a como uma **nova** sessão e não altere nem substitua a sessão original já existente no HeidiSQL.

| Campo | Configuração |
| --- | --- |
| Nome | `FLUXO - HOMOLOGAÇÃO` |
| Tipo, host e porta | MariaDB/MySQL por TCP/IP, `127.0.0.1`, `3307` |
| Usuário para consulta cotidiana | `seaf_hml_app@127.0.0.1`, conta exclusiva com `SELECT, INSERT, UPDATE, DELETE` somente em `seaf_gestao_hml`. Na sessão de consulta, execute apenas `SELECT`. |
| Senha | Entregue pelo canal protegido; a credencial da aplicação está em `.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json`, arquivo ignorado pelo Git e com ACL restrita. Não grave a senha em documento versionado. |
| Schema inicial | `seaf_gestao_hml` |
| TLS | Na aba SSL, habilitar SSL/TLS com validação da cadeia. Usar como CA o PEM `.artifacts/hml-mariadb/tls-staging/ca.pem`. Manter o host como `127.0.0.1` para corresponder ao SAN IP e confirmar TLS 1.2 ou superior na sessão. |
| Schema de testes | Para consultar `seaf_gestao_hml_test`, criar uma segunda sessão com o usuário `seaf_hml_test@127.0.0.1` e a credencial de testes do mesmo canal protegido. Não reutilize a sessão do schema principal. |
| Administração autorizada | A conta administrativa dedicada da instância HML fica em `.artifacts/hml-mariadb/admin.json`, para operação administrativa aprovada. Não a use na sessão de consulta cotidiana. |

Passos:

1. Em HeidiSQL, escolha **Nova sessão** e informe o nome, o tipo, o host, a porta, o usuário e a senha.
2. Abra a aba **SSL** e aponte a CA para o arquivo indicado; mantenha a validação do certificado do servidor habilitada.
3. Teste a conexão e confirme no título ou em `SHOW STATUS LIKE 'Ssl_version'` que a sessão usa TLS 1.2 ou superior.
4. Selecione o schema `seaf_gestao_hml` e execute consultas `SELECT`. Não execute DDL, `DELETE`, `UPDATE` ou `INSERT` durante a homologação.
5. Para o schema de testes, repita o procedimento em uma sessão separada com a conta de testes.

A conta exclusivamente de leitura ainda não foi provisionada; por isso, a sessão usa a conta da aplicação com disciplina de somente leitura. Uma conta read-only exige autorização e provisionamento separados.

## Backup e restauração

Os schemas HML na instância dedicada já têm estrutura e dados fictícios; o principal contém 10 tarefas de demonstração e o de testes é usado pela integração. O diretório, opções, logs e credenciais administrativas e de parada ficam em `.artifacts/hml-mariadb/` sob ACL local. Antes de uma nova campanha com dados, aprovar com o DBA o cliente de backup e autenticação conforme S07. Identificar explicitamente schema e servidor atuais, manter o backup fora do Git e preservar junto dele o inventário de migrações e a versão do código. Incluir o armazenamento HML (`.artifacts/hml-storage/`) no backup quando houver anexos. Validar restauração e integridade em um destino HML descartável autorizado. Guardar o `.env` separadamente em armazenamento protegido. A restauração em bancos originais fica fora deste SDD.

## TLS para a migração proposta

As conexões correntes da HML usam a exceção de loopback da S07. Após autorização, a instância dedicada foi reiniciada com TLS. A leitura de `have_ssl` retornou `YES` e uma sonda do conector confirmou TLS 1.3, CA e SAN IP. O processo de migração usou `DB_TRANSPORT=tls` e `DB_TLS_CA_FILE`. O DDL foi liberado e executado pela alternativa B; os dois schemas têm 14/14 migrações. [Plano definitivo de migração](MIGRATION-APPROVAL-PLAN.md)

## Material TLS preparado

O certificado com SAN IP `127.0.0.1` e a CA candidata B estão em `.artifacts/hml-mariadb/tls-staging/alternativa-b/`. A cadeia e a correspondência da chave já passaram na verificação offline. A ativação e a prova em sessão real foram concluídas na 3307. [Operação TLS da alternativa B](ALTERNATIVA-B.md#ativação-e-prova-do-tls)
