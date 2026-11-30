# S06 — Cache de mídia privada

O backend aplica `Cache-Control: private, no-store` às rotas de imagens, à listagem da galeria por tarefa, às rotas de anexos de tarefa e às rotas de mensagens e anexos do chat. O cabeçalho é definido antes de CORS, autenticação e validação. As verificações de sessão, escopo, publicação e integridade continuam nos fluxos existentes, inclusive para imagens legadas de subtarefas.

A listagem JSON da galeria pode responder `304` pelo ETag do Express, depois da autorização, com a mesma política de cache. Os streams de imagens e anexos gerais continuam respondendo `200` a solicitações autorizadas com `Range` ou validadores. As rotas públicas seguem com suas políticas atuais.

As leituras privadas por meio do cliente autenticado usam `cache: 'no-store'`. A galeria vincula cada carga à sessão e à tarefa, cancela cargas obsoletas, revoga as URLs de objeto e limpa miniaturas e ampliação quando detecta perda de acesso. O download pede novamente o conteúdo ao backend e só cria a URL temporária após autorização. No histórico, a galeria esvazia a visualização ao sair da página e repete as leituras autorizadas após restauração por BFCache.

Uma requisição nova passa pela autorização do backend. Um cache HTTP previamente preenchido, uma imagem já exibida e um arquivo salvo pelo usuário têm ciclos de vida próprios. A política HTTP não apaga cópias já entregues. Uma galeria aberta em outro dispositivo reage à revogação quando o cliente detecta a perda da sessão ou do acesso. O S06 não define um prazo de remoção imediata para uma imagem já aberta.

## Homologação isolada

1. Use imagens sintéticas, uma tarefa, uma subtarefa legada e duas contas com acessos distintos. Pela origem e pelo proxy de homologação, confira `GET`, `HEAD`, `If-None-Match`, `If-Modified-Since` e `Range` na listagem e no conteúdo. Repita sem sessão, após perder escopo, para mídia pendente de inspeção e para um objeto indisponível. Confira que respostas condicionais só ocorrem após autorização e que toda resposta privada mantém `private, no-store`.
2. Deixe o cache HTTP do navegador habilitado. Abra e amplie imagens, faça logout, expire uma sessão e remova o acesso à tarefa. Em cada cenário, confira a limpeza assim que a perda for detectada. Tente baixar uma imagem após perder acesso e verifique que a nova consulta é recusada e nenhum arquivo é iniciado. Troque de conta no mesmo perfil do navegador e repita.
3. Com rede lenta, troque de tarefa e de sessão enquanto uma imagem está carregando. Navegue para fora e volte pelo histórico usando navegadores com BFCache. Verifique se a tela restaurada fica sem as imagens antigas até a revalidação e se um retorno autorizado volta a carregar as imagens. Confirme o download autorizado nos navegadores suportados.
4. No proxy e em qualquer CDN aplicável, confira que as respostas privadas preservam o cabeçalho e que leituras entre contas chegam à origem sem reaproveitar conteúdo. Verifique erros gerados na borda, configuração de reescrita de caminhos e a exposição direta do volume. Levante entradas de cache compartilhado que antecedam o S06 e valide a política dos assets públicos no mesmo ambiente.

Os testes locais usam Express com dependências simuladas e eventos de histórico em JSDOM. A captura real de página por BFCache, o cache HTTP do navegador, o download efetivo e a configuração da borda dependem da homologação.
