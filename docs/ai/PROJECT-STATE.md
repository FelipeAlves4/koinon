# Estado do projeto

Atualizado em 2026-12-12. Atualizar quando arquitetura, módulos, flags, restrições ou a próxima tarefa mudarem.

## Nome

O nome comercial oficial do produto é **Salmo23**. **Koinon** continua como nome técnico do projeto, repositório, infraestrutura e namespaces. O rebranding da interface não foi feito e não está autorizado.

## Arquitetura

- **Web/BFF**: Next.js 16.4.6 App Router e React 19, em `src/app`, `src/components`, `src/domain`, `src/repositories`, `src/lib` e `src/proxy.ts`. Antes de mudar código Next, consultar `node_modules/next/dist/docs/`.
- **Backend**: Flask em `backend/app`, com testes em `backend/tests` (pytest, ruff, mypy).
- **Dados**: Supabase Postgres com RLS. São 25 migrations em `supabase/migrations`, testes SQL em `supabase/tests` e seed só local.
- **Identidade**: Supabase Auth é operacional. O UUID canônico (`koinon_private.identities`) vem de AUTH-01A/B.1. AUTH-01B.2 adicionou o broker de menor privilégio (`koinon_identity_broker`), o provisionamento Firebase e o vínculo verificado (Flask `/api/v1/identity/*`). AUTH-01B.3 adicionou o adapter Firebase Admin, a sessão SSR por ID token em cookie `HttpOnly`, a integração Next/Flask/Connect e a interface. AUTH-01C.1 adicionou revogação e idade máxima no resolvedor SQL, os dois logouts e o preflight de deploy. O hotfix de autenticação unifica `/login` em um formulário Supabase e Google opcional pelo broker Firebase; flags de produção não foram consultadas.
- **Infra**: `docker-compose.yml` com Flask, Redis, RabbitMQ e Celery. O CI (`.github/workflows/ci.yml`) roda frontend, Flask, infraestrutura, RLS isolada de IA e `auth-stack-smoke` (stack Supabase descartável + Playwright).
- **Referências**: `docs/ARCHITECTURE.md`, `docs/architecture/` (ADRs e contratos), `docs/SECURITY.md`, `docs/product/product-roadmap.md`.

## Branch

Hotfix ativo em `hotfix/unified-authentication`, criado de `main` em `8d88dee` (RC2 consolidada). Produção continua no SHA `3cb6d330b6e2ba1e14f3feae1a3bc29118a37461`. Vercel não publica automaticamente esta branch (`vercel.json`); PR em revisão, sem merge ou deploy.

## Módulos existentes

Workspace com Pessoas 2.0, Care unificado (cabeçalho único, indicadores por pessoa única, abas Acompanhamentos/Tarefas/Histórico; jornadas personalizadas como visão principal e legado selecionável; `docs/superpowers/specs/2026-12-09-care-unification-design.md`; jornadas personalizadas em lista e quadro; inclui o construtor 06B, `docs/design/product-evolution-06b-implementation.md`), Links de cadastro com QR em Pessoas (`docs/design/launch-sprint-02-forms-qr.md`), Flow, Central de disparos WhatsApp em Comunicação (`docs/design/launch-sprint-03-whatsapp.md`, sobre o mesmo outbox), Connect (WhatsApp Cloud, memória de IA, telemetria) e os ambientes de demonstração (`DemoProvider`/LocalStorage, só para demo). A evidência de cada fase fica em `docs/evidence/`.

## COMMERCIAL LAUNCH 01 (2026-12-11)

Fluxo comercial manual na administração global: contrato/plano, Pix confirmado à mão, ativação condicionada ao Pix, convite seguro do primeiro gestor (hash, 72 h, uso único, e-mail igual), cadastro autônomo por e-mail e acompanhamento do WhatsApp oficial (Meta Cloud; Evolution indisponível). Migration `20261221120000` **não aplicada**; Google segue desligado. Sem Asaas/Stripe/checkout. Detalhes e roteiro da igreja piloto em `docs/ai/HANDOFF.md`.

## LEGAL 01 (2026-12-11)

Infraestrutura legal em `launch/px-06-stabilization`: páginas públicas (minutas, sem vigência), aceite versionado com hash e RLS, `/aceite`, cookies com consentimento, pedidos de titulares. Migration aditiva `20261220120000` (**não aplicada**); sem versão publicada nada é exigido. Detalhes: `docs/design/legal-01.md`; pendências jurídicas: `docs/legal/02-pendencias-aprovacao-juridica.md`.

## Product Experience 05 (2026-12-10)

