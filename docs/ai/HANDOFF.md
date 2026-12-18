# Handoff entre agentes

## 2026-12-18 · INTERFACE ACOLHEDORA, ETAPA 5: REVISÃO FINAL (branch `feat/interface-acolhedora`; sem push, deploy ou merge)

- **Agente:** Claude Code (Sonnet 5.5). Base: `74e300f`. Nenhuma mudança de código nesta etapa, só verificação e registro.
- **Projeto:** 5 etapas em 5 commits sobre `167441f` (docs, painel, vazios e textos, formulários, menu). Não tocou em landing, banco, migrações, auth, RLS, flags, Supabase remoto, Firebase, Vercel ou VPS. Única leitura nova: nomes em `people` na página de acessos (Etapa 3).
- **Verificação final:** tsc e eslint `src tests` ok; Vitest 368 passam, 2 pulados, 1 suíte falha (`connect-ai.integration`, não sobe o servidor Flask sintético neste Windows). axe-core (WCAG 2.0 a 2.2 A/AA e boas práticas) em 11 telas a 390 e 1440 px: 0 violações, contraste incluído. 320 px: sem rolagem lateral nas mesmas telas. Playwright sem login: mobile-navigation, design-system, px05-accessibility, care-unified, dashboard, communication-*, journey-*, signup-links, whatsapp-center e outros: passam.
- **Falhas de navegador que sobraram (3):** `flow.spec` (app de demonstração, `selectOption` em elemento desativado), `member-experience-02-visual` (`.community-button` não existe na tela do membro) e `product-evolution-shell` (a barra recolhida não persiste: a preferência só grava com consentimento de cookies, regra do commit `a8b0c72`, posterior ao teste). Nenhuma toca arquivo alterado aqui, mas **não foram rodadas na base** (não consegui subir uma cópia limpa): tratar como suspeitas pré-existentes até conferir.
- **Não rodou:** specs com login (Supabase local descartável), `next build`, dados reais. Rodar o conjunto autenticado antes de qualquer merge, em especial member-experience*-auth, px04, px06, phase03b3.
- **Pendências do projeto:** celebração ao concluir os primeiros passos; vazios dentro do perfil da pessoa; spec do design ainda diz "aguardando aprovação"; ver o resultado com dados reais de uma igreja.

## 2026-12-18 · INTERFACE ACOLHEDORA, ETAPA 4 (branch `feat/interface-acolhedora`; sem push, deploy ou merge)

- **Agente:** Claude Code (Sonnet 5.5). Base: `717c527` (Etapa 3, seção abaixo).
- **Menu (nomes aprovados pelo usuário):** grupos "Início", "Pessoas e cuidado" (Pessoas, Cuidado Pastoral, Jornadas), "Comunicar" (Avisos, Comunicação, Automações, Connect quando ligado) e "Igreja" (Congregações, Convites e acessos). Os dois últimos grupos de gestão só aparecem com `canManageMembers`, como antes. Destinos e permissões não mudaram.
- **Renomeado:** "Acessos de membros" -> "Convites e acessos" (menu, título, loading, h2 e `member-experience-auth.spec`); item de menu "Avisos da comunidade" -> "Avisos" (título da página continua "Avisos da comunidade"). "Congregações da igreja" saiu do menu da conta e virou item do menu.
- **Celular:** a barra inferior segue Início, Pessoas, Cuidado e Mais; "Mais" abre o mesmo menu agrupado.
- **Testes:** tsc e eslint `src tests` ok; Vitest 368 passam, 2 pulados, `connect-ai.integration` falha (base, Windows); Playwright mobile-navigation, design-system, px05-accessibility, care-unified e dashboard: 69 de 69. Specs autenticados **não rodaram** (member-experience-auth foi editado numa string).
- **Evidências:** `docs/evidence/interface-acolhedora/etapa-4/{before,after}` (fixture `/visual-test/vazios?tela=convites-cheia`, agora com `canManageMembers`).
- **Próxima ação:** Etapa 5, revisão final (celular, acessibilidade, testes, capturas).

## 2026-12-17 · INTERFACE ACOLHEDORA, ETAPA 3 (branch `feat/interface-acolhedora`; sem push, deploy ou merge)

- **Agente:** Claude Code (Sonnet 5.5). Base: `07edafa` (Etapa 2, seção abaixo).
- **Avisos:** três passos (mensagem, quem vai ver, quando aparece recolhido e opcional), prévia ao vivo ao lado, congregações só aparecem se escolhidas, estado vazio. `announcement-editor-fields` virou client component.
- **Congregações e Convites:** apresentação separada em `congregations-view.tsx` e `members-view.tsx` (mesmas actions); campos agrupados, "Saiba mais", pedidos pendentes no topo quando existem, revogados só quando há. Acessos mostram o nome da pessoa em vez de trechos de ID (**nova leitura** de `people(id,name)` filtrada pela organização, sob RLS).
- **Nova pessoa:** grupos "Na igreja" e "Como falar com a pessoa"; aviso com link quando não há congregação ativa (antes o botão só ficava desativado).
- **Preservados:** nomes de botões, rótulos e títulos usados pelos specs autenticados; o título "Acessos de membros" fica para a Etapa 4.
- **Testes:** tsc e eslint `src tests` ok; Vitest 368 passam, 2 pulados, `connect-ai.integration` falha (base, Windows); Playwright design-system, mobile-navigation, px05-accessibility, care-unified e member-experience sem auth: 68 passam, 1 falha em `member-experience-02-visual` (`.community-button` não encontrado, tela do membro não alterada; não conferido na base). Specs autenticados (member-experience*-auth, px04, px06, phase03b3) **não rodaram**.
- **Evidências:** `docs/evidence/interface-acolhedora/etapa-3/{before,after}`; fixtures em `/visual-test/vazios?tela=congregacoes|convites[-cheia]`.
- **Próxima ação:** revisão do usuário; Etapa 4 (perguntar nomes do menu antes de renomear).

