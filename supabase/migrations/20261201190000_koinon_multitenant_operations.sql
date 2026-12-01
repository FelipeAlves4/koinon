-- REVIEW REQUIRED: local-only. Never apply without RLS and RPC review.
-- No user is promoted by this migration. platform_administrators must be seeded by a controlled DBA process.
create table public.platform_administrators (user_id uuid primary key references auth.users(id) on delete restrict,active boolean not null default true,created_at timestamptz not null default now());
create table public.platform_audit_log (id uuid primary key default gen_random_uuid(),actor_user_id uuid not null references auth.users(id),action text not null check(action in ('organization_created','organization_status_changed','congregation_created','membership_assigned','membership_revoked')),organization_id uuid references public.organizations(id),target_user_id uuid references auth.users(id),details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
alter table public.platform_administrators enable row level security;alter table public.platform_audit_log enable row level security;
revoke all on public.platform_administrators,public.platform_audit_log from public,anon,authenticated;
grant select on public.platform_administrators,public.platform_audit_log to authenticated;
create policy platform_admin_self_read on public.platform_administrators for select to authenticated using(user_id=(select auth.uid()) and active and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy platform_admin_audit_read on public.platform_audit_log for select to authenticated using(exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active) and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');

alter table public.organizations add column status text not null default 'active' check(status in ('active','suspended','pending'));
alter table public.organizations add column updated_at timestamptz not null default now();

-- Suspended and pending tenants disappear from every operational read, even when a membership remains active.
drop policy own_membership on public.organization_memberships;
create policy own_membership on public.organization_memberships for select to authenticated using(user_id=(select auth.uid()) and active and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false' and exists(select 1 from public.organizations o where o.id=organization_memberships.organization_id and o.status='active'));
drop policy own_organization on public.organizations;
create policy own_organization on public.organizations for select to authenticated using(status='active' and exists(select 1 from public.organization_memberships m where m.organization_id=organizations.id and m.user_id=(select auth.uid()) and m.active) and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
do $$ declare t text; begin foreach t in array array['congregations','people','communication_preferences','campaigns','campaign_recipients','visits','journeys'] loop execute format('drop policy manager_read on public.%I',t);execute format($p$create policy manager_read on public.%I for select to authenticated using(coalesce((select auth.jwt()->>'is_anonymous'),'false')='false' and exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=%I.organization_id and m.user_id=(select auth.uid()) and m.active and m.role='gestor' and o.status='active'))$p$,t,t);end loop;end $$;

-- Administrators see only administrative structure, never pastoral/customer tables.
grant select on public.organizations,public.congregations,public.organization_memberships to authenticated;
create policy platform_admin_org_read on public.organizations for select to authenticated using(exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active) and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy platform_admin_congregation_read on public.congregations for select to authenticated using(exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active) and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy platform_admin_membership_read on public.organization_memberships for select to authenticated using(exists(select 1 from public.platform_administrators a where a.user_id=(select auth.uid()) and a.active) and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
revoke insert,update,delete on public.organizations,public.congregations,public.organization_memberships from authenticated;

-- The only membership mutation path: atomic, non-anonymous, audited, and cannot grant the actor access.
create or replace function public.assign_organization_membership(p_organization_id uuid,p_target_user_id uuid,p_role text,p_active boolean default true) returns void language plpgsql security definer set search_path=public,auth as $$ begin
 if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'authenticated non-anonymous session required'; end if;
 if not exists(select 1 from public.platform_administrators where user_id=auth.uid() and active) then raise exception 'platform administrator required'; end if;
 if p_target_user_id=auth.uid() then raise exception 'self-assignment is forbidden'; end if;
 if p_role not in ('gestor','lider','colaborador') then raise exception 'invalid role'; end if;
 if not exists(select 1 from public.organizations where id=p_organization_id) then raise exception 'organization not found'; end if;
 insert into public.organization_memberships(organization_id,user_id,role,active) values(p_organization_id,p_target_user_id,p_role,p_active) on conflict(organization_id,user_id) do update set role=excluded.role,active=excluded.active;
 insert into public.platform_audit_log(actor_user_id,action,organization_id,target_user_id,details) values(auth.uid(),'membership_assigned',p_organization_id,p_target_user_id,jsonb_build_object('role',p_role,'active',p_active));
end $$;
revoke all on function public.assign_organization_membership(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.assign_organization_membership(uuid,uuid,text,boolean) to authenticated;

-- Organization/congregation writes are intentionally deferred; no arbitrary Data API write policy is granted.
