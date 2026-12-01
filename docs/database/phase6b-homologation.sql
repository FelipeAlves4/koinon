-- Run only in an isolated Supabase project, after applying the reviewed migration.
-- All mutations are rolled back. Replace UUIDs with fixture accounts created in that isolated project.
begin;
-- Expected: no rows for anonymous or inactive membership; suspended tenant is invisible operationally.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
set local request.jwt.claim.is_anonymous = 'false';
-- Create fixtures through a DBA-only setup before this transaction: active manager, platform admin, other user.
-- 1. As manager, select people from a different organization: expect 0 rows.
-- 2. Update organizations/memberships directly through Data API role: expect permission denied / 0 rows.
-- 3. As platform admin, call assign_organization_membership with auth.uid() as target: expect exception 'self-assignment is forbidden'.
-- 4. As anonymous authenticated token, call the RPC: expect exception 'authenticated non-anonymous session required'.
-- 5. Set fixture organization status='suspended'; manager reads memberships/people/journeys: expect 0 rows.
-- 6. As platform admin, read organizations and audit log: expect administrative rows only; people/journeys remain denied.
rollback;
