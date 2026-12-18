# Handoff: rotina semanal Flow -> Evolution

Esta entrega está em `codex/weekly-flow-main`, baseada na main atual (`9c2b51c`). A interface semanal foi incorporada ao FlowPanel refinado da main, sem restaurar o painel antigo do PR #46. O PR #47 foi revisado em um worktree separado; mudanças visuais conflitantes ficaram fora deste PR para manter a revisão da automação enxuta. A integração local do redesign permanece disponível em `codex/automation-main-integration`.

As três migrations semanais são novas e locais; não foi consultado o histórico de qualquer banco hospedado. A data `20261228120000` colidia com `20261228120000_commercial_courtesy_access.sql` da main. Por isso, sem alterar migration histórica, foram renumeradas para `20261229130000`, `20261229133000` e `20261229140000`, após `20261229120000_evolution_channel_pilot_gate.sql` e suas dependências Evolution.

## Fluxo implementado no código

Gestor salva nome, modelo, dia/horário de Brasília, até 20 pessoas e canal Evolution. O RPC valida gestor, organização, canal da mesma organização conectado e não pausado, piloto autorizado, modelo ativo e destinatários. A rotina guarda canal e identidade do criador. O cron chama `flow_prepare_weekly_due`; a função bloqueia a rotina, revalida organização/canal/piloto/modelo e usa `whatsapp_audience(..., 'canal')`, que aplica telefone, consentimento, opt-out e número repetido. Em uma transação, cria campanha em `whatsapp_campaigns` e mensagens em `communication_outbox` com provider `evolution`, `campaign_id` e chave SHA-256 de automação + ocorrência + pessoa. O pedido da campanha usa UUID determinístico. A repetição não reinsere a mensagem. O claim serializado `koinon_whatsapp.evolution_campaign_claim_serialized` e `channel_message_begin` existentes continuam as únicas portas do despacho; seus limites e revalidações permanecem intactos. Pausa e edição cancelam pendências e pausam/cancelam a campanha correspondente, incluindo a barreira de `channel_message_begin` para um claim em andamento.

A simulação manual do Flow não prepara rotinas semanais; elas só entram no job da ponte. O painel não oferece um botão de simulação manual para uma rotina semanal, evitando sugerir que esse caminho execute a rotina. Nenhuma fila, worker ou provedor foi criado. `KOINON_EVOLUTION_CAMPAIGNS_ENABLED`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED` e `WHATSAPP_OUTBOUND_ENABLED` continuam desligadas por padrão. Aniversários seguem fora do corte, pois não há data de nascimento no cadastro.

## Validação final no CI descartável

Workflow `50274143846` no commit `2c41a25` concluiu com sucesso na versão anterior à integração com a main: `quality`, `isolated-sql`, `infrastructure`, `Evolution 2.3.8 runtime compatibility` e `auth-stack-smoke`. A validação atualizada sobre main ainda depende da execução do CI da nova revisão.

- `npm ci`, testes frontend, typecheck, lint e build passaram no job `quality`.
- O teste SQL semanal passou no `auth-stack-smoke`: rotina pausada não cria mensagens; repetição mantém uma única linha para a ocorrência; claim serializado encontra a mensagem; consentimento revogado bloqueia o claim e impede nova ocorrência; canal desconectado e piloto desabilitado impedem enfileiramento; pausa junto do piloto desabilitado deixa o claim vazio.
- O teste assíncrono observou `pg_cron` criar a campanha e a outbox semanal. O worker Evolution existente consumiu a mensagem e o stub local recebeu exatamente uma requisição: `PASS real pg_cron tick -> weekly campaign/outbox -> existing worker -> fake Evolution exactly once`.
- O smoke também passou para a campanha Evolution existente. O stub CI agora retorna IDs distintos por chamada para permitir persistir ambos os resultados sem colisão.

A ponte scheduler -> campanha/outbox -> claim/worker Evolution foi comprovada no Supabase efêmero do CI para a versão anterior da feature, apenas com fixtures sintéticas e provedor falso. A prova precisa ser repetida na revisão atualizada sobre main. Nenhuma mensagem real saiu. As flags reais seguem desligadas por padrão e não foram alteradas. Não houve aplicação hospedada, alteração de VPS/produção, merge ou deploy. Aniversários seguem fora do escopo porque o cadastro não contém data de nascimento.

## Homologação somente com dados fictícios

1. Em banco Supabase local descartável, aplicar as migrations em ordem, sem conectar um worker real e com as três flags de envio desligadas.
2. Criar organização ativa, vínculo gestor e congregação sintéticos, como `auth_e2e_seed.sql` faz no CI. Não iniciar worker nem configurar credencial Evolution. O próprio teste cria o canal e o piloto fictícios dentro da transação.
3. Executar `psql -v ON_ERROR_STOP=1 "$DB_URL" -v org_a=<uuid> -v manager_a_user_id=<uuid> -v congregation_a=<uuid> -f supabase/tests/flow_weekly_routines_homologation.sql` contra **esse banco local**. A etapa `Validate weekly Flow campaign claim in disposable Supabase` em `auth-stack-smoke` contém a chamada exata para as fixtures do CI.
4. Conferir cada asserção SQL e o `ROLLBACK`. Se falhar, corrigir a causa e repetir apenas esse script em banco descartável. Ainda não há evidência de execução SQL nesta entrega.

Nenhuma migration foi aplicada em banco hospedado; VPS, produção, flags reais, envio real, merge e deploy não foram alterados.
