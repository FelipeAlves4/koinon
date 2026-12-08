# Roadmap de produto — evolução pós-MVP

## Princípios de priorização

- Escolher uma jornada valiosa para a igreja e concluí-la antes de ampliar catálogo.
- Tratar autorização, privacidade e operação como dependências de produto, não como uma fase final.
- Primeiro validar necessidade com igrejas; não há clientes reais e dados atuais são de teste.
- Descrever valor e estado honestamente: demonstrativo, preparado, habilitado e comprovadamente operacional são estados diferentes.
- Evitar assumir custo ou equipe: os prazos abaixo são fases e portas de decisão, não estimativas de calendário.

## Ranking inicial

| Prioridade | Capacidade | Valor | Esforço | Dependências/risco |
|---|---|---:|---:|---|
| P0 | Discovery com igrejas + modelo de operação | Muito alto | Médio | Necessário para validar público, problemas, linguagem e willingness-to-pay |
| P0 | Identidade, membership, tenant e papéis por capacidade | Muito alto | Alto | Segurança, schema/RLS e testes negativos; dados religiosos sensíveis |
| P0 | Percurso Pessoas/Visitante → cuidado → próxima ação | Muito alto | Médio/alto | Perfil, consentimento, responsáveis, histórico, permissões e dados consistentes |
| P0 | Onboarding guiado, importação e saúde de dados | Alto | Médio/alto | Tenant, dedupe, validação, rollback/import preview e suporte |
| P1 | Grupos/células, encontros, participantes e presença | Alto | Alto | Membership/papéis, agenda/evento, sincronização e modelo multi-campus |
| P1 | Agenda e eventos/check-in básico | Alto | Alto | Recursos/local/timezone, duplicidade, segurança infantil e dados offline |
| P1 | Voluntários e escalas | Alto | Alto | Agenda, disponibilidade, convites, recusas/substituições e comunicação consentida |
| P1 | Comunicação operacional consentida | Alto | Médio/alto | Provedor, opt-in/opt-out, templates aprovados, entrega, rate limits e custo |
| P1 | Jornadas configuráveis Care/Flow | Alto | Alto | 06A definiu Care como dono das instâncias; versões imutáveis, compatibilidade com Care 2.0, ações allowlist, histórico/idempotência e UI acessível pendentes em 06B/06C |
| P1 | Forms/QR de entrada em jornada | Alto | Alto | Próxima evolução: token não enumerável/revogável, rate limit, anti-spam, dedupe revisável, consentimento separado e RPC estreita; sem escrita anônima direta |
| P2 | Relatórios operacionais e exportação governada | Médio/alto | Médio | Definição de métricas, autorização, privacidade, volume e retenção |
| P2 | Famílias completas | Médio | Médio | Consentimento, responsáveis/crianças, relações e permissões de campo |
| P2 | Administração de plataforma e billing | Alto comercial | Alto | Modelo de suporte, billing/taxas, auditoria, suspensão e segregação |
| P3 | Financeiro/contabilidade e doações | Alto | Muito alto | Requisitos fiscais/contábeis, ledger, parceiro, reconciliação, antifraude e jurídico |
| P3 | IA aplicada a insights de operação | Incerto | Alto | Qualidade, finalidade, aprovação humana, proteção de dados, custo e métricas de benefício |
| P3 | Portal/app do membro | Alto alcance | Muito alto | Produto/suporte separado, identidade, notificações, publicações e mobile |

## Fases executáveis e portas de aceite

### Fase A — Discovery e framing (esta etapa documental)

**Entregas:** mapa de produto, benchmark e fluxos; agenda de pesquisa qualitativa com secretaria, pastor, líder de grupo e administrador; protótipo de baixa fidelidade para uma jornada prioritária; hipóteses de valor e onboarding.

**Aceite:** pelo menos 5–8 entrevistas exploratórias variadas (meta proposta, não realizadas); problema/jornada e termos testados; 3–5 hipóteses priorizadas com evidência e contraevidência; decisão documentada sobre segmento inicial e métrica de sucesso; revisão de privacidade.

**Dependências:** recrutamento com consentimento e plano de pesquisa; ambiente de dados fictícios. **Riscos:** viés de amostra, mistura de opinião com validação de pagamento, expor dados pastorais. **Testes:** roteiro, revisão de acessibilidade do protótipo, validação dos fluxos e teste de entendimento.

### Fase B — Base confiável do espaço operacional

**Escopo candidato:** terminar matriz de permissões por ação/campo; experiência de organização/congregação; cadastro e perfil de pessoa com consentimentos por finalidade; auditoria e erros explícitos; verificação automatizada de isolamento e acesso negado.

**Aceite:** matriz aprovada; cada read/write server action valida autorização no banco/RLS; testes entre tenants e papéis negados; nenhuma permissão inferida por `orgId` hidden; estados vazio/loading/falha/sucesso com recuperação; política de retenção/exclusão aprovada.

**Dependências:** decisões do discovery, esquema e policies versionadas localmente. **Riscos:** lockout, exposição de dado sensível, quebra de API. **Testes:** Vitest/RTL quando disponível, Pytest, testes SQL/RLS por papéis e tenants, E2E autenticado com fixture, verificação de segredos. Sem migrations remotas nesta proposta.

### Fase C — Jornada Visitante → Cuidado → Comunidade

**Escopo candidato:** registrar origem/primeira visita; estado e consentimento; atribuir responsável e data; histórico mínimo e próxima ação; concluir/reabrir; relatórios de passagem sem perfilamento invasivo. Conectar grupo apenas se a descoberta confirmar essa ponte.

**Aceite:** cenário ponta a ponta completo em fixture; responsável e data obrigatórios quando aplicável; idempotência/duplicidade definida; sem contato se consentimento ausente; auditoria de transição; boa experiência mobile/teclado; indicadores com período e definição.

