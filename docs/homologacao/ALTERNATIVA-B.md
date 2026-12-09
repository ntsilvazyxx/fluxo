# Nova rotina de DDL para a alternativa B

**Status:** padrão técnico escolhido para a HML, condicionado às aprovações da S07. Implementação e testes offline concluídos. O aceite conjunto e a evidência de TLS real na 3307 estão registrados. A liberação do DDL depende da referência homologada de estrutura, triggers, grants e recuperação. O executor 1.0.0 da alternativa A permanece disponível com seus controles originais.

## Reutilização do procedimento homologado

**Orientação local para aprovação.** Esta minuta fica pronta para avaliação pela autoridade competente da política. Ela documenta a reutilização no escopo HML, sem alterar o texto vigente da S07 nem conceder autorização de execução.

> Um procedimento de DDL local previamente homologado pode ser reutilizado quando a aprovação conjunta do DBA e da operação segue vigente e cobre a execução pretendida. O registro deve vincular a rotina aprovada, a CA e as evidências TLS, a identidade da instância, os schemas, as contas e os privilégios, o manifesto da execução e o plano de recuperação. Para cada lote, o operador registra o histórico real e o resultado das verificações. O banco de teste precede o aceite e a execução no banco principal.

| Situação | Tratamento |
| --- | --- |
| Execução já abrangida pelo registro vigente | Reutilizar a homologação técnica quando a rotina e seu hash, a CA, o transporte, a instância `127.0.0.1:3307` com ID `330700`, os schemas, as contas, os grants e o procedimento de recuperação coincidem com o escopo aprovado. Conferir o manifesto e o estado inicial exigido pela rotina na janela autorizada. |
| Novo lote de SQL, com o mesmo procedimento | Reaproveitar as evidências de transporte e isolamento ainda aplicáveis. O DBA e a operação revisam e autorizam o manifesto, os hashes, a ordem, os privilégios necessários, a referência estrutural e a recuperação do novo lote antes de executá-lo. SQL novo não herda aprovação de um manifesto anterior. |
| Vigência encerrada, certificado ou CA alterados, mudança de rotina, identidade, permissões ou recuperação | Renovar a autorização operacional se mudou apenas a janela. Para mudança técnica, reavaliar os controles afetados e homologar novamente o que deixou de estar coberto. Em qualquer caso de divergência, suspender a execução até registrar a decisão. |
| Histórico parcial ou inesperado | Interromper e seguir a recuperação aprovada pelo DBA. Uma aprovação vigente não autoriza reaplicar um lote parcialmente executado. |

A B-1.0.0 atual está vinculada aos 14 arquivos e às 198 instruções do SDD-HML-00. Ela recusa execução com histórico já existente. O que se reutiliza em futuras migrações é o **procedimento homologado e as evidências ainda válidas**. Executar um novo lote sobre um banco já migrado exige confirmar a compatibilidade do mecanismo de aplicação e obter o aceite correspondente. A minuta não amplia o escopo da B-1.0.0, do loopback ou do Prisma CLI. [S07 vigente](../MARIADB-TLS-S07.md)

## Planejamento

A rotina B usa MariaDB Connector/Node.js 3.5.4. Reutiliza o manifesto, a segmentação dos arquivos, o transporte protegido da S07, os guards de destino e grants, o lock e a comparação de histórico e estrutura. A opção B mantém um registro conjunto verificado pelo operador no sistema oficial de aprovação. A rotina confere o escopo e os hashes desse registro local. A autenticidade dos aceites é verificada no sistema oficial pelo operador antes de depositar o arquivo, sem assinatura Ed25519 embutida na rotina.

```powershell
Set-Location C:\Projetos\Fluxo-HML
node scripts/hml-migration-local.mjs --mode Planejar --database seaf_gestao_hml_test
node --test backend/test/security/hml-migration-local.test.mjs
```

O plano fornece os hashes da rotina e do manifesto, o destino e as 198 instruções dos 14 arquivos em ordem. O [registro conjunto](REGISTRO-APROVACAO-B.md) usa exatamente esses dados. A operação começa apenas após conferir o registro e o material TLS.

## Ativação e prova do TLS

A CA local B e o certificado do servidor foram preparados em `.artifacts/hml-mariadb/tls-staging/alternativa-b/`, fora do Git. O certificado foi emitido com SAN IP `127.0.0.1` a partir do CSR existente. A validação offline da cadeia e da identidade passou. A chave da CA está sob ACL restrita. O trust store do Windows permanece fora da instalação.