## 2026-12-17 · INTERFACE ACOLHEDORA, ETAPA 2 (branch `feat/interface-acolhedora`; sem push, deploy ou merge)

- **Agente:** Claude Code (Sonnet 5.5). Base: `4ba723d` (Etapa 1, seção abaixo).
- **Entrega:** `ui/EmptyState` nas telas vazias de Pessoas, Cuidado, Jornadas, Automações e Comunicação (e nos avisos de indisponível/sem acesso do shell); textos sem "provedor", "sprint", "servidor" e "esquema"; "Saiba mais" recolhido em Automações; métricas zeradas escondidas em Pessoas, Cuidado (quando todas são zero) e Automações; rolagem lateral de Automações a 390 px corrigida.
- **Renomeado:** "Acompanhamento legado" -> "Etapas de integração" (o endereço `?visao=legado` não muda). Status `simulada` -> "Testada (não enviada)".
- **Mantido de propósito:** rótulos de simulação dentro da Central em modo de demonstração (pareamento e envio simulado), para ninguém achar que houve envio real.
- **Testes:** tsc e eslint `src tests` ok; Vitest completo 368 passam, 2 pulados, `connect-ai.integration` falha (base, Windows); Playwright care-unified, mobile-navigation, design-system, journey-builder, journey-board, px05 (accessibility, pairing, central-disabled) e dashboard: 90 casos, 2 pulados, o único que falhou foi corrigido (expectativa do teste) e care-unified repetido 18/18. Specs autenticados (phase03b3, px05-a11y-auth, communication-*) foram editados ou dependem de Supabase local e **não rodaram**.
- **Evidências:** `docs/evidence/interface-acolhedora/etapa-2/{before,after}`; fixture de telas vazias em `/visual-test/vazios`.
- **Pendências:** vazios dentro do perfil da pessoa e de Avisos/Convites/Congregações (Etapa 3); conferir com dados reais.
- **Próxima ação:** revisão do usuário; depois Etapa 3 (formulários).

## 2026-12-17 · INTERFACE ACOLHEDORA, ETAPA 1 (branch `feat/interface-acolhedora`, base `main` 167441f; sem push, deploy ou merge)

- **Agente:** Claude Code (Sonnet 5.5). Prompt e design em `docs/superpowers/{prompts,specs}/2026-12-17-interface-acolhedora*.md`.
- **Entrega:** fundo Ivory e cartões no gestor (`.area-shell`, `salmo23-refresh.css`); `ui/empty-state.tsx` + `ui/illustrations.tsx`; Visão geral com saudação, versículo do dia (`lib/daily-scripture.ts`, compartilhado com a Home do membro, mesmas flags), "Primeiros passos" (`lib/first-steps.ts`), "Quem precisa de você hoje", números só quando > 0 e "Acesso rápido" no rodapé.
- **Decisões do usuário:** saudação sem nome (não existe nome do gestor no banco); "equipe convidada" virou "Convide os membros" (`member_invites`); passo do WhatsApp só quando `KOINON_WHATSAPP_CENTER_UI_ENABLED` e não conta canal mock.
- **Critérios adotados pelo agente:** "primeiro visitante" conta qualquer pessoa cadastrada; "primeira jornada" conta definição ou acompanhamento; erro em alguma contagem esconde o cartão; versículo só aparece quando há verso.
- **Testes:** tsc ok; eslint em `src tests` ok; Vitest 368 passam, 2 pulados, 1 suíte falha (`connect-ai.integration`, falha de base no Windows); Playwright product-evolution-dashboard, mobile-navigation, px05-accessibility, member-daily-scripture e design-system ok; `git diff --check` ok; contraste dos pares de texto >= 4,8:1. `npm run lint` completo falha só por varrer `.claude/worktrees/`. `next build` e specs autenticados (sem Supabase local) não rodaram.
- **Evidências:** `docs/evidence/interface-acolhedora/{before,after}` (390 e 1440, sem rolagem lateral).
- **Pendências:** celebração ao concluir os primeiros passos (o cartão apenas some); no celular o foco do dia fica abaixo do versículo e dos passos; `EmptyState` antigo de `area-shell.tsx` e os demais vazios ficam para a Etapa 2; conferir com dados reais.
- **Próxima ação:** revisão do usuário; depois Etapa 2 (telas vazias e textos).

## 2026-12-15 · DESEMPENHO E ESPERA DE CARREGAMENTO (branch `worktree-perf-loading-salmo23`, base 88262ed; sem push, deploy ou merge)