Desempenho medido em build de produção autenticado (lab, não campo), CLS corrigido na Central e no Connect, texto operacional 14 px, axe autenticado com portão de crítico/sério no CI, testes determinísticos de pareamento/polling, módulo desligado, jornadas persistidas e teclado, em `launch/product-experience-05` (só interface e testes). Detalhes e pendências em `docs/design/product-experience-05.md`. PX 06 não iniciada.

## Product Experience 04 (2026-12-10)

Cadastro rápido de visitante, Perfil por seção no celular (844 px), jornadas personalizadas por etapa, feedback de destinatários e texto operacional 14 px, em `launch/product-experience-04` (só interface). CI `48554277569` verde. Detalhes e pendências em `docs/design/product-experience-04.md`; GO condicional para PX 05 (não iniciada).

## Product Experience 03 (2026-12-10)

Navegação mobile (barra 3+Mais com menu completo), Cuidado legado por etapa no celular, Perfil com seções fixas, pareamento em folha inferior e correção de overflow em `platform-acessos`, em `launch/product-experience-03` (CI `48540541247` verde). Pendentes: aparelho real, jornadas personalizadas no celular, texto operacional ≥ 14 px. Ver `docs/design/product-experience-03.md`.

## Product Experience 02 (2026-12-10)

Camada de Design System em `src/app/design-system.css` e componentes `ui/{tabs,field,feedback}` + `Button loading` + `Dialog` com foco devolvido, em `launch/product-experience-02`. Alvos ≥ 44 px em `/area` a 390 px: 33% → 100% (CI `48468378836`). Texto operacional ≥ 14 px e migração do `globals.css` seguem pendentes. Detalhes: `docs/design/product-experience-02.md`.

## Product Experience (2026-12-09)

Auditoria UX/UI concluída em `launch/product-experience-01` (diagnóstico, sem redesign). Matriz de 20 problemas e roteiro AUD-01, PX 02 a PX 06 em `docs/design/product-experience-*.md`. Telas autenticadas e desempenho ainda **não** medidos.

## Central de Comunicação do WhatsApp (2026-12-09, simulada)

Branch `launch/whatsapp-communication-center-02` (de `d02cb22`). Central em `/area/comunicacao/central` sobre `ChannelService` e Mock persistente em PostgreSQL; API Flask `/api/v1/communication/organizations/{org}/channels`, BFF Next, migration aditiva `20261215120000`. Idempotência por fingerprint (409), política de destinatário sobre a regra única de consentimento, reconciliação agendada só no banco. **Sem tráfego real**: Evolution não homologada, sem webhook público, campanhas ou créditos. Detalhes e limites: `docs/design/whatsapp-communication-center-02.md`.

## Cuidado unificado (2026-12-09)

Código validado em `b760d3a` na branch publicada `launch/ux-signup-modal-journeys`; CI com os quatro jobs verdes (run 48302888773), incluindo a cobertura autenticada de indicadores, tarefas vinculadas, permissões e isolamento entre organizações. Sem migration nova. Limitação: tarefa liga à jornada, não à etapa, e a tela não edita tarefa criada. A prova de RLS e isolamento é o `auth-stack-smoke`; detalhes e GO em `docs/ai/HANDOFF.md`.

## Validação no navegador

`playwright-cli` (skill `.agents/skills/playwright-cli/`) é o passo de inspeção manual depois de mudanças visuais; complementa Playwright e CI. Local sintético por padrão; VPS pelo túnel só com autorização específica. Ver `docs/ai/SKILLS-INDEX.md`.

## Ambiente hospedado (informado pelo usuário em 2026-12-09)

A VPS executa `ca77c65`. O Supabase remoto tem as 25 migrations, incluindo `20261213120000_care_journey_step_options.sql`. Não verificado por agentes. O Cuidado unificado não exige migration nova.

## Firebase: validador de ID token (AUTH-01C.2)

`FirebaseIdTokenValidator` extrai a chave RSA dos certificados X.509 do Google (antes entregava o certificado ao PyJWT e falhava com 401). Cache de 1 h e rotação por `kid` preservados; chaves < 2048 bits recusadas. Homologação real na VPS ainda precisa ser repetida com este commit.

## Imagens Docker: permissões (hotfix P0)

As imagens não dependem do umask do checkout: o backend normaliza o código para root:root, diretórios 755 e arquivos 644 (executáveis 755) e roda como `koinon` sem poder gravar em `/app`; o frontend normaliza `.next` e `public` no build. `update.sh` faz o checkout com `umask 022`. Regressão em `scripts/deploy/tests/test-image-permissions.sh` (CI, job `infrastructure`). Causa do incidente: checkout sob `umask 077` na VPS (`5384aad` voltou para `aa14f3e`).

## WhatsApp: fundação de provedores (2026-12-09)

