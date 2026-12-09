---
name: koinon-database
description: Write or review Koinon Supabase/PostgreSQL migrations, RLS policies, SQL functions, seeds and SQL tests, and run them only in a disposable local stack. Use when a change touches supabase/migrations, supabase/tests, supabase/seed.sql or database grants. Not for UI work or Flask-only changes; pair with koinon-security for any auth, RLS or tenant rule.
---

# Koinon Database

## Read first

Read only what applies: `docs/architecture/README.md`, the relevant ADRs in `docs/architecture/adr/` (identity: `0015-canonical-identity.md`), `docs/security/firebase-supabase-security.md`, and the `supabase/tests/*.sql` files that cover the tables you are changing. To see how a migration is exercised, find it in `.github/workflows/ci.yml` (jobs `auth-stack-smoke` and the isolated AI RLS job) with a targeted search. Do not read the whole workflow.

## Rules

- Never edit an applied migration. Add a new file, `supabase/migrations/<UTC yyyymmddHHMMSS>_<scope>.sql`, in dependency order. A rollback is a new migration.
- Never apply migrations, change grants, add issuers or run SQL against a hosted Supabase project. Only the local CLI stack (`supabase start`) or the CI disposable stack.
- `supabase/seed.sql` is local only. Never copy it to a hosted environment.
- Every table that holds organization data has RLS enabled and is scoped by active membership and role. Private schemas (`koinon_private`) get no client grants.
- `SECURITY DEFINER` functions set `search_path`, validate the caller and organization, and are not granted to `anon`.
- Add or extend a SQL test in `supabase/tests/` with negative cases: no membership, wrong organization, disabled identity, wrong issuer. Use synthetic data only.
- Report lock impact (`ACCESS EXCLUSIVE`, `VALIDATE`) for DDL on large or hot tables.

## Verify

Run the narrowest check: `psql -v ON_ERROR_STOP=1 ... -f supabase/tests/<file>.sql` against the local stack, or rely on the CI run and record its URL. If no stack is available, say so. Do not claim it passed.