- **Escopo:** só rotas de gestor/membro e esperas. Nenhum arquivo de Evolution/WhatsApp tocado (sem interseção com `feature/whatsapp-evolution-pilot`). Sem mudança de RLS, auth, permissões ou banco.
- **Servidor (menos rodadas em série, mesmas consultas):** `requirePilotSession` e `getMemberCommunityContext` buscam o aceite legal em paralelo com a sessão e decidem na mesma ordem (`enforceLegalAcceptance` em `legal/acceptance.ts`); `getAreaContext` traz a consulta de administrador de plataforma na mesma rodada (`context.canAdminister`; `AreaShell` só consulta sozinho se o campo faltar); `/area` roda tour e trabalho do dia juntos; Cuidado junta as jornadas personalizadas à primeira rodada; Pessoas roda link de cadastro e arquivados junto das congregações. `legal-gate.test.ts` agora exige `enforceLegalAcceptance` nas portas.
- **Esperas:** `area/loading.tsx` -> `AreaRouteLoading` (cliente, escolhe título/formato por `usePathname`) -> `AreaLoadingShell` com as classes reais do shell (sidebar no desktop, cabeçalho e barra inferior no celular). Novos `loading.tsx` em `/platform`, `/f/[slug]`, `/convite/[token]`, `/aceite`, `/meus-dados` e `error.tsx` na raiz. Pulso por opacidade, desligado com `prefers-reduced-motion`. Atenção: páginas com `loading.tsx` que chamam `redirect()` passam a redirecionar no cliente (200 + redirect), não 307.
- **Robustez:** `src/lib/supabase/fetch-timeout.ts` (15 s só em `/rest/v1/`, nunca em `/auth/v1/`, estouro vira 504 sem retry) em `createClient` e `dataClientFor`; `SlowLoadingNotice` avisa aos 10 s com "Recarregar a página". Não aplicado ao proxy (timeout lá deslogaria).
- **Medição:** backend Supabase **sintético** (`scripts/perf/`), 60 ms por chamada. `/area` 626 -> 424 ms, Cuidado 596 -> 426, Comunidade 363 -> 234. Detalhes, limites e como repetir em `docs/evidence/perf-loading/README.md`. Não houve medição com dados reais.
- **Testes:** lint, tsc, build ok; Vitest 363 passam (exceto `connect-ai.integration`, falha de base no Windows); Playwright mobile-navigation, dashboard, design-system, access-central, scripture: 45 passam; `access-central` teve 1-2 falhas de compilação a frio do dev server na rodada combinada e passa 10/10 isolado. Sem Supabase local, os fluxos autenticados reais não foram exercitados (só o backend sintético).
- **Não feito / próximos passos:** medir em staging com dados reais; shell persistente em layout (hoje cada página monta seu `AreaShell`, então a barra lateral real é trocada pelo esqueleto); segundo `auth.getUser()` por requisição (proxy + página) só cai com `getClaims()`, que muda a semântica de revogação, então ficou fora; `staleTimes`/cache de cliente ficou fora por risco de dado velho.

## 2026-12-15 · CENTRAL DE ACESSO + rebase (branch `design/salmo23-unslop`; sem push, deploy ou merge)

- **Rebase:** a branch foi reaplicada sobre `origin/release/salmo23-v1` (3689d17), sem conflitos. Nenhum upstream configurado de propósito.
- **Rotas:** `/` agora é a central (`src/app/page.tsx`, `central.css`); a landing comercial foi movida **sem alteração de conteúdo** para `/igrejas` (`git mv`), com metadados explícitos (mesmo título e descrição de antes, canonical `/igrejas`) e logo apontando para `/igrejas`. `/` é dinâmica (lê cookies e query); `/igrejas` é estática.
- **Acesso:** "Acessar minha comunidade" -> `/login?next=%2Fcomunidade` (destino já aceito pelo `safeNextPath`); "Acessar minha igreja" -> `/login`, que decide como sempre; "Conhecer" -> `/igrejas`. Nenhum fluxo de auth novo, nenhuma mudança em login, proxy, RLS, API ou banco. Autenticado em `/` é redirecionado por `signedInHome()` (`src/lib/signed-in-home.ts`), com a mesma ordem do login (plataforma, gestão, comunidade), só no servidor e com RLS; qualquer falha mostra a central.
- **Campanhas:** `/?utm_*`, `gclid`, `fbclid`, `ref` etc. redirecionam para `/igrejas` com todos os parâmetros (`landing-campaign.ts`). **Links externos antigos para `/` sem parâmetro agora caem na central**; ajustar anúncios/QR que apontavam para a landing para `/igrejas`.
- **Testes:** novos `tests/access-central.spec.ts` (destinos, campanha, SEO, 5 larguras, fontes carregadas, alvos 44 px), `landing-campaign.test.ts`, `signed-in-home.test.ts`; `flow.spec.ts` só trocou `/` por `/igrejas` (mesmas asserções). Passam: lint, tsc, build, Vitest 353 (exceto `connect-ai.integration`, falha de base no Windows), Playwright 49 (central, dashboard, mobile-navigation, design-system, scripture). `flow.spec.ts:10` (selectOption da demo) falha também sem estas mudanças. Redirecionamento de autenticado só tem teste unitário (sem Supabase local).
- **Evidências:** `docs/evidence/salmo23-unslop/after/` (central e `/igrejas` em 360/390/768/1024/1440, sem overflow).

## 2026-12-15 · REDESIGN SALMO23 (direção C) · branch `design/salmo23-unslop`, base `origin/release/salmo23-v1` (b56bedd); sem push, deploy ou merge

