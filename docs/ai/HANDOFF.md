# Handoff entre agentes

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