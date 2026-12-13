# Handoff entre agentes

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

## Bloqueios
Browser CLI do host não consegue iniciar browser instalado; sem VPS nem perfil pessoal. Os testes
PostgreSQL de isolamento/RLS precisam da stack descartável do CI.