Camada neutra de provedores em `backend/app` (contrato, Mock, Evolution 2.3.8, `ChannelService`), migration local `20261214120000` (26ª, **não aplicada**) e flags `KOINON_WHATSAPP_CONNECTIONS_*` / `KOINON_EVOLUTION_*`, todas `false`. Sem rota, worker ou UI; Cloud API intacta. Ver `docs/design/whatsapp-foundation-01.md` e `-01b.md` (endurecimento, contratos Evolution estáticos, plano da Fase 02). Provada no CI contra PostgreSQL descartável; sem homologação real. Fase 02 não iniciada.

## Pendências de produto

- Cuidado unificado, evoluções futuras (sem bloquear a homologação): voltar com "Visitas registradas", filtro de período, resumo de etapas legado e "Contatos pendentes" se o produto pedir; aviso de truncamento falso com exatamente 500 jornadas abertas; histórico de tarefas sem data nem aviso próprio; tarefa ligada à jornada, não à etapa, e sem edição pela tela.

- Reatribuir o responsável de uma jornada personalizada em andamento: planejado, não implementado (`docs/superpowers/plans/2026-12-09-care-journey-board.md`); exige revisão de autorização e migration aditiva.
- Fases 1 a 4 da auditoria de UX aguardam aprovação.

## Feature flags (padrão `false` em `.env.example`)

`FIREBASE_AUTH_ENABLED`, `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED`, `WHATSAPP_CLOUD_ENABLED`, `WHATSAPP_OUTBOUND_ENABLED`, `KOINON_GEMINI_REAL_ENABLED`, `KOINON_VISITORS_READ_ENABLED`, `KOINON_AI_CONNECT_ENABLED` `KOINON_FIREBASE_ADMIN_ENABLED`, `KOINON_PUBLIC_FORMS_ENABLED` e `KOINON_WHATSAPP_MESSAGING_ENABLED` (com `KOINON_WHATSAPP_PROVIDER=mock`). Nenhuma deve ser ativada sem pedido explícito. No deploy, `KOINON_WHATSAPP_DISPATCH` (override do worker) e `KOINON_WHATSAPP_REAL_SENDING` também ficam `false`.

Flags Firebase efetivas de produção não foram lidas nesta tarefa; somente os valores versionados e exemplos de deploy indicam `false`.

## Restrições

Não alterar Supabase/Firebase remotos, VPS ou configurações remotas do Vercel. Não aplicar migrations hospedadas, fazer deploy ou merge. Não editar migrations já aplicadas. Não transmitir dados de membros. O issuer Firebase só é habilitado por operador, depois de AUTH-01C.

## Próxima tarefa

Revisar o PR de `hotfix/unified-authentication`; antes de aprová-lo, confirmar com operador se flags Firebase estão desligadas na produção ou se há usuários Firebase-password ativos que precisam de plano de compatibilidade. Não fazer merge/deploy sem autorização. Depois do hotfix, **AUTH-01C.2** segue com o operador (`docs/design/auth-01c1-preflight.md`).

## Evolution Integration 01 — provider resolution (2026-12-13)

Authorized branch `feature/evolution-commercial-integration` from approved main SHA
`782af73dc0b7189fb324c4637d9b219a0dc500c6`. Central now selects a provider per channel and
resolves it after tenant-scoped lookup. Meta webhook/outbox path preserved. Existing schema
reused; no migration. Evolution commercial flag is off by default. Decision/contracts:
`docs/architecture/adr/0016-whatsapp-tenant-provider-resolution.md`; private network example:
`deploy/evolution/`. Local implementation checks are recorded in HANDOFF; CI, PR and merge are still pending.

Runtime Compatibility 02B is in PR #24 on `feature/evolution-commercial-integration`, based on `3ba6ebeed63aaa995c648f3774f25f7661101e55`. The runtime omits the removed WhatsApp Web version override, persists `/evolution/instances`, keeps a read-only root with scoped writable mounts (instances and narrowly scoped Prisma migration/client directories required by `db:deploy` and `prisma generate`), disables telemetry, and sets explicit database retention flags. Its real-image smoke isolates egress and does not pair/send. WA-LAB remains off. Docker is unavailable locally; GitHub Actions run `49286106968` passed all five jobs on runtime SHA `b627cc5`: quality, isolated SQL, auth stack smoke, infrastructure, and Evolution runtime compatibility. The real-image smoke started Evolution, PostgreSQL, and Redis with fixed approved digests; checked API/PostgreSQL health, authenticated exact-Origin read-only probe, capabilities, volume/tmpfs permissions, absence of published ports, isolated CI networks, and session persistence after recreation. An earlier assertion was corrected to inspect tmpfs through Docker `HostConfig.Tmpfs`; no runtime security control was relaxed. CI had no external egress and did not pair or send. Local Docker is unavailable. No deploy, merge, VPS access, remote migration, pairing, send, or remote Supabase change was performed. See current detailed handoff.