Após autorização, conferir validade, cadeia, SAN, correspondência do certificado com `tls-staging/server.key` e SHA-256 do PEM. Instalar somente `ca.pem` e `server.pem` da subpasta B nos caminhos correspondentes da pasta-pai `tls-staging`. Fazer cópia recuperável da configuração dedicada e inserir somente as quatro diretivas de `mariadb-tls.pending.ini` antes de `[client]` no `my.ini` da instância HML. Usar a janela aprovada para parar e reiniciar apenas a `3307`:

```powershell
.\scripts\Stop-Hml.ps1 -DatabaseOnly
.\scripts\Start-Hml.ps1 -DatabaseOnly
.\scripts\Get-HmlHealth.ps1 -DatabaseOnly
```

O health de banco verifica as contas da aplicação e a identidade da instância. A prova de TLS para DDL é feita separadamente com o conector protegido, TLS 1.2/1.3 e a conta temporária que exige `REQUIRE SSL`. A homologação deve registrar cifra, versão negociada, e as recusas de CA inválida, SAN divergente e transporte sem TLS. Confirmar os grants efetivos e o banco selecionado antes de executar o lote. Qualquer divergência exige parada.

## Ordem de execução e aceite do teste

O operador obtém pelo cofre aprovado uma linha JSON contendo a senha da conta temporária. Nos exemplos, `$credencialSegura` representa essa saída já obtida do cofre. Evitar registrá-la em histórico, console, argumentos ou arquivo versionado. Usar a conta correspondente a cada banco.

```powershell
$credencialSegura | node scripts/hml-migration-local.mjs --mode Diagnosticar --database seaf_gestao_hml_test
$credencialSegura | node scripts/hml-migration-local.mjs --mode Aplicar --database seaf_gestao_hml_test
$credencialSegura | node scripts/hml-migration-local.mjs --mode Verificar --database seaf_gestao_hml_test
```

Cada comando deve terminar com código zero antes do seguinte. A rotina mantém o lock durante o lote, confere a sessão antes de cada arquivo, audita início e êxito de cada instrução e só conclui a entrada do histórico após sua execução. A última entrada aguarda a conferência da estrutura e dos triggers contra os hashes aprovados.

Com a verificação do teste concluída, instalar a assinatura estrutural aprovada em `.artifacts/hml-structure.sha256` e executar a integração real. Salvar a saída em UTF-8 em `.artifacts/hml-mariadb/logs/alternativa-b-integracao.log`. Confirmar código de saída zero. O arquivo de verificação produzido pela rotina é `.artifacts/hml-mariadb/logs/alternativa-b-teste-validado.json`.

```powershell
$env:RUN_DATABASE_INTEGRATION = '1'
npm.cmd run test:integration 2>&1 | Out-File -Encoding utf8 .artifacts/hml-mariadb/logs/alternativa-b-integracao.log
$resultado = $LASTEXITCODE
Remove-Item Env:RUN_DATABASE_INTEGRATION
if ($resultado -ne 0) { throw 'Integração HML falhou. Banco principal permanece bloqueado.' }
Get-FileHash -Algorithm SHA256 .artifacts/hml-mariadb/logs/alternativa-b-teste-validado.json,.artifacts/hml-mariadb/logs/alternativa-b-integracao.log
```

Registrar o aceite do teste na seção `testAcceptance` do mesmo registro conjunto. Repetir `Diagnosticar`, `Aplicar` e `Verificar` para `seaf_gestao_hml`, com a conta dedicada a esse banco. O DBA revoga grants temporários, bloqueia o login do definidor e valida novamente os triggers com as contas de runtime. Só então seguir para [seed, bootstrap e testes reais](INTEGRATION-PLAN.md).

## Falha e recuperação

A rotina interrompe no primeiro erro. DDL pode ter commit implícito. Conservar o log JSONL em `.artifacts/hml-mariadb/logs/` e a entrada incompleta do histórico. O DBA compara as instruções confirmadas, a estrutura observada e a referência de recuperação. O procedimento de recuperação deve ter sido ensaiado em destino descartável e aprovado antes da janela. Reaplicação automática, alteração do histórico para ocultar falhas e reset ficam fora da rotina. [Plano de recuperação](MIGRATION-APPROVAL-PLAN.md#inventário-execução-recuperação-e-aceite)