- **Entrega:** Geist (interface) + Fraunces (editorial) autohospedadas (`@fontsource-variable/*`, OFL), token `--gold-ink` #7A5F28, linha dourada (`journey-thread.tsx`), Visão geral do gestor reorganizada ("Acompanhar hoje" + indicadores em lista), Home do membro com saudação por horário + data, versículo como único bloco escuro. Camada `src/app/salmo23-refresh.css` (carregada por último); as famílias antigas (Georgia/Arial) foram trocadas por `var(--font-ui)` nas folhas de estilo exceto `landing.css` (a landing segue em Georgia/Arial, protegida por `.l23`). `DESIGN.md` atualizado.
- **Dados:** `DashboardWork.userId` (opcional) só rotula "Você" no responsável; sem mudança de consulta, API, RLS, migration ou regra. Responsável de outra pessoa aparece como "Com responsável" (o nome não está disponível no dashboard); sem responsável aparece em destaque.
- **Testes:** `tsc` ok; `next build` ok; Vitest 343 ok (falha só `connect-ai.integration`, que já falha neste Windows); Playwright fixtures (dashboard, mobile-navigation, design-system, scripture, prototype) ok. Falham **sem** esta mudança também: `flow.spec.ts:10` e `member-experience-02-visual.spec.ts` (`.community-button`). Specs de auth (precisam de Supabase) não rodaram; neles só troquei `Olá, Visitante` por `(Bom dia|Boa tarde|Boa noite), Visitante`. Atenção: rodar Playwright regrava PNGs rastreados em `docs/evidence/` e `docs/screenshots/`; reverter com `git checkout --`.
- **Evidências:** `docs/evidence/salmo23-unslop/{before,after}` (360/390/768/1024/1440, sem overflow horizontal, `metrics.json`; `capture.mjs` reproduz contra `npm run dev`). Proposta A/B/C em `docs/design/proposals/`.
- **Pendências:** validar telas autenticadas com dados reais após a integração; nomes de responsáveis no dashboard exigem leitura nova (revisão de segurança); Home do membro sem "próximos encontros" e "jornada do membro" porque não há dados reais para elas; Bíblia (botão Favorito) e páginas de login/cadastro só herdaram a tipografia. Integração futura: rebase sobre `release/salmo23-v1` quando o PR #28 fechar (os arquivos tocados são CSS, `area-dashboard.tsx`, `community-home-view.tsx`, `daily-scripture-card.tsx`, `layout.tsx`, `area-dashboard.ts`).

## SALMO23 — Member Experience 04C: Open Scripture

Branch `feature/member-daily-scripture`, PR #27. BLIVRE `porbr2018` was selected from the official eBible.org product metadata and exact USFM package notice under CC BY 3.0 BR; the package requires attribution and permits commercial storage/display/sharing. The UI displays linked rights attribution and includes it in copy/share. Evidence and the PDF metadata discrepancy are documented in `docs/scripture/open-scripture-integration.md`. NVI remains blocked pending signed rights; no NVI text or Bible Edge source code is included.

The independent importer now accepts pinned eBible USFM ZIP and the restricted Bible Edge SQL format, uses a translation code and explicit scoped rights record, verifies source/proof SHA-256 and expected catalog totals, is dry-run by default, and applies atomically/idempotently only with explicit flags. Official BLIVRE dry-run: 66 books, 1,189 chapters, 31,100 text-bearing verses; the source explicitly lacks Marcos 5:19 and Atos 28:29. The package is not committed or imported in any remote database. CI downloads the pinned package into its disposable Supabase stack, imports/activates only for that ephemeral job, validates SQL counts, then runs authenticated reader/search/favorite/copy and responsive screenshots. Production feature flags remain off by default.

The member reader now selects approved translations from RLS, shows attribution, preserves translation during search/navigation, and saves favorites by member/organization through the existing secured RPC. No new service, database or external request per member was added. Local checks: Python importer 7/7, Vitest 72 files / 338 tests, typecheck, lint, Next production build, Playwright 4/4 synthetic tests (the real licensed E2E is intentionally CI-only), and dry-run all passed. Local DB integration is unavailable because Docker/Supabase CLI are absent; disposable SQL/E2E and screenshots are pending CI. No remote migration, production deploy, merge, or PR #24 change.

## SALMO23 — Member Experience 04B: NVI Scripture Integration

Implementação em andamento na branch `feature/member-daily-scripture`, PR #27, sobre o commit de referência `25bb37652311b443dc3943b1267abeaac9664f45`. A experiência P1 autenticada `/comunidade/biblia` consulta catálogo por provider Supabase/RLS: seletor de testamento/livro/capítulo, leitura do capítulo, navegação anterior/seguinte, busca por referência e favoritos privados por identidade canônica. A Home oferece acesso ao leitor e ao card com atalho de capítulo; a feature exige flags e metadados de licença no servidor e permanece fechada por padrão.

O repositório Bible Edge foi analisado sem incorporar código ou conteúdo. ISC se aplica ao código declarado; não foi encontrada autorização de direitos para textos NVI. Referências e procedimento estão em `docs/scripture/nvi-licensing-and-import.md`. Importador independente `scripts/import_scripture_seed.py` aceita somente o formato conhecido, exige prova documental e JSON externo aprovado com permissões expressas para comércio, armazenamento, exibição, cópia e compartilhamento; faz dry-run por padrão, valida SHA-256, integridade, duplicidades e só aplica via `psql --single-transaction`. A inspeção estrutural do candidato identificou 2 testamentos, 66 livros, 1.187 capítulos e 31.062 referências; nenhum verso foi importado. A feature permanece desligada até autorização assinada e homologação.

