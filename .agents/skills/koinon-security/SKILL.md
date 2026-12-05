---
name: koinon-security
description: Review or implement authentication, authorization, tenant isolation, RLS, personal-data handling, Firebase/Supabase boundaries, webhooks, secrets, or AI function calls in Koinon. Use whenever a change can expose data or perform a privileged operation.
---

# Koinon Security

## Read first

Read `docs/SECURITY.md`, `docs/architecture/README.md`, and the authentication, authorization, RLS, and provider ADRs relevant to the code. Inspect the current call path and policy tests.

## Required reasoning

- Separate identity (who signed in), authorization (what they may do), organization scope (which tenant), and data minimization (which fields are needed).
- Treat client-supplied organization/person IDs as untrusted. Enforce organization membership and role on the trusted server/data-policy boundary for every read and mutation.
- Respect Supabase RLS and Firebase policy boundaries. Never use a service credential in browser code or bypass established policies for convenience.
- Keep secrets out of source, logs, screenshots, skill prompts, shell output and external services. Do not read `.env.local` values or transmit member data.
- Validate webhook authenticity, replay/idempotency and input shape using existing provider contracts.
- For AI tool/function calls, validate schema and authorization server-side, classify read vs write, require explicit confirmation for sensitive mutations, and report only the observed result. A generated response is not evidence of execution.
- Minimize personal/sensitive data in queries, logs, prompts and result payloads; avoid adding fields not needed by the task.

## Change discipline

Do not modify authentication, RLS, migrations, production state or provider credentials without explicit task scope. Add/update security tests for an authorized code change; verify tenant isolation and negative cases. If a boundary is unclear, report the exact gap instead of assuming access.
