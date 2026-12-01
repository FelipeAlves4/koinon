-- REVIEW REQUIRED: local-only migration. Do not apply until RLS review is approved.
-- Global platform administrators are explicit records; no auth metadata grants access.
create table public.platform_administrators (
  user_id uuid primary key references auth.users(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.platform_administrators enable row level security;
revoke all on public.platform_administrators from public, anon, authenticated;
grant select on public.platform_administrators to authenticated;
create policy platform_admin_self_read on public.platform_administrators for select to authenticated using (user_id=(select auth.uid()) and active);

alter table public.organizations add column status text not null default 'active' check (status in ('active','suspended','pending'));
alter table public.organizations add column updated_at timestamptz not null default now();

-- Global administrators manage tenant structure only. They receive no policy on people, journeys, visits, campaigns or preferences.
grant select,insert,update on public.organizations,public.congregations,public.organization_memberships to authenticated;
create policy platform_admin_org_read on public.organizations for select to authenticated using (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active));
create policy platform_admin_org_write on public.organizations for all to authenticated using (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active)) with check (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active));
create policy platform_admin_congregation_manage on public.congregations for all to authenticated using (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active)) with check (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active));
create policy platform_admin_membership_manage on public.organization_memberships for all to authenticated using (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active)) with check (exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active));

-- Application writes remain intentionally blocked pending field-level validation and dedicated action tests.
