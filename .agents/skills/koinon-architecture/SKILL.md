---
name: koinon-architecture
description: Inspect or change Koinon's frontend, Flask backend, service boundaries, data flow, integrations, or architecture records without inventing infrastructure. Use for architecture decisions, refactoring, new service boundaries, and ADR/C4 work.
---

# Koinon Architecture

## Read first

Read `docs/ARCHITECTURE.md`, `docs/architecture/README.md`, relevant ADRs, `package.json`, and the affected source. Confirm current implementation before relying on a roadmap or planned component.

## Boundaries

- Next.js App Router is the web application and BFF boundary. Follow the installed Next.js version's local documentation for changed APIs.
- Flask/backend, Supabase, Firebase, Redis, RabbitMQ/Celery and AI Gateway are used only where the repository and current ADRs show them. Do not assume a service is deployed or available because it appears in a plan.
- Keep domain logic separate from UI and provider-specific code. Use existing repository, action, route and service patterns before adding a new abstraction.
- Apply SOLID as a reason to reduce real coupling, not as a requirement to create interfaces or layers for every module.
- For structural changes, use a small C4 context/container/component view when it clarifies boundaries; record consequential decisions as a concise ADR with context, decision, alternatives and consequences.
- Do not couple functional Fase 03B work to optional visual refinements.

## Change discipline

Do not change authentication, RLS, schema, business rules, integrations, migrations, production resources, or queue semantics as an incidental refactor. Route such changes through `koinon-security` and the relevant ADR. Preserve API contracts and verify affected callers.
