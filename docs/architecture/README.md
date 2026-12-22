# Koinon V2 — Arquitetura da fase 01

## Módulo financeiro em desenvolvimento

FIN-B acrescenta RPCs de operações no Supabase, consultas agregadas com valores serializados como texto, histórico paginado e exportação auditada. A regra de centavos e o CSV ficam em `src/lib/finance.ts`; o Next.js valida sessão, organização e papel em `src/lib/finance-server.ts` antes de chamar as RPCs. Correção anula o registro original e cria o substituto em uma transação, mantendo eventos imutáveis. O caminho de leitura de membros continua limitado à projeção de Pix.

FIN-C expõe `/area/financeiro` e as seções de lançamentos, categorias, configurações Pix e acessos. A página exige papel financeiro ativo para ler dados; gestor sem papel só pode solicitar a primeira ativação enquanto a organização ainda não ativou o módulo. Server Actions revalidam o papel e invocam RPCs transacionais; o endpoint POST de CSV verifica origem e papel e devolve resposta sem cache. Valores são convertidos de string para centavos `bigint`, sem ponto flutuante. O resultado do período é rotulado como resultado de lançamentos, nunca saldo bancário.

FIN-D expõe `/comunidade/contribuicoes` com o nome da igreja, chave Pix publicada, botão de cópia e instruções. A rota obtém contexto de membro antes de chamar `member_contribution_info`; não consulta tabelas financeiras internas. A navegação preserva a igreja selecionada. A chave desaparece da projeção quando o administrador financeiro retira a publicação.

FIN-E acrescenta fluxo Playwright autenticado com usuários e organizações sintéticas: ativação, lançamento, publicação e retirada de Pix, cópia, reflow de 320 a 1280 px e tentativas de acesso cruzado/membro. Os testes SQL de FIN-A e FIN-B continuam cobrindo RLS, permissões, auditoria, centavos e correções em banco descartável.
Para a gestão de permissões, `finance_access_candidates` fornece somente ao administrador financeiro os vínculos ativos e seus e-mails, conferindo o papel novamente no banco; a consulta direta a `organization_memberships` só mostra o próprio vínculo pela RLS existente.
`finance_contributor_options` permite ao administrador e ao tesoureiro buscar uma pessoa ativa para identificar opcionalmente uma receita, sempre dentro da igreja e com limite de resultados. Esse acesso não habilita relatório ou exportação nominal para o tesoureiro. A coluna `contributor_person_id` não tem `SELECT` direto para `authenticated`; nomes no histórico e CSV só passam pelas RPCs com suas regras de papel e auditoria.

O MVP aprovado está especificado em [financial-module-mvp.md](../product/financial-module-mvp.md). A migration `20261230190000_finance_core.sql` cria armazenamento financeiro por organização, concessões separadas de `organization_memberships`, RLS e projeção de Pix somente para membro autorizado. Um gestor ativo realiza a primeira ativação transacional; outros gestores não recebem acesso implícito. Escritas futuras passam por RPCs auditadas usando a identidade canônica. Os dados financeiros internos ficam fora das rotas e políticas do membro. A recuperação excepcional exige segundo gestor independente ou duas aprovações independentes de suporte, sem acesso da plataforma a lançamentos. Nenhum fluxo financeiro usa WhatsApp, Flask, worker ou banco de produção nesta etapa.

Para as decisões atuais de orquestração de IA, consulte [ADR 0012](adr/0012-deterministic-first-ai-on-demand.md): regras e consultas determinísticas precedem o AI Gateway, que é acionado somente quando necessário. O provedor LLM permanece substituível.

Status geral: **implementado para desenvolvimento local**. A migração das regras de negócio é progressiva: People, Care, Connect, administração, modelos de mensagem, RLS e autenticação Supabase permanecem no frontend/Next.js nesta fase.

## C4 — nível 1: contexto

