-- REVIEW REQUIRED: local-only; no user is promoted by this migration.
create schema if not exists koinon_private;
revoke all on schema koinon_private from public;
grant usage on schema koinon_private to authenticated;

create table public.platform_administrators (user_id uuid primary key references auth.users(id) on delete restrict,active boolean not null default true,created_at timestamptz not null default now());
create table public.platform_audit_log (id uuid primary key default gen_random_uuid(),actor_user_id uuid not null references auth.users(id),action text not null check(action in ('membership_assigned','membership_revoked')),organization_id uuid references public.organizations(id),target_user_id uuid references auth.users(id),details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
alter table public.platform_administrators enable row level security;alter table public.platform_audit_log enable row level security;
revoke all on public.platform_administrators,public.platform_audit_log from public,anon,authenticated;
grant select on public.platform_administrators,public.platform_audit_log to authenticated;
alter table public.organizations add column status text not null default 'active' check(status in ('active','suspended','pending'));
alter table public.organizations add column updated_at timestamptz not null default now();

-- These helpers read base tables as their owner, so no RLS policy queries a table that queries it back.
create or replace function koinon_private.is_non_anonymous() returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')='false'$$;
create or replace function koinon_private.is_active_organization(p_organization_id uuid) returns boolean language sql stable security definer set search_path='' as $$select koinon_private.is_non_anonymous() and p_organization_id is not null and exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=p_organization_id and m.user_id=auth.uid() and m.active and o.status='active')$$;
create or replace function koinon_private.has_active_membership(p_organization_id uuid,p_role text default null) returns boolean language sql stable security definer set search_path='' as $$select koinon_private.is_non_anonymous() and p_organization_id is not null and exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=p_organization_id and m.user_id=auth.uid() and m.active and o.status='active' and (p_role is null or m.role=p_role))$$;
create or replace function koinon_private.is_platform_administrator() returns boolean language sql stable security definer set search_path='' as $$select koinon_private.is_non_anonymous() and exists(select 1 from public.platform_administrators a where a.user_id=auth.uid() and a.active)$$;
revoke all on all functions in schema koinon_private from public,anon,authenticated;
grant execute on function koinon_private.is_non_anonymous() to authenticated;
grant execute on function koinon_private.is_active_organization(uuid) to authenticated;
grant execute on function koinon_private.has_active_membership(uuid,text) to authenticated;
grant execute on function koinon_private.is_platform_administrator() to authenticated;

create policy platform_admin_self_read on public.platform_administrators for select to authenticated using(user_id=auth.uid() and koinon_private.is_platform_administrator());
create policy platform_admin_audit_read on public.platform_audit_log for select to authenticated using(koinon_private.is_platform_administrator());

-- No circular policy dependency: each policy delegates base-table checks to koinon_private.
drop policy own_membership on public.organization_memberships;
create policy own_membership on public.organization_memberships for select to authenticated using(user_id=auth.uid() and active and koinon_private.is_active_organization(organization_id) and koinon_private.is_non_anonymous());
drop policy own_organization on public.organizations;
create policy own_organization on public.organizations for select to authenticated using(status='active' and koinon_private.has_active_membership(id,null));
do $$ declare t text;begin foreach t in array array['congregations','people','communication_preferences','campaigns','campaign_recipients','visits','journeys'] loop execute format('drop policy manager_read on public.%I',t);execute format('create policy manager_read on public.%I for select to authenticated using(koinon_private.has_active_membership(organization_id,''gestor''))',t);end loop;end $$;

-- Administrative reads exclude all pastoral/customer tables.
grant select on public.organizations,public.congregations,public.organization_memberships to authenticated;
create policy platform_admin_org_read on public.organizations for select to authenticated using(koinon_private.is_platform_administrator());
create policy platform_admin_congregation_read on public.congregations for select to authenticated using(koinon_private.is_platform_administrator());
create policy platform_admin_membership_read on public.organization_memberships for select to authenticated using(koinon_private.is_platform_administrator());
revoke insert,update,delete on public.organizations,public.congregations,public.organization_memberships from authenticated;

-- Private atomic implementation. It is not in the Data API schema and rejects self/administrator targets.
create or replace function koinon_private.assign_membership(p_organization_id uuid,p_target_user_id uuid,p_role text,p_active boolean) returns void language plpgsql security definer set search_path='' as $$begin
 if not koinon_private.is_platform_administrator() then raise exception 'platform administrator required';end if;
 if p_organization_id is null or p_target_user_id is null or p_role is null or p_active is null then raise exception 'null argument';end if;
 if p_target_user_id=auth.uid() then raise exception 'self-assignment is forbidden';end if;
 if exists(select 1 from public.platform_administrators a where a.user_id=p_target_user_id) then raise exception 'administrator target forbidden';end if;
 if p_role not in ('gestor','lider','colaborador') then raise exception 'invalid role';end if;
 if not exists(select 1 from public.organizations o where o.id=p_organization_id) then raise exception 'organization not found';end if;
 if not exists(select 1 from auth.users u where u.id=p_target_user_id) then raise exception 'target user not found';end if;
 insert into public.organization_memberships(organization_id,user_id,role,active) values(p_organization_id,p_target_user_id,p_role,p_active) on conflict(organization_id,user_id) do update set role=excluded.role,active=excluded.active;
 insert into public.platform_audit_log(actor_user_id,action,organization_id,target_user_id,details) values(auth.uid(),case when p_active then 'membership_assigned' else 'membership_revoked' end,p_organization_id,p_target_user_id,jsonb_build_object('role',p_role,'active',p_active));
end$$;
revoke all on function koinon_private.assign_membership(uuid,uuid,text,boolean) from public,anon;
grant execute on function koinon_private.assign_membership(uuid,uuid,text,boolean) to authenticated;
-- Controlled public API: invoker wrapper has no privileged SQL; private schema cannot be called through PostgREST.
create or replace function public.assign_organization_membership(p_organization_id uuid,p_target_user_id uuid,p_role text,p_active boolean default true) returns void language sql security invoker set search_path='' as $$select koinon_private.assign_membership(p_organization_id,p_target_user_id,p_role,p_active)$$;
revoke all on function public.assign_organization_membership(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.assign_organization_membership(uuid,uuid,text,boolean) to authenticated;