**Dependências:** Fase B. **Riscos:** excesso de coleta pastoral, automatizar contato inadequado, indicador pressionar equipe. **Testes:** regra de domínio, autorização negativa, consentimento, duplicidade, timezone, mensagens não enviadas em ambiente de teste e acessibilidade manual.

### Fase D — Onboarding e importação

**Escopo candidato:** setup de organização/unidades; checklist por papel; importação CSV com preview, mapeamento e relatório de erros; deduplicação assistida; suporte de implantação; readiness operacional.

**Aceite:** importação atômica ou com rollback claro; preview não persiste; campos sensíveis minimizados; dedupe revisável; relatório baixável sem expor PII em logs; primeiro ciclo pode ser concluído por fixture.

**Dependências:** esquema canônico, políticas de dados, suporte. **Riscos:** import errado, duplicação de pessoas, upload de malware/segredos. **Testes:** arquivos malformados/limites, charset pt-BR, falha parcial, reexecução idempotente, antivírus se upload, privacidade e autorização.

### Fase E — Grupos, agenda, eventos e voluntariado

**Escopo candidato:** grupos/células e líderes; calendário e disponibilidade; eventos; presença/check-in; escalas com confirmação e substituição.

**Aceite:** permissões aplicadas por unidade/equipe; calendário consistente por fuso; check-in reversível e auditável; não duplicar presenças; fluxos móveis rápidos; nenhuma função de criança sem controles e procedimento de entrega ao responsável definidos.

**Dependências:** Fases B/C; descoberta para ordenação; requisitos de check-in e segurança infantil. **Riscos:** exposição de menores, conflitos e sincronização, conectividade no evento. **Testes:** concorrência de check-in, offline/retentativa se prometido, fuso/recorrência, papéis, teste de carga e dispositivos reais.

### Fase F — Comunicação e automação transacional

**Escopo candidato:** criar fila/envios rastreáveis por finalidade e preferência; pré-visualizar público; aprovação, agendamento, cancelamento; delivery/bounce/opt-out; limites e custo. Começar com canal escolhido por pesquisa.

**Aceite:** estados explícitos `draft → approved → queued → sent/delivered/failed/cancelled`; consentimento conferido no envio; idempotência/retry/DLQ; audit trail; bloqueio de envios de teste para canal real; métricas de custo e supressão.

**Dependências:** Fases B/C, fornecedor e contrato/legal. **Riscos:** spam, falha ou vazamento entre organizações, custo variável, reputação do domínio. **Testes:** provider mock/contract, webhooks replay, rate limit, opt-out, teste de falha, acessibilidade e conteúdo.

### Fase G — Relatórios, planos e decisões de expansão

**Escopo candidato:** relatórios operacionais úteis, exportação por autorização, administração e catálogo real de planos; financial/AI/member app somente após business case.

**Aceite:** definições e reconciliação amostral dos indicadores; exportação auditada/minimizada; papel administrativo separado de dados pastorais; unit economics e suporte; decisão “build/partner/defer” aprovada para cada domínio.

**Dependências:** dados confiáveis e discovery repetido. **Riscos:** relatório enviesado, uso indevido de métricas, escopo crescente. **Testes:** invariantes agregados, limites de acesso, performance real medida, exportação, retenção e teste comercial.

## Métricas de produto a instrumentar (hipóteses)

- Tempo e taxa de conclusão do onboarding, importação sem correção manual e usuários ativos por função.
- Visitantes com consentimento → primeira ação atribuída → acompanhamento concluído; definir coortes e período e não tratar contato como sucesso pastoral.
- Tarefas vencidas e distribuição de carga, com leitura contextual e sem gamificar cuidado.
- Adoção de grupos/eventos por responsável; falhas de check-in e tempo de atendimento.
- Entrega/opt-out/erro/custo por comunicação somente após integrar um canal.
- Retenção organizacional, suporte e capacidade de exportar dados, após pilotos consentidos.

Não estabelecer metas numéricas até haver linha de base e entrevistas. Métricas de fé, crescimento espiritual, “risco de afastamento” ou aconselhamento não devem ser inferidas por IA.

## AUTH-01B · Estado de integração

AUTH-01B.1 prepara o banco para UUID canônico com migrations e testes em stack descartável. AUTH-01B.2 (provisionamento/vínculo verificado) e AUTH-01B.3 (sessões Next/Flask/Connect) ainda são gates. Firebase operacional permanece desativado até AUTH-01C e homologação real. Ver [matriz de migração](../design/auth-01b-implementation.md).

## Decisões pendentes

Público inicial (igreja local, multisite, denominação); MVP comercial; prioridade de app/membro; escopo self-hosted versus SaaS; política de privacidade e retenção; desenho RBAC por campo; provedor de comunicação; modelo de cobrança; suporte/onboarding humano; se haverá integração de pagamentos; limites e finalidades de IA.

## Oportunidades de benchmark — 2026-12-08

O site público do Navidi posiciona trilhos de cuidado, tarefas distribuídas, histórico, comunicação e onboarding/importação como a mesma rotina. O QR citado é para conectar WhatsApp; não foi possível verificar QR de cadastro. Planning Center documenta passos humanos, responsáveis, instruções, prazos, histórico e entrada por listas/form. HubSpot e Attio documentam gatilhos, esperas/condições, publicação e inspeção de falhas. Isso reforça priorizar a trilha linear explicável, estado da pessoa e próxima tarefa, modelos revisáveis e observabilidade antes de ramificações/canvas. É evidência pública de produto, não validação de mercado nem comprovação de segurança; fontes e limitações estão em [Product Evolution 06A](../design/product-evolution-06-implementation.md).