Migration `20261223130000_scripture_catalog.sql` registra origem/hash/licença e permissões por escopo, índices e RPC de favoritos. `supabase/tests/member_daily_scripture.sql` cobre isolamento entre membros/organizações. Fixtures de interface são explicitamente sintéticas, sem texto bíblico real. Capturas: `docs/evidence/member-experience-04b/`. Ambiente local sem Docker/Supabase CLI; execução SQL ocorre no job isolado do CI.

Validação local desta entrega: importador (5 testes), Vitest (72 arquivos, 338 testes), typecheck, lint, build e E2E Playwright (4 testes) passaram; `git diff --check` passou. Atualizar este handoff após CI remoto e commits. Sem migration remota, merge ou deploy.

## SALMO23 — Member Experience 04: Daily Scripture

Branch `feature/member-daily-scripture`, criada de `origin/main` (`23fbc9f`) em worktree isolado; branch comercial `feature/evolution-commercial-integration` e PR #24 não foram alterados. O P0 adiciona card premium na Home autenticada, saudação já existente, referência e tradução identificada, compartilhar/copy com fallback, data estável de São Paulo, cache em memória por tradução/data e estados de preparação/indisponibilidade. A feature exige `MEMBER_DAILY_SCRIPTURE_ENABLED=true` e `SCRIPTURE_TRANSLATION_CODE` server-side, ambos não configurados nesta entrega.

O provider `ScriptureProvider`/`SupabaseScriptureProvider` consulta a sessão SSR/RLS existente. Migration `20261223130000_scripture_catalog.sql` prepara traduções com metadados de licença, livros/capítulos/versículos e favoritos com isolamento por identidade canônica + acesso ativo. Não há conteúdo bíblico, livro seed ou tradução no repositório. A P1 ainda não tem interface de navegação/busca/favoritos; o contrato de referência e armazenamento estão preparados.

Análise Bible Edge: `package.json` declara ISC para o código, mas não há licença separada que comprove direito comercial dos textos NVI; `seed/data.sql` tem 31.062 linhas NVI. `npm audit --omit=dev` reportou 8 advisories runtime (incluindo dois críticos em dependências Fastify/JWT). Nenhum código, texto, seed ou dado derivado foi copiado. A feature permanece fechada até prova comercial documentada.

Validação local nesta branch: `npm run typecheck`, `npm run lint -- --no-warn-ignored`, `npm test -- --maxWorkers=4` (72 arquivos/338 testes), `npm run test:e2e -- tests/member-daily-scripture.spec.ts --workers=1` (2/2), `npm run build` e `git diff --check` passaram. A inspeção manual via `playwright-cli` confirmou ausência de overflow em desktop e 320 px, sem erros/avisos de console; capturas em `docs/evidence/member-experience-04/`. Teste SQL de RLS/favoritos foi adicionado ao CI, ainda não executado localmente porque Docker e Supabase CLI não estão instalados.

Sem migration remota, produção ou merge. A criação do PR acionou o check automático Vercel; o conector disponível não localizou o projeto/deployment para cancelamento direto. `vercel.json` agora desativa deployments para `feature/member-daily-scripture`, sem alterar a regra de `main`; conferir o check do PR após este commit para confirmar que nenhum preview novo inicia. PR #27 permanece draft.

## Agente anterior
Codex (GPT-6), 2026-12-13.

## Commit de referência
Branch `feature/evolution-commercial-integration`, baseada no SHA aprovado
`782af73dc0b7189fb324c4637d9b219a0dc500c6`.

## Última entrega
Fundação multi-tenant: seleção explícita de provedor na Central; operações resolvem provedor
persistido após escopo de organização; webhooks Meta/Evolution separados; flags comerciais
Evolution desligadas por padrão. Decisão e contratos: ADR 0016. Schema existente reutilizado;
nenhuma migration adicionada.

## Testes aprovados localmente
- `pnpm exec tsc --noEmit` — passou.
- `pnpm exec eslint .` — passou.
- `pnpm exec vitest run` — 70 arquivos, 329 testes passaram.
- `pnpm exec next build` — passou.
- `/tmp/salmo23-evolution-backend-py315/bin/python -m pytest -c backend/pyproject.toml backend/tests -q` — passou; casos que exigem PostgreSQL descartável foram ignorados localmente (sem Docker/DSN).
- Pytest focado de provedores/Central/Cloud/Evolution — passou.
- `ruff check backend` — passou.
- `mypy --config-file backend/pyproject.toml backend/app` — passou (43 arquivos).
- `git diff --check` — passou.
- Playwright `tests/design-system.spec.ts` — 12/13 passaram localmente; seis checks de abas/teclado/pareamento passaram após atualizar a fixture. O teste de rotas a 320 px expirou navegando a `/visual-test/jornadas` (ERR_ABORTED no dev server antes da asserção).

`npm ci` não pôde ser executado: npm não está instalado neste host. `pnpm` foi usado sem
alteração do lockfile. A inspeção visual Playwright CLI não completou: canal msedge ausente;
instalador de Edge exige sudo bloqueado por `no-new-privileges`; Firefox/Chromium baixados não
iniciaram neste host. Playwright de integração do Communication Center depende da stack
Supabase sintética, indisponível localmente; os testes relacionados passam no CI.

