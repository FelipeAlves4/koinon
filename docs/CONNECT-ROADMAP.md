# Koinon Connect — evolução sem custo adicional

## Estado atual
Fila demonstrativa segmentada por organização, congregação, nome e tipo de pessoa; seleção somente de pessoas não arquivadas com preferência de comunicação ativa; edição temporária de mensagens; cópia manual; registro explicitamente simulado no histórico existente. Não há envio real. A persistência local não constitui controle de segurança. A deduplicação por pessoa e texto é apenas demonstrativa, não uma chave de campanha definitiva.

## Piloto gratuito
Antes de aceitar dados reais, implementar autenticação, RLS, autorização no servidor, isolamento entre organizações, base legal adequada para dados sensíveis, registro de preferências por canal e finalidade, revogação, retenção e auditoria. Validar capacidade e termos de hospedagem gratuita. Usar links oficiais https://wa.me/ com telefone internacional validado e texto codificado, somente após ação individual do operador. A abertura não comprova envio. Registrar confirmação manual separada de abertura. Não abrir links para números fictícios. Não usar automação de navegador, bibliotecas não oficiais ou disparos em massa.

## Evolução
Criar modelos editáveis persistentes, campanhas com destinatários explícitos, tarefas de boas-vindas e lembretes internos, fila com estados pendente/aberto/confirmado manualmente/cancelado, deduplicação por campanha e destinatário e revalidação da autorização antes de cada contato. Não usar ausência como classificação espiritual. Depois de validação comercial, estudar API oficial da Meta, templates aprovados, webhooks, filas idempotentes, limites, opt-out e custos por categoria/mercado. Não prometer disparo automático gratuito.

## Verificação antes de merge
Executar npm ci, npm run lint, npm run typecheck, npm test, npm run build e npm run test:e2e. Verificar filtros, troca de organização, exclusão de pessoas sem autorização, atualização de texto, registro único da simulação, persistência após recarga, restauração de dados, ausência de navegação externa e responsividade mobile. Não aprovar produção com dados reais nesta fase.
