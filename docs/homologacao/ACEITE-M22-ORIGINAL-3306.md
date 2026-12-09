# Aceite S07 M22-ORIGINAL-3306-20261209

**Estado em 09/12/2026** — aprovado por Nathan e executado no banco funcional. Nathan, DBA e desenvolvedor, respondeu pela decisão DBA e pela operação. Janela autorizada de `2026-12-09T13:00:36.5618755Z` a `2026-12-09T21:00:36.5618755Z`. O aceite e os logs locais permanecem no diretório protegido de evidências.

## Destino e escopo

- Projeto C:\Projetos\Fluxo, branch feature/kanban-refactor. Integração do checkpoint homologado 5ff9692a35b55c7a10b28d30ad378ac082de87c2. Referência de recuperação backup/pre-m22-original-20261209 em e4a990351b23a2a69d7749bdc9ec2d96df70a56a.
- Exclusivamente seaf_gestao_functional em 127.0.0.1:3306, ID 1, datadir C:\xampp\mysql\data\, MariaDB 10.11.16. TLS 1.3 com validação de CA e identidade IP e cifra TLS_AES_256_GCM_SHA384.
- Migração 20261207150000_universal_diligence_rule_sets. Nove instruções SQL homologadas criam duas tabelas, adicionam o vínculo opcional aos ciclos e às diligências, alteram o índice de unicidade para ciclo/ordinal e inserem os passos de 7/5/3 dias úteis com máximo de três diligências por ciclo. As 21 migrações anteriores mantêm seus arquivos, checksums e registros.

| Evidência | SHA-256 |
| --- | --- |
| SQL homologado | b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0 |
| Manifesto homologado | ff0f2e45a03181f1ef01af96b5360cf7a8787f2523f7d8274ade2b7e3799057b |
| Manifesto dos 21 checksums originais | 645d7bfc8d6c652b700c903bd2a119d6fd9724892dbbc070398d65ec017feedd |
| Executor M22-ORIGINAL-3306-1.0.0 | dedad533f37689d57c52f64e9565b0b110ba01a0d11ca5162bd9dd899854e299 |
| Dependências locais do executor, conforme o plano | 7c00bb6802cd40f002ac947c22bb5f6dde8421f3bfb3569c92f755740e0b608a |
| CA local | 1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44 |
| Cada um dos dois dumps | 34a81bd0e4b52480697424171a8dcac02199bfb6fb2ee0c9836cfad1810c68da |
| Projeção dos dados preexistentes (19.232 registros, 60 tabelas) | 43823b87f1e5d6b019438cdb1a3a694d4e1fe08324c934dc0dc4a2e8d78ae6bb |

## Evidências de 09/12/2026

Dois dumps oficiais, de 8.192.439 bytes cada, foram feitos com banco quiescente e TLS estrito. Ambos incluem os 38 triggers e o histórico Prisma. Os arquivos seaf_gestao_functional-1.sql e seaf_gestao_functional-2.sql, a configuração preservada, a cópia verificada do volume privado e os logs estão no diretório local protegido C:\Projetos\Fluxo-Backups-3306\m22-original-20261209-124337. A cópia do volume preservou oito arquivos e 11.736.638 bytes. Configurações, certificados e armazenamento do checkout original permanecem em seus locais.

| Medição | Original e restauração antes da M22 | Ensaio depois da M22 |
| --- | ---: | ---: |
| Migrações concluídas, verificadas por checksum | 21 | 22 |
| Tabelas | 60 | 62 |
| Chaves estrangeiras | 119 | 122 |
| Constraints | 279 | 286 |
| Índices | 236 | 243 |
| Triggers | 38 | 38 |
| Referências órfãs | 0 | 0 |
| Dados preexistentes | 19.232 registros | Mesma projeção e SHA-256 |

A restauração e a M22 foram executadas numa instância isolada, 127.0.0.1:3312, ID 331200, datadir novo e TLS estrito. A assinatura estrutural mudou de 64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b para cfe1a6ac05d1fd977b0d592741b08c6dd5e8a1b968a4f624b5a93f515f07e118, conforme HML. A assinatura dos 38 triggers permaneceu 105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce. A prova transacional de auditoria no ensaio aceitou INSERT, rejeitou UPDATE e DELETE com SQLSTATE 45000 e confirmou o rollback com os 2.566 registros preexistentes preservados. A conta DDL do ensaio teve os grants revogados e o bloqueio provado pelo erro 4151. A instância de ensaio foi desligada.

Prisma 7.10.1 Validate e Generate, 711 testes offline de backend, 263 de frontend, build e git diff --check passaram. ESLint com zero erros e sete avisos. Node.js 26.13.0, npm 11.20.0 e ClamAV 1.5.5 confirmados. A varredura ClamAV de um arquivo local de prova retornou OK. API 3010 e frontend 5173 permaneceram parados. A configuração do inicializador preserva MAIL_ENABLED=0.

## Sete anexos históricos e volume funcional

O dump do principal HML identifica sete registros publicados. Os sete objetos estavam no volume HML desta máquina e foram copiados para anexos-historicos-hml sob o backup protegido, com tamanho e SHA-256 verificados individualmente. O manifesto local registra as chaves, hashes e caminhos. Nenhuma das sete chaves consta entre os registros publicados da base funcional. Cinco objetos têm conteúdo com SHA-256 também encontrado na origem funcional, sem vínculo direto por chave, por isso as cópias recuperadas ficaram no diretório protegido. No volume funcional, 35 anexos ativos têm registro publicado: três objetos passaram pela verificação de volume, tamanho e hash e 32 não estavam no caminho esperado. A busca em volumes e artefatos locais não encontrou substitutos válidos nas chaves desses 32. Também há 101 registros publicados sem vínculo com anexo ativo e sem objeto no volume configurado. Registros e objetos existentes foram preservados. Visualização e download por perfil aguardam a campanha no sistema atualizado.