## Decisões e limites
- Credenciais ficam no servidor; seleções persistidas são vinculadas a canal e organização.
- Meta, Cloud outbox/worker e campanhas existentes permanecem intactos.
- Sem envio real, dados reais, VPS, migration remota ou merge. O PR acionou um preview Vercel automático, concluído antes de ser possível cancelá-lo; a API conectada não localizou o deployment para cancelamento. `vercel.json` agora desativa deploys automáticos desta branch para evitar novos previews. Nenhum deploy de produção foi solicitado.
- Imagem Evolution v2.3.8 pinada por digest no exemplo privado. Aviso visível a administradores
e revisão da licença/termos/dependências são pré-requisitos de ativação comercial.

## Arquivos prioritários
`backend/app/application/whatsapp_channels.py`,
`backend/app/infrastructure/whatsapp_providers/__init__.py`,
`backend/app/presentation/whatsapp_channels.py`, Central em `src/components/communication-center/`,
ADR 0016 e `deploy/evolution/`.

## Próxima ação
O primeiro CI falhou em `auth-stack-smoke`: a fixture não implementava `providers()` e um locator usava o rótulo antigo. Ambos corrigidos no commit seguinte; acompanhar novo `auth-stack-smoke` e CI completo antes de declarar verde. Fase 02: QR real, reconexão/status, pausa/limites e adapter
do outbox, com revisão de segurança/operação.

## Correção do CI — semântica do resolvedor
No run `49142491644`, 34 testes passaram e dois falharam porque mantinham o contrato do antigo
provedor global. Com resolução por canal persistido, um canal Evolution sem provider habilitado
deve lançar `ProviderDisabled` (HTTP 503) e nunca cair para Mock. A simulação tem contrato
distinto: canais reais lançam `ChannelProviderMismatch` (HTTP 409) antes de resolver transporte.
Foram adicionados testes HTTP para ambos os status, cobertura SQL para resolução desabilitada e
para resolver que tenta rotular Mock como Evolution. Em qualquer falha, nenhuma mensagem Mock é
enviada. No run `49150708340`, os testes não chegaram a executar: Supabase descartável não iniciou
por colisão de porta host `54324`; quality, isolated-sql e infrastructure passaram. O novo SHA
deve ser acompanhado até todos os quatro jobs passarem.

## Auditoria de paridade
Matriz documentada em `docs/audits/2026-12-13-communication-homologation-production-parity.md`.
O código aponta `KOINON_WHATSAPP_CENTER_UI_ENABLED` como gate da entrada/rota da nova Central;
`KOINON_AI_CONNECT_ENABLED` mostra Connect na sidebar e está forçado `false` pelo preflight de
produção. Os valores efetivos de homologação/produção não foram consultados. A auditoria também
registra que planos não implementam entitlements de módulos, que desligar IA não desliga o Connect
determinístico, e que UI Center, backend, schema e provedor têm dependências separadas.

## Bloqueios
Browser CLI do host não consegue iniciar browser instalado; sem VPS nem perfil pessoal. Os testes
PostgreSQL de isolamento/RLS precisam da stack descartável do CI.

## Fase 02 — conexão Evolution real (em andamento)

Base de trabalho: SHA `23fa9eab6ef83d22f0a981320b8bdd03e746432e`, PR #24 draft. Mudanças locais
acrescentam QR Evolution transitório, polling status, número conectado, reconexão/desconexão,
pausa operacional atômica, flags seguras no perfil opt-in WA-LAB e migration aditiva para número
e pause. O `ChannelService` e ledger/idempotência existentes continuam a autorizar envio; Cloud
outbox/campanhas não foram alterados. Webhooks da Meta e Evolution continuam independentes.

Runbook manual novo: `docs/operations/wa02-evolution-real-homologation.md`. Stack `deploy/evolution`
usa imagem Evolution, Redis e PostgreSQL com digests, sem portas publicadas, redes privadas para
dados, saída Evolution separada com requisito de firewall; rollback não remove volumes. Perfil
real de HML mantém Mock e simulação false na API e web; seletor global fica só por compatibilidade
e não escolhe canal. Connect AI permanece inalterado.

Validação local concluída: pytest backend inteiro passou nos testes executáveis; os testes que
precisam da stack PostgreSQL foram ignorados porque Docker não está instalado. Ruff e mypy
passaram. `pnpm run typecheck`, ESLint (focos alterados), Vitest focado da Central (33/33) e
`pnpm run build` passaram. Vitest completo teve 69/70 arquivos e 327 testes aprovados, 2 skip e
1 suíte falhou ao iniciar o servidor Flask sintético na janela fixa de 5 s; a sonda manual
do mesmo fixture alcançou `/health/live` em 200 após cerca de 4,5 s. Não houve falha nos
módulos WhatsApp. Playwright
`tests/design-system.spec.ts` passou 13/13, incluindo teclado, mobile 320/390, desktop 1440 e
diálogo; `tests/mobile-navigation.spec.ts` passou o pareamento mobile. A jornada inteira da
Central/Mock foi pulada por falta das envs/stack Supabase sintética. Compose YAML, scripts Bash,
Python de política e `git diff --check` foram validados localmente.

Docker não existe neste host; migrations/RLS/PostgreSQL e política de infraestrutura ficam para
os jobs do CI. Pareamento/envio real continuam pendentes do operador; nenhuma migration remota,
VPS, Supabase remoto, merge ou deploy foi executado.


## Correção de migration — CI Fase 02
O run `49165039032` confirmou que Auth/PostgreSQL descartáveis falharam antes dos testes: a migration Evolution usava versão já ocupada por `manager_congregations`, causando duplicate key em `schema_migrations`. Renomeada aditivamente para `20261224120000_whatsapp_evolution_connection.sql`; referências no runbook e design foram atualizadas. Aguardando CI do novo SHA. Nenhuma migration foi executada remotamente.

