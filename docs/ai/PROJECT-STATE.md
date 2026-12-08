# Estado do projeto

Atualizado em 2026-12-08. Atualizar quando arquitetura, módulos, flags, restrições ou a próxima tarefa mudarem.

## Arquitetura

- **Web/BFF**: Next.js 16.4.6 App Router e React 19, em `src/app`, `src/components`, `src/domain`, `src/repositories`, `src/lib` e `src/proxy.ts`. Antes de mudar código Next, consultar `node_modules/next/dist/docs/`.
- **Backend**: Flask em `backend/app`, com testes em `backend/tests` (pytest, ruff, mypy).
- **Dados**: Supabase Postgres com RLS. São 17 migrations em `supabase/migrations`, testes SQL em `supabase/tests` e seed só local.
- **Identidade**: Supabase Auth é operacional. O UUID canônico (`koinon_private.identities`) vem de AUTH-01A/B.1. AUTH-01B.2 adicionou o broker de menor privilégio (`koinon_identity_broker`), o provisionamento Firebase e o vínculo verificado (Flask `/api/v1/identity/*`). Firebase Auth segue desativado e o adapter Firebase Admin real ainda não existe.
- **Infra**: `docker-compose.yml` com Flask, Redis, RabbitMQ e Celery. O CI (`.github/workflows/ci.yml`) roda frontend, Flask, infraestrutura, RLS isolada de IA e `auth-stack-smoke` (stack Supabase descartável + Playwright).
- **Referências**: `docs/ARCHITECTURE.md`, `docs/architecture/` (ADRs e contratos), `docs/SECURITY.md`, `docs/product/product-roadmap.md`.

## Branch

O trabalho atual está em `codex/koinon-product-evolution`. Não fazer merge sem pedido explícito.

## Módulos existentes

Workspace com Pessoas 2.0, Care, Flow, Connect (WhatsApp Cloud, memória de IA, telemetria) e os ambientes de demonstração (`DemoProvider`/LocalStorage, só para demo). A evidência de cada fase fica em `docs/evidence/`.

## Feature flags (padrão `false` em `.env.example`)

`FIREBASE_AUTH_ENABLED`, `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED`, `WHATSAPP_CLOUD_ENABLED`, `WHATSAPP_OUTBOUND_ENABLED`, `KOINON_GEMINI_REAL_ENABLED`, `KOINON_VISITORS_READ_ENABLED` e `KOINON_AI_CONNECT_ENABLED`. Nenhuma deve ser ativada sem pedido explícito.

## Restrições

Não alterar Supabase/Firebase remotos, VPS ou Vercel. Não aplicar migrations hospedadas, fazer deploy ou merge. Não editar migrations já aplicadas. Não transmitir dados de membros. O issuer Firebase só é habilitado por operador, depois de AUTH-01C.

## Próxima tarefa

**AUTH-01B.3**: sessões Next/Flask/Connect com identidade canônica. Ver `docs/design/auth-01b2-implementation.md` (limitações) e `docs/design/auth-01b-implementation.md`. AUTH-01C (homologação real, adapter Firebase Admin e login do broker) exige operador humano.
