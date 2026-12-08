# Estado do projeto

Atualizado em 2026-12-08. Atualizar quando arquitetura, módulos, flags, restrições ou a próxima tarefa mudarem.

## Arquitetura

- **Web/BFF**: Next.js 16.4.6 App Router e React 19, em `src/app`, `src/components`, `src/domain`, `src/repositories`, `src/lib` e `src/proxy.ts`. Antes de mudar código Next, consultar `node_modules/next/dist/docs/`.
- **Backend**: Flask em `backend/app`, com testes em `backend/tests` (pytest, ruff, mypy).
- **Dados**: Supabase Postgres com RLS. São 22 migrations em `supabase/migrations`, testes SQL em `supabase/tests` e seed só local.
- **Identidade**: Supabase Auth é operacional. O UUID canônico (`koinon_private.identities`) vem de AUTH-01A/B.1. AUTH-01B.2 adicionou o broker de menor privilégio (`koinon_identity_broker`), o provisionamento Firebase e o vínculo verificado (Flask `/api/v1/identity/*`). AUTH-01B.3 adicionou o adapter Firebase Admin, a sessão SSR por ID token em cookie `HttpOnly`, a integração Next/Flask/Connect e a interface. AUTH-01C.1 adicionou revogação e idade máxima no resolvedor SQL, os dois logouts e o preflight de deploy. Firebase Auth segue desativado e sem homologação real.
- **Infra**: `docker-compose.yml` com Flask, Redis, RabbitMQ e Celery. O CI (`.github/workflows/ci.yml`) roda frontend, Flask, infraestrutura, RLS isolada de IA e `auth-stack-smoke` (stack Supabase descartável + Playwright).
- **Referências**: `docs/ARCHITECTURE.md`, `docs/architecture/` (ADRs e contratos), `docs/SECURITY.md`, `docs/product/product-roadmap.md`.

## Branch

O trabalho atual está em `launch/forms-qr-mvp` (de `launch/journey-builder-mvp`). Não fazer merge sem pedido explícito.

## Módulos existentes

Workspace com Pessoas 2.0, Care (inclui o construtor de jornadas 06B, `docs/design/product-evolution-06b-implementation.md`), Links de cadastro com QR em Pessoas (`docs/design/launch-sprint-02-forms-qr.md`), Flow, Connect (WhatsApp Cloud, memória de IA, telemetria) e os ambientes de demonstração (`DemoProvider`/LocalStorage, só para demo). A evidência de cada fase fica em `docs/evidence/`.

## Feature flags (padrão `false` em `.env.example`)

`FIREBASE_AUTH_ENABLED`, `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED`, `WHATSAPP_CLOUD_ENABLED`, `WHATSAPP_OUTBOUND_ENABLED`, `KOINON_GEMINI_REAL_ENABLED`, `KOINON_VISITORS_READ_ENABLED`, `KOINON_AI_CONNECT_ENABLED` `KOINON_FIREBASE_ADMIN_ENABLED` e `KOINON_PUBLIC_FORMS_ENABLED`. Nenhuma deve ser ativada sem pedido explícito.

## Restrições

Não alterar Supabase/Firebase remotos, VPS ou Vercel. Não aplicar migrations hospedadas, fazer deploy ou merge. Não editar migrations já aplicadas. Não transmitir dados de membros. O issuer Firebase só é habilitado por operador, depois de AUTH-01C.

## Próxima tarefa

**Lançamento controlado (12 e 13/12/2026)**: revisar 06B e Sprint 02 e planejar com o operador as duas migrations e o login do gateway de formulários. **AUTH-01C.2** segue com o operador (`docs/design/auth-01c1-preflight.md`).