O run `49165788701` passou em `quality`, `isolated-sql` e `infrastructure`. Após corrigir a colisão, `auth-stack-smoke` aplicou migrations e concluiu o seed; falhou no teste SQL de reconciliação porque o cenário reservava uma mensagem após marcar o canal como `failed`. A guarda nova rejeita esse envio sem canal conectado. Ajustado o teste para afirmar essa rejeição e criar a mensagem travada em um canal substituto explicitamente conectado, mantendo a verificação de reconciliação para `delivery_unknown`. Novo run aguardado.

No run `49166603149`, o único job falho (8 casos) foi a suite sintética PX 05: o diálogo usa o contrato `refresh` para polling (`POST /refresh`), mas o fixture contabilizava apenas `get`, enquanto seu `refresh` retornava imediatamente sem instrumentação. Alinhado o adapter fake para que `get` e `refresh` compartilhem o polling controlado; contadores, delays, cancelamento e estados seguem exercitados. São testes sem WhatsApp real. Novo CI em andamento.

No run `49168248677`, fixture alinhada e 23 de 26 casos PX 05 passaram. Os 3 restantes codificavam contratos antigos (poll a cada 3 s, texto “Código expirado.” e >50 chamadas); a implementação vigente usa intervalo de 6 s, mensagem explicativa de QR expirado e máximo de 50 consultas em cinco minutos. Atualizadas as expectativas para estes limites, sem reduzir a cobertura funcional.

No run `49169198747`, fixture instrumentada, as migrations, testes SQL, suites anteriores do Playwright e os outros três jobs passaram. A suite de pareamento ficou em 24/26: duas asserções ainda esperavam o rótulo antigo `Expira em…`, embora a interface informe `Esta tela ocultará o QR Code em…`. Atualizadas ambas as localizações para o texto vigente, mantendo a prova do temporizador. O teste do limite máximo também passou (exatamente 50 consultas). Novo CI aguardado.

O run `49170195706` passou na suite de pareamento e nas demais etapas anteriores; os testes PostgreSQL do WhatsApp revelaram oito expectativas antigas. Os cenários de reserva agora conectam explicitamente canais antes de iniciar mensagens (o gate exige `connected`); o caso Evolution sem provider confirma `ProviderDisabled` em `disconnect` e mantém o último estado remoto, conforme o teste unitário e o contrato fail-closed do commit `5914e6c`. Também corrigido o destructuring de dois tenants num teste. Novo CI em andamento.

## Fase 02B — compatibilidade do runtime Evolution

Base local: `3ba6ebeed63aaa995c648f3774f25f7661101e55`, PR #24 / branch `feature/evolution-commercial-integration`.

O Compose omite `CONFIG_SESSION_PHONE_VERSION` (removida antes da imagem 2.3.8), define `TELEMETRY_ENABLED=false`, corrige `DATABASE_SAVE_MESSAGE_UPDATE` e explicita a política de retenção de mensagens, updates, contatos, chats, histórico e labels como desligada. PostgreSQL mantém registros de instância; volume `evolution_instances` preserva os arquivos em `/evolution/instances`; Redis não é fonte de sessão. A raiz da Evolution continua read-only; a preparação de runtime do Prisma grava em volumes restritos `/evolution/prisma` e `/evolution/node_modules/.prisma`, exigidos por `db:deploy` e `prisma generate` reais. Sessões seguem em `/evolution/instances`; `/tmp` é tmpfs. Postgres usa volumes e tmpfs explícitos. Digest e isolamento de rede seguem fixados; WA-LAB não foi ligado.

`deploy/evolution/ci-smoke.sh` inicia os serviços Evolution 2.3.8, PostgreSQL e Redis reais, com rede de egress interna temporária e segredos sintéticos. Verifica saúde, volumes/sessão após recriação, sem portas, rootfs, capabilities, telemetria e flags de armazenamento; não pareia telefone nem envia mensagem. Foi incluído no job CI `evolution-runtime`. Runbook inclui geração local segura das credenciais e `docker compose config --quiet` para evitar renderizar segredos.

Docker/WSL não está disponível neste host; a validação de runtime usa o job real do GitHub Actions. Commits locais foram revisados e enviados sem force push à branch existente, e a descrição do PR #24 permanece em draft. O CI dos SHAs `e8d8df0`, `f7c0266`, `1aa8030` e `f765c2e` passou em `quality` e `isolated-sql`; os smokes Evolution identificaram configuração de tmpfs, troca de UID no Redis e escrita do Prisma no rootfs. O SHA `858f4fc` adicionou logs sintéticos redigidos; seu run ainda estava em execução na revisão. O SHA `f3a0810` montou os diretórios exigidos por `db:deploy` e `prisma generate`; a Evolution então subiu, mas a healthcheck de `/` falhou por consultar versão WhatsApp Web externa em rede CI isolada. A sonda em `/instance/fetchInstances` respondeu 500 porque não enviava `Origin`; o commit seguinte enviou a origem exata já configurada sem afrouxar CORS. O run completo `49286106968`, no SHA de runtime `b627cc5`, passou os cinco jobs. Uma falha intermediária do smoke era apenas a asserção que procurava tmpfs em `Mounts`; corrigida para consultar `HostConfig.Tmpfs` e testar escrita efetiva. Evolution, PostgreSQL e Redis reais ficaram saudáveis; a sonda autenticada retornou 200 e a persistência passou após recriação. O smoke não tem egress externo e não prova conectividade ao WhatsApp Web. Nenhuma pareação ou mensagem foi realizada. Nenhum deploy, merge, acesso à VPS, pareamento, envio, WA-LAB, migration remota ou alteração do Supabase remoto foi executada.

