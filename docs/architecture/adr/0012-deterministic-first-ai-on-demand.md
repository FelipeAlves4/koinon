# ADR 0012 — Deterministic First, AI on Demand

Status: **aceito** · 2026-12-05

## Contexto

O Connect já possui regras transacionais e um AI Gateway opcional. Usar o modelo para decidir toda ação aumentaria latência e custo e transferiria decisões de negócio a um provedor substituível.

## Decisão

O Flask orquestra e autoriza; regras de negócio, identidade, escopo da organização e execução de ferramentas permanecem no servidor. A seleção inicial entre um caminho determinístico e o gateway pode ser feita por regras e estado verificados, sem chamada prévia ao LLM. A ordem de preferência é:

1. Regras de negócio determinísticas.
2. Templates aprovados e variáveis dinâmicas verificadas.
3. Consultas estruturadas ao banco, sempre sob JWT e RLS.
4. Estado e contexto limitado da conversa.
5. Cache quando a autorização, atualização e isolamento permitirem.
6. AI Gateway apenas para interpretação, geração ou raciocínio necessários.
7. Encaminhamento de casos sensíveis ou de julgamento humano a responsáveis autorizados.

O Gemini é um adaptador substituível do contrato LLM, não controla regras ou permissões. RabbitMQ e Celery atendem processamento assíncrono; Redis apoia cache, estado temporário e limites; Supabase mantém dados persistentes. Nenhum desses componentes substitui a autorização transacional.

## Aplicação incremental

A Fase 03B mantém o Connect determinístico existente e usa o gateway somente nas consultas de leitura elegíveis atrás de feature flag. Esta ADR não cria um novo motor de automações. A Fase 04 e a integração WhatsApp poderão ampliar o roteamento, com testes de equivalência e autorização.

Na evolução da telemetria, distinguir eventos processados, automações determinísticas, mensagens resolvidas sem IA, acionamentos e motivos do gateway, tokens, encaminhamentos humanos e estimativa de custo. Campos não observados não serão inferidos nem preenchidos artificialmente.

## Consequências

O caminho determinístico continua disponível sem o provedor. Novas intenções exigem critério explícito de roteamento, avaliação de segurança e testes de regressão. A qualidade de uma resposta do modelo não autoriza escrita nem acesso a outro tenant.
