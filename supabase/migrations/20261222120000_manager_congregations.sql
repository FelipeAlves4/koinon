-- Manager self-service for congregations (own organization only). Reuses public.congregations (city/state/active already exist).
-- Never deletes: deactivation keeps the row so people, visits and history keep their reference. Only role 'gestor' of THAT organization may write;
-- leaders, collaborators, members, other churches and anonymous callers are refused. Every change is audited (actor identity, never free text).
create table public.congregation_audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  congregation_id uuid not null,
  actor_id uuid not null references koinon_private.identities(id),
  action text not null check (action in ('created','updated','activated','deactivated')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (organization_id, congregation_id) references public.congregations(organization_id, id)
);
create index congregation_audit_log_org_idx on public.congregation_audit_log(organization_id, created_at desc);
alter table public.congregation_audit_log enable row level security;
revoke all on public.congregation_audit_log from public, anon, authenticated;
grant select on public.congregation_audit_log to authenticated;
create policy congregation_audit_manager_read on public.congregation_audit_log
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));

create function public.manager_save_congregation(p_organization_id uuid, p_congregation_id uuid, p_name text, p_city text default null, p_state text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := trim(p_name); v_action text;
begin
  if not koinon_private.has_active_membership(p_organization_id, 'gestor') then raise exception 'congregation denied'; end if;
  if v_name is null or char_length(v_name) not between 1 and 160
     or (p_city is not null and char_length(trim(p_city)) > 100)
     or (p_state is not null and trim(p_state) <> '' and trim(p_state) !~ '^[A-Za-z]{2}$') then raise exception 'invalid congregation data'; end if;
  perform pg_advisory_xact_lock(hashtextextended('congregation:' || p_organization_id::text, 0));
  if exists (select 1 from public.congregations c where c.organization_id = p_organization_id and lower(trim(c.name)) = lower(v_name) and c.id is distinct from p_congregation_id) then
    raise exception 'duplicate congregation';
  end if;
  if p_congregation_id is null then
    insert into public.congregations(organization_id, name, city, state, active)
      values (p_organization_id, v_name, nullif(trim(p_city), ''), nullif(upper(trim(p_state)), ''), true) returning id into v_id;
    v_action := 'created';
  else
    update public.congregations set name = v_name, city = nullif(trim(p_city), ''), state = nullif(upper(trim(p_state)), ''), updated_at = now()
      where id = p_congregation_id and organization_id = p_organization_id returning id into v_id;
    if v_id is null then raise exception 'congregation not found'; end if;
    v_action := 'updated';
  end if;
  insert into public.congregation_audit_log(organization_id, congregation_id, actor_id, action, details)
    values (p_organization_id, v_id, koinon_private.current_identity_id(), v_action, jsonb_build_object('name', v_name));
  return v_id;
end$$;

create function public.manager_set_congregation_active(p_organization_id uuid, p_congregation_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not koinon_private.has_active_membership(p_organization_id, 'gestor') or p_congregation_id is null or p_active is null then raise exception 'congregation denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended('congregation:' || p_organization_id::text, 0));
  update public.congregations set active = p_active, updated_at = now()
    where id = p_congregation_id and organization_id = p_organization_id and active is distinct from p_active;
  if not found then
    if not exists (select 1 from public.congregations where id = p_congregation_id and organization_id = p_organization_id) then raise exception 'congregation not found'; end if;
    return;   -- already in the requested state: idempotent, nothing audited
  end if;
  insert into public.congregation_audit_log(organization_id, congregation_id, actor_id, action, details)
    values (p_organization_id, p_congregation_id, koinon_private.current_identity_id(), case when p_active then 'activated' else 'deactivated' end, '{}'::jsonb);
end$$;

revoke all on function public.manager_save_congregation(uuid, uuid, text, text, text) from public, anon;
revoke all on function public.manager_set_congregation_active(uuid, uuid, boolean) from public, anon;
grant execute on function public.manager_save_congregation(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.manager_set_congregation_active(uuid, uuid, boolean) to authenticated;