## Procedimento aprovado

1. Registrar decisão DBA e operação para o identificador acima. Gerar a janela efetiva em UTC, de até oito horas. Confirmar API e frontend parados, ausência de sessões/transações no schema além da manutenção e voltar a diagnosticar a identidade, hashes, 21 checksums e digest dos dados. Se a origem mudou, obter novamente duas cópias quiescentes e requalificar a evidência vinculada ao aceite.
2. Provisionar temporariamente seaf_m22_original_ddl@127.0.0.1 com REQUIRE SSL, sem privilégios globais, papéis ou GRANT OPTION. Usar os seis grants exatos do modo Planejar do executor. A conta deve enxergar somente o schema autorizado e schemas de metadados permitidos. Verificar o isolamento e registrar o procedimento antes do DDL.
3. Gravar o aceite operacional em arquivo protegido com status aprovado, identidade, início/término UTC, identificador, DBA, operação, evidência de quiescência, recuperação e revogação, os seis hashes do plano, dois caminhos de backup, hash de cada cópia e digest dos dados. Executar o modo Aplicar original com o aceite explícito. Fornecer a credencial da conta temporária por JSON no stdin; manter segredo fora do Git, comando, logs e aceite. O executor valida identidade, TLS, grants, 21 migrações, estrutura e digest, adquire lock de migração e registra as nove etapas.
4. Reconfirmar a estrutura, a preservação dos dados preexistentes, zero órfãos e as 22 migrações. Revogar os privilégios e aplicar ACCOUNT LOCK mesmo em caso de falha. Confirmar ausência dos grants e acesso recusado com erro 4151. Refazer a prova transacional de auditoria e guardar os resultados.
5. Se houver erro de DDL, manter a aplicação parada e impedir nova tentativa automática. DDL MariaDB pode confirmar parcialmente. Preservar o log e o histórico Prisma, identificar a última etapa e usar a cópia previamente restaurada para qualificar o plano de recuperação antes de qualquer intervenção no original.
6. Executar as 14 suítes conectadas num banco de teste isolado atualizado, executar a campanha offline, conferir TLS e ClamAV, e iniciar a API 3010 e o frontend 5173 com MAIL_ENABLED=0 depois da compatibilidade do schema. Validar no Chrome os quatro perfis, diligências, Kanban, formulários, links, anexos e notificações. Registrar capturas e resultados reais na documentação de entrega.

As cinco divergências normativas do catálogo de prazos e o procedimento excepcional de aplicação retroativa continuam pendentes de decisão institucional. O desenvolvimento preserva o comportamento aprovado e a restrição de publicação normativa.

## Execução no banco funcional

O pré-voo confirmou a identidade original, TLS 1.3, os hashes do plano, 21 migrações, 38 triggers, zero órfãos, 19.232 registros com o digest aceito e dois dumps íntegros. As portas da aplicação estavam paradas e o schema estava sem outras sessões ou transações. O executor qualificado aplicou as nove instruções com a conta temporária dedicada.

O executor iniciou às `13:01:37.185 UTC` e verificou o estado final às `13:01:37.931 UTC`. O banco funcional chegou a 22 migrações, 62 tabelas, 122 FKs, 286 constraints, 243 índices, 38 triggers e zero referências órfãs. A assinatura estrutural final correspondeu à homologação. A projeção das colunas preexistentes, incluindo histórico, vínculos administrativos e diligências, preservou o SHA-256 registrado acima. O executor confirmou a configuração padrão com limite de três e passos de 7, 5 e 3 dias úteis.

Os privilégios temporários foram revogados e o acesso foi recusado com erro MariaDB 4151. Com a conta de aplicação, a prova de auditoria aceitou uma inserção transacional, rejeitou UPDATE e DELETE com SQLSTATE 45000 e reverteu a inserção. A leitura posterior confirmou os mesmos 2.566 eventos e a mesma assinatura. API 3010 e frontend 5173 foram iniciados pelo inicializador original. As rotas de saúde, prontidão e login responderam HTTP 200 com o envio de e-mail desativado.

Os 32 registros ativos sem objeto no volume original compartilham um conteúdo de 68 bytes e um único SHA-256. A busca leu por chave e por tamanho/hash em 2.369 arquivos de volumes, artefatos, backups e transferências. Confirmou sete marcadores de volume, dois com o identificador original, contando o backup recém-criado. Há cópias de bytes idênticos em pastas HML e de backup, com outras chaves. A busca em 19 ZIPs e por chaves em três arquivos TAR também não encontrou os objetos identificados pelos registros originais. A equivalência de conteúdo não comprova o vínculo original. Os 32 registros, os sete objetos HML e todos os vínculos permanecem preservados. Os três objetos válidos responderam HTTP 401 a requisições anônimas no serviço original.

### Revalidação de encerramento

O banco funcional conservou 22 migrações com checksums íntegros, 62 tabelas, 122 chaves estrangeiras, zero órfãos e o mesmo digest dos 38 triggers, incluindo os bloqueios de UPDATE e DELETE por SQLSTATE 45000. A conferência da 3306 ficou restrita a um snapshot somente leitura, com TLS 1.3, e confirmou o bloqueio da conta DDL e zero grants residuais. A comparação da projeção pré-M22 confirmou as tabelas de tarefas, vínculos, diligências, anexos e auditoria. As diferenças ficaram em entregas de e-mail, notificações e fila de eventos durante a operação com SMTP desativado. Ver `encerramento-integridade.json` no diretório protegido.
