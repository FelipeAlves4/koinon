# Commercial RC2: member access reactivation (incremental over RC1)

Base installed: RC1 `9dc056aa75162a96a7fbae1f29c2853d983757e8` (tag `hml-commercial-rc1-9dc056a`, unchanged, never rewritten).
RC2 = RC1 + hotfix only. No redesign, no new features. Generic bundle/import procedure: `homologation-incremental-update.md`.

## Root cause
`revoke_member_access` only sets `member_access.revoked_at`; the request stays `approved`, so `review_member_access` returned early and `request_member_access` returned the stale status. Nothing cleared `revoked_at`, and the manager panel listed neither revoked members nor a way back.

## What changes
- **Database (one additive migration):** `supabase/migrations/20261223120000_rc1_member_reactivation.sql`: new `public.reactivate_member_access(uuid,uuid)`; audit action `reactivated` added to the check constraint; `request_member_access` returns `revoked` for revoked members (no self-reactivation by an old invitation).
- **Frontend (Next.js):** `src/app/area/membros/{actions.ts,page.tsx}` ("Acessos revogados" + "Reativar acesso"), `src/app/convite/member-actions.ts`.
- **Backend (Flask): unchanged. Infrastructure scripts, Compose, Dockerfile: unchanged.**
- **CI/tests:** `.github/workflows/ci.yml` (adds the SQL lifecycle test; nothing removed), `supabase/tests/rc1_member_reactivation.sql`, `tests/member-experience-auth.spec.ts`, `src/lib/member-reactivation-migration.test.ts`.

## Security properties (verified in CI by the SQL test)
SECURITY DEFINER with `search_path=''`; EXECUTE revoked from PUBLIC/anon, granted to authenticated only; gestor of the target organization only; never on oneself; active organization and non-archived person required; same row reactivated (same identity, person, history; no delete/recreate); one audit row per effective reactivation; repeated or concurrent calls: the loser waits on the row lock, re-checks `revoked_at` and is rejected. RLS and grants of every table are unchanged.

## Deploy (homologation, after approval; nothing is done by this document)
1. On the dev machine create the incremental bundle `RC1..RC2 tag` and follow `homologation-incremental-update.md` (SHA-256 check, `import-bundle.sh`).
2. Back up the database as in the RC1 runbook, then apply the single new migration through the normal migration path.
3. Rebuild/restart only the web (Next.js) service. Flask is unchanged.
4. Smoke: gestor revokes a test member, sees them in "Acessos revogados", clicks "Reativar acesso"; the member (open session and new login) reaches `/comunidade`.

## Rollback
- Application: redeploy tag `hml-commercial-rc1-9dc056a` (RC1 never calls the new function; the extra audit value and function are inert for RC1). **This is the recommended rollback; leave the migration in place.**
- Database (only if mandatory, and only while no `reactivated` audit rows exist, otherwise the constraint cannot be restored): `drop function public.reactivate_member_access(uuid,uuid);` then re-create `request_member_access` from `20261217150000_member_experience_01.sql` and restore the audit check without `'reactivated'`. Reactivated members keep their data; revoking again is always possible.
