# S03 — Recuperação de acesso por canal institucional verificado

## Contrato

- `POST /api/v1/users/:id/password-reset` exige sessão de `ADMIN_MASTER`. O corpo aceita somente `{ "reason": "..." }`, com justificativa entre 5 e 1000 caracteres. Campos adicionais, inclusive senha ou destinatário, retornam `400`.
- A resposta `202` contém apenas `{ "data": { "status": "QUEUED" } }`. Ela confirma que o pedido entrou na fila. O pedido para a própria conta também limpa o cookie de refresh. Acesso sem permissão retorna `403`, usuário inexistente retorna `404` e conta inativa ou sem canal verificado retorna `409 RECOVERY_CHANNEL_UNAVAILABLE` antes de qualquer gravação.
- `POST /api/v1/auth/password/forgot` responde genericamente com `202`. A emissão exige uma conta ativa com canal verificado que corresponda ao endereço solicitado. `POST /api/v1/auth/password/reset` continua aceitando token e nova senha, responde `204` no sucesso, com novo login necessário. Token inválido, sem vínculo, vencido ou já utilizado retorna `400`.
- A inativação autorizada em `PATCH /api/v1/users/:id` continua sendo o fluxo existente para contenção por outro ADMIN MASTER, com revogação de sessões. A regra de auto-inativação continua bloqueada.

## Concorrência e entrega

O fluxo administrativo adquire o bloqueio por usuário da S02, incrementa a versão da conta, revoga sessões e recuperações anteriores, emite uma recuperação e inclui a outbox e a auditoria na mesma transação. O consumo usa o mesmo bloqueio, revalida token e canal e grava hash, invalidação e auditoria conjuntamente. Uma tentativa de login que tenha lido a versão anterior falha ao revalidá-la. Um novo login iniciado depois do pedido e antes da troca da senha ainda pode usar a senha vigente. Para conter comprometimento da senha vigente, use o fluxo autorizado de inativação conforme o procedimento institucional.

O worker consulta a validade e o vínculo de endereço antes de cada envio. SMTP ocorre fora da transação. A falha fica no mecanismo existente de retentativa da outbox, com erro genérico. Uma mensagem já em trânsito pode chegar depois de o token ser revogado. A validação no consumo recusa o token mesmo nesse caso. O worker pode reenviar uma instrução ainda válida se houver falha entre a aceitação SMTP e a gravação da entrega.

## Implantação, sujeita à autorização operacional

1. Validar primeiro em homologação isolada com conta institucional fictícia, duas sessões do titular e caixa SMTP de teste. Confirmar que a migração preserva contas existentes com campos de verificação nulos e que uma mudança do e-mail limpa os campos. O gatilho também atua em alterações por caminhos fora da aplicação.
2. Na janela aprovada, realizar backup, suspender o tráfego de recuperação **e parar os workers antigos**. Aplicar a migração com a conta de DDL autorizada. Gerar o Prisma Client do mesmo commit, publicar backend, worker e frontend da mesma versão e verificar o estado das migrações. A campanha de integração preexistente tem uma lista fixa de 11 migrações e precisa de um alvo e uma revisão próprios para incluir esta migração.
3. Confirmar separadamente a origem institucional das verificações. Tokens antigos sem vínculo são recusados. Contas existentes e novas ficam sem recuperação até o canal ser atestado. Não há backfill automático, nem interface ou API para o operador validar uma caixa.
4. Verificar pelo navegador a confirmação de encerramento de sessões, a ausência de senha no modal, a experiência do `409` e o novo login do titular. Com conexões MariaDB independentes, testar as duas ordens entre troca de senha e login/refresh, consumo simultâneo, rollback e alteração de endereço. Na caixa de teste, confirmar destinatário, supressão de reenvio já registrado e rejeição de links atrasados.
5. Em caso de rollback, manter a recuperação indisponível até uma versão corrigida autorizar o tráfego. Voltar para o código anterior com a rota e o worker ativos reabriria a redefinição administrativa direta e a recuperação por endereço não verificado.

## Decisões institucionais pendentes

- Definir a fonte confiável para vincular a identidade ao endereço exato, o responsável pelo ateste e pela revogação, e onde registrar as evidências. Em uma nova verificação, registrar uma nova data e hora, inclusive quando o endereço voltar a ser o mesmo.
- Aprovar o procedimento excepcional quando o titular perdeu acesso à caixa ou quando a conta ADMIN MASTER precisa de contenção por outro operador. Encaminhar ao responsável de identidade para confirmar a titularidade por canal institucional e reestabelecer um endereço verificado.
- Definir quem recebe alertas de falha definitiva de entrega e quem pode iniciar uma nova solicitação. Os destinatários reais, a chave de cifra e as credenciais SMTP seguem sob custódia institucional.