```mermaid
C4Context
  title Contexto do Koinon
  Person(team, "Equipe da igreja", "Usa People, Care, Connect e comunicação")
  System(koinon, "Koinon", "Plataforma de gestão e comunicação")
  System_Ext(supabase, "Supabase", "Auth, PostgreSQL e RLS existentes")
  System_Ext(meta, "Meta Cloud API", "Canal WhatsApp oficial existente")
  System_Ext(gemini, "Provedor LLM", "Gemini, opcional")
  Rel(team, koinon, "Usa")
  Rel(koinon, supabase, "Autenticação e dados multi-tenant")
  Rel(koinon, meta, "Integração existente controlada")
  Rel(koinon, gemini, "IA futura, por gateway")
```

## C4 — nível 2: containers

```mermaid
flowchart LR
  user[Equipe] --> next[Next.js: UI e BFF]
  next --> supabase[Supabase: Auth/PostgreSQL/RLS]
  next --> flask[Flask API]
  next -->|JWT do usuário| flask
  flask --> redis[Redis: cache temporário]
  flask --> rabbit[RabbitMQ: filas]
  worker[Celery Worker] --> rabbit
  worker --> redis
  flask -. adaptador opcional .-> llm[Gemini ou outro LLM]
  next --> meta[Meta Cloud API existente]
```

Redis e RabbitMQ ficam somente na rede Docker interna. A API é publicada somente em `127.0.0.1:8000` no Compose de desenvolvimento.

## C4 — nível 3: Flask API

```mermaid
flowchart TB
  routes[Presentation: health e api/v1] --> application[Application services]
  application --> domain[Domain: contratos LLM]
  application --> ports[Portas/Protocolos]
  ports --> cache[Infrastructure: Redis cache]
  ports --> mq[Infrastructure: RabbitMQ/Celery]
  ports --> llm[Infrastructure: Gemini/Mock]
  shared[Shared: correlação, logs e erros] --> routes
```

## Sequência: status através do BFF

```mermaid
sequenceDiagram
  participant Browser
  participant BFF as Next.js BFF
  participant API as Flask API
  Browser->>BFF: GET /api/v1/status (X-Request-ID opcional)
  BFF->>BFF: gera/preserva request ID
  BFF->>API: GET /api/v1/status (IDs de correlação)
  API-->>BFF: status sem segredos
  BFF-->>Browser: status ou 503 sanitizado
```

## Sequência: leitura autenticada de visitantes

```mermaid
sequenceDiagram
  participant Browser
  participant BFF as Next.js BFF
  participant API as Flask API
  participant Auth as Supabase JWKS
  participant Data as Supabase REST + RLS
  Browser->>BFF: GET visitantes/mês por organização
  BFF->>BFF: valida sessão Supabase e feature flag
  BFF->>API: JWT da sessão, sem IDs de usuário confiados
  API->>Auth: valida assinatura, expiração, issuer e audience
  API->>Data: consulta com o JWT do usuário
  Data-->>API: somente dados permitidos por RLS
  API-->>BFF: contagem mensal ou erro sanitizado
  BFF-->>Browser: resposta sem cache
```

## CI

O workflow versionado em `.github/workflows/ci.yml` valida qualidade, Compose, imagem Flask, health checks, Redis, RabbitMQ e uma tarefa Celery com retentativa usando somente credenciais de teste. O run [47442571629](https://github.com/FelipeAlves4/koinon/actions/runs/47442571629), no commit `b33fdb4`, concluiu com sucesso os jobs `quality` e `infrastructure` em runner Linux. Ele não acessou Supabase de produção nem habilitou a feature de visitantes.

## Operação local

1. Copie as variáveis necessárias de `.env.example` para `.env.local`; `BACKEND_API_BASE_URL` é server-side e nunca deve usar o prefixo `NEXT_PUBLIC_`.
2. Suba os componentes de infraestrutura com `docker compose up --build`.
3. Rode o frontend em outro terminal com `npm run dev`.
4. Verifique `http://127.0.0.1:8000/health/live`, `http://127.0.0.1:8000/health/ready` e `http://localhost:3000/api/v1/status`.

Para testar a tarefa sem efeito externo, execute dentro do container worker: `celery -A app.celery_app.celery call koinon.diagnostics.report --queue diagnostics`. Mensagens que excedem as retentativas devem ir para uma fila de falhas/dlq provisionada por ambiente, ser alertadas e só então ser reprocessadas com investigação; não há reenvio automático cego.