## Commercial Communication Center — campaign drafts and release readiness

Current work is on `feature/evolution-commercial-integration` / PR #24. The Communication Center is canonical at `/area/comunicacao`; `/area/comunicacao/central` redirects there. UI visibility (`KOINON_WHATSAPP_CENTER_UI_ENABLED`), draft creation (`KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED`), explicit send authorization (`KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED`) and the worker dispatcher (`KOINON_EVOLUTION_CAMPAIGNS_ENABLED` plus outbound/pilot gates) are separate controls. CI enables authorization only for an isolated synthetic test; homologation and production examples leave it off.

Migration `20261227120000_whatsapp_campaign_drafts.sql` stores manager-owned drafts outside the outbox. Saving or editing a draft cannot enqueue messages. Review recalculates eligibility; authorization requires explicit confirmation, rechecks eligibility, and atomically creates the campaign/outbox, then persists schedule instant and timezone. Evolution pilot, outbound, channel, organization, consent and worker gates remain in force. The migration has not been applied remotely.

The campaign UI provides provider selection, recipient search/filter/multi-select, all-by-filter, message/template composition, preview/review, schedule, draft edit/delete, history and pause/cancel controls. CI now includes authenticated synthetic draft tests, an isolated scheduled authorization journey, SQL/RLS checks, asynchronous fake-provider smoke and real Docker Compose overlay smoke. Screenshot artifacts are `campaign-center-desktop.png` and `campaign-center-mobile.png` from the authenticated Playwright job.

For approved homologation-only commands and rollback, see `docs/operations/communication-campaign-release.md`. Never deploy/merge, apply remote migrations, pair a real phone or send real messages without separate authorization. Host-local Docker is unavailable; the Docker integration proof must come from the CI `infrastructure`/campaign runtime job. A full local Vitest attempt had one intermittent Flask-fixture startup failure in `connect-ai.integration.test.ts`; rerun that file and inspect the GitHub CI before reporting green.

CI run 49418607181 applied the migration then stopped at the existing identity FK-count assertion: campaign authorization adds one validated canonical FK. Updated the expected count and explanation from 33 to 34. Its separate infrastructure job was still running during review; rerun full CI after the fix to validate WhatsApp SQL, authenticated Playwright, Docker overlay and async provider smoke.

CI run 49419285091 then reached `whatsapp_messaging.sql` and caught an invalid draft-review fixture: its selected synthetic person shared a phone with another row, so the secure eligibility check correctly excluded it. Changed the fixture to the unique synthetic recipient and set its `comunicados` consent explicitly. Focused PostgreSQL execution remains for the next CI; no policy was weakened.

CI run 49420502226 passed migration/SQL and reached the authenticated campaign draft flow. Playwright failed only because its empty-history assertion scoped to the header row rather than the history section content. The locator now checks the containing campaign-history section; rerun authenticated browser CI and verify screenshots.

Follow-up: the campaign history test supports empty history by scoping to the card containing its heading. The beta-manager test checks the safe fallback to the manager's authorized organization and confirms the alpha draft is absent. The disposable schedule fixture grants its current CI role membership in `koinon_whatsapp_gateway`; no application grant changed. The schedule login allows 20 seconds for the local stack (CI #345 passed the authorized synthetic schedule). The six-tab keyboard test now uses the last tab for both End and ArrowLeft wrap and checks six roving-tabindex values. Playwright clears `test-results` on each invocation, so campaign desktop/mobile captures are copied to durable `px-audit/campaigns` immediately after their suite.
## Salmo23 — logout do painel administrativo
- A sidebar de `/platform` mostra o e-mail canônico do administrador e a função "Administrador da plataforma", com ação "Sair da conta" reutilizando `LogoutButton` e o Server Action `signOut` existente (Supabase/Firebase e limpeza de cookies).
- O teste `tests/px06-access.spec.ts` cobre logout, bloqueio de rota após logout, histórico do navegador, novo login e visibilidade móvel. Sem mudanças em usuários, permissões, migrations, Supabase ou deploy.
- Validação local neste worktree: `npm ci`, `npm run typecheck`, `npm run lint -- --no-warn-ignored` e os testes focados de autenticação/autorização passaram. `npm run test:e2e -- tests/px06-access.spec.ts --workers=1` foi executado, mas os 7 testes foram ignorados porque Docker e a pilha Supabase sintética não estão disponíveis neste ambiente. O job `auth-stack-smoke` do CI prepara a pilha e deve validar o teste novo.
Follow-up: campaign tests now cover empty history, beta-to-alpha tenant fallback, synthetic schedule authorization, and the full six-tab keyboard cycle. CI #346 passed these campaign/schedule/keyboard journeys, then failed `px05-central-disabled`: `reuseExistingServer` reused a Next dev server started by the prior keyboard suite with the Communication Center flag enabled. The workflow now stops and verifies the old Next process is gone before launching the flag-off test, preserving that test and its assertions. Campaign desktop/mobile screenshots are copied into persistent `px-audit/campaigns` before later Playwright invocations clear `test-results`. Rerun full CI after this isolation fix.
