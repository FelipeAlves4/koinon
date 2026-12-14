# Handoff entre agentes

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
Codex (GPT-6), 2026-12-12.

## Commit de referência
Branch `hotfix/unified-authentication`, criada da `main` consolidada em `8d88dee545191a35a48b14e73278e8db1be958f2` (RC2). Produção permanece em `3cb6d330b6e2ba1e14f3feae1a3bc29118a37461`.

## Última entrega
Unificação da página `/login`: formulário único Supabase e senha, botão para mostrar senha, recuperação Supabase e botão Google opcional pelo Firebase/broker existente quando as flags/provedor estiverem configurados. Facebook e formulários Firebase paralelos foram removidos da página comercial; não há fallback automático nem associação por e-mail. Callback Supabase limpa cookies Firebase antigos. Relatório: `docs/reviews/hotfix-unified-authentication.md`.

`vercel.json` da main desabilitava auto-deploy apenas para `docs/rc2-go-live`; regra específica `hotfix/unified-authentication: false` foi adicionada para evitar deployment/preview automático deste hotfix. A configuração de `main` e do ambiente hospedado não foi alterada.

## Testes aprovados localmente
Instalação de dependências via `pnpm install --lockfile=false --ignore-scripts` (sem alterar lockfile; versões dentro das faixas do `package.json`, portanto CI com `npm ci` ainda é necessário).

- `pnpm exec tsc --noEmit` — passou.
- `pnpm exec eslint` nos arquivos alterados — passou.
- Vitest focado em autenticação/recuperação: 6 arquivos, 39 testes passaram.
- `pnpm exec playwright test -c playwright.firebase.config.ts` — 6 testes passaram em desktop/mobile usando fixtures locais; Google foi verificado como botão habilitado, sem credenciais/projeto real.
- Inspeção com `playwright-cli` local: uma forma em 1280 e 390 px; sem overflow. Revisão não prova Google real ou todas as larguras/dispositivos.

No primeiro CI do PR, typecheck/lint/testes/build, `isolated-sql` e infraestrutura passaram. `auth-stack-smoke` encontrou ambiguidade no locator legado `getByLabel("Senha")`: o nome acessível do novo toggle continha “senha”. O toggle foi ajustado para nome “Mostrar”/“Ocultar”. A execução seguinte então avançou e encontrou que os testes existentes localizam o submit por “Entrar com segurança”; a página mantém o CTA visível “Entrar” e agora oferece esse nome acessível compatível. O teste novo de UI também foi atualizado para validar ambos os nomes. `quality`, `isolated-sql` e infraestrutura passaram novamente; `auth-stack-smoke` será reexecutado após esse ajuste.

## Decisões e limites
- Supabase continua como entrada de e-mail/senha e UUID canônico para contas existentes.
- Google permanece no fluxo Firebase explicitamente selecionado, que usa `(provider, issuer, subject)` e não vincula por e-mail. Não usar Supabase OAuth nesta tela: o Supabase documenta linking automático por e-mail OAuth.
- Flags reais do Firebase na produção não foram consultadas e não há logs das tentativas falhas; a causa anterior não pode ser confirmada. Os defaults versionados são `false`.
- Antes de aprovar, confirmar que Firebase-password não está ativo para usuários existentes em produção, ou definir compatibilidade. O produto não teve alteração de usuários, senhas, privilégios, migrations ou RLS.

## Próxima ação
Reexecutar e revisar CI do PR #23 em https://github.com/FelipeAlves4/koinon/pull/23. Sem merge/deploy automático. Um futuro merge em `main` segue o comportamento de deploy configurado para `main` e requer autorização separada.

## Salmo23 — logout do painel administrativo
- A sidebar de `/platform` mostra o e-mail canônico do administrador e a função "Administrador da plataforma", com ação "Sair da conta" reutilizando `LogoutButton` e o Server Action `signOut` existente (Supabase/Firebase e limpeza de cookies).
- O teste `tests/px06-access.spec.ts` cobre logout, bloqueio de rota após logout, histórico do navegador, novo login e visibilidade móvel. Sem mudanças em usuários, permissões, migrations, Supabase ou deploy.
- Validação local neste worktree: `npm ci`, `npm run typecheck`, `npm run lint -- --no-warn-ignored` e os testes focados de autenticação/autorização passaram. `npm run test:e2e -- tests/px06-access.spec.ts --workers=1` foi executado, mas os 7 testes foram ignorados porque Docker e a pilha Supabase sintética não estão disponíveis neste ambiente. O job `auth-stack-smoke` do CI prepara a pilha e deve validar o teste novo.
