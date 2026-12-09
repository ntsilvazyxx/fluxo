# Executor de migrações HML

Versão 1.0.0. O executor usa MariaDB Connector/Node.js 3.5.4 do lockfile e as opções de transporte da S07. Ele verifica os 14 hashes antes de ler credenciais, preserva os corpos dos triggers e aceita somente os dois schemas HML da instância 3307.

## Operação offline

```powershell
Set-Location C:\Projetos\Fluxo-HML
.\scripts\Invoke-HmlMigration.ps1 -Modo Diagnostico -Banco seaf_gestao_hml_test
.\scripts\Invoke-HmlMigration.ps1 -Modo Planejar -Banco seaf_gestao_hml
node --test backend/test/security/hml-migration.test.mjs
```

O diagnóstico offline e o planejamento exibem versão, alvo, SHA-256 do executor e do manifesto, ordem, checksums e contagem de instruções. O manifesto contém 14 arquivos e 198 instruções. Os hashes cobrem os bytes armazenados. O executor calcula sua própria assinatura a partir da implementação, dependências críticas, confiança pública, lockfile e manifesto.

Os testes usaram um endpoint TLS efêmero de loopback para verificar CA, vencimento, SAN e TLS estrito, além de conexões simuladas para validar identidade MariaDB, ausência de TLS na sessão, grants, lock, falha de execução e histórico. As chaves das fixtures são geradas localmente e descartadas após o teste. A negociação TLS com o MariaDB dedicado e o ensaio real de DDL continuam condicionados à aprovação.

## TLS preparado

A área ignorada `.artifacts/hml-mariadb/tls-staging/` contém o CSR com SAN IP `127.0.0.1`, a chave local com ACL restrita e o fragmento `mariadb-tls.pending.ini`. A assinatura do CSR e o SAN foram conferidos. O registro do DBA deve fornecer a cadeia de CA e o certificado assinado para `ca.pem` e `server.pem`. A ativação proposta insere somente as quatro diretivas TLS do fragmento na seção `[mysqld]` da configuração HML. O supervisor reconhece apenas esses caminhos e protocolos. A configuração ativa e o PID existente permanecem em uso.

Após autorização, conferir cadeia, vigência, SAN e correspondência entre chave e certificado. Registrar a janela. Reiniciar apenas a instância HML, verificar o listener 3307 e comprovar TLS no cliente protegido. Os logins de DDL exigem `REQUIRE SSL`. A exceção S07 de loopback permanece para as contas de aplicação e de parada. [Plano definitivo](MIGRATION-APPROVAL-PLAN.md)

## Operações com conexão

`Diagnostico -Online`, `Executar` e `Verificar` exigem o envelope formal correspondente. O operador entrega uma única linha JSON com o campo `password` pela entrada padrão, a partir do canal de segredos aprovado. O argumento `-Aprovacao` contém apenas o caminho do envelope. A saída e a auditoria omitem a credencial, o SQL e as mensagens brutas do driver.

Depois da validação das duas assinaturas, o executor verifica CA, SAN, porta, bind, datadir, versão, ID de instância, conta, cifra e versão TLS e confronta os grants efetivos com a lista assinada. Um lock consultivo único por instância impede dois executores HML. O schema principal exige o hash de um aceite de testes já emitido e registrado. A estrutura e os triggers são comparados com a referência aprovada do ensaio.

O log JSONL registra cada instrução iniciada e confirmada, além do horário, instância, banco, chamado, hashes e resultado. Uma falha interrompe imediatamente o lote. A migração que falhou permanece sem conclusão no histórico, e qualquer nova execução rejeita histórico existente. O DBA deve reconciliar a operação com a trilha e autorizar a recuperação em uma decisão separada. [Registro de aprovação](REGISTRO-APROVACAO.md)
