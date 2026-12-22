-- FIN-A: isolated financial storage, permissions and member-facing Pix projection.
-- No WhatsApp, payment provider or production configuration is involved.
create table public.finance_activation (
  organization_id uuid primary key references public.organizations(id),
  activated_by uuid not null references koinon_private.identities(id),
  activated_at timestamptz not null default now()
);

create table public.finance_access (
  organization_id uuid not null references public.organizations(id),
  identity_id uuid not null references koinon_private.identities(id),
  role text not null check (role in ('administrador_financeiro','tesoureiro','leitor_financeiro')),
  active boolean not null default true,
  granted_by uuid not null references koinon_private.identities(id),
  updated_at timestamptz not null default now(),
  primary key (organization_id,identity_id),
  foreign key (organization_id,identity_id) references public.organization_memberships(organization_id,user_id)
);
create index finance_access_identity_idx on public.finance_access(identity_id) where active;

create table public.finance_access_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  actor_id uuid not null references koinon_private.identities(id),
  target_id uuid not null references koinon_private.identities(id),
  action text not null check (action in ('activated','granted','changed','revoked','recovered')),
  old_role text,
  new_role text,
  reason text,
  created_at timestamptz not null default now()
);
create index finance_access_audit_org_idx on public.finance_access_audit(organization_id,created_at desc);

create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('receita','despesa')),
  name text not null check (char_length(trim(name)) between 2 and 80),
  active boolean not null default true,
  created_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  unique (organization_id,id),
  unique (organization_id,id,kind)
);
create unique index finance_category_name_idx on public.finance_categories(organization_id,kind,lower(name));

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('receita','despesa')),
  category_id uuid not null,
  amount_cents bigint not null check (amount_cents between 1 and 999999999999),
  currency text not null default 'BRL' check (currency='BRL'),
  occurred_on date not null,
  description text not null default '' check (char_length(description)<=500),
  contributor_person_id uuid,
  status text not null default 'lancado' check (status in ('lancado','anulado')),
  created_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  voided_by uuid references koinon_private.identities(id),
  voided_at timestamptz,
  correction_of_id uuid,
  unique (organization_id,id),
  foreign key (organization_id,category_id,kind) references public.finance_categories(organization_id,id,kind),
  foreign key (organization_id,contributor_person_id) references public.people(organization_id,id),
  foreign key (organization_id,correction_of_id) references public.finance_entries(organization_id,id),
  check (kind='receita' or contributor_person_id is null),
  check ((status='lancado' and voided_by is null and voided_at is null)
    or (status='anulado' and voided_by is not null and voided_at is not null))
);
create index finance_entries_period_idx on public.finance_entries(organization_id,occurred_on desc,id desc) where status='lancado';
create index finance_entries_category_idx on public.finance_entries(organization_id,category_id,occurred_on desc);
create unique index finance_single_correction_idx on public.finance_entries(organization_id,correction_of_id) where correction_of_id is not null;

create table public.finance_entry_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  entry_id uuid not null,
  actor_id uuid not null references koinon_private.identities(id),
  action text not null check (action in ('created','voided','corrected')),
  reason text,
  amount_cents bigint not null,
  category_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id,entry_id) references public.finance_entries(organization_id,id),
  foreign key (organization_id,category_id) references public.finance_categories(organization_id,id)
);
create index finance_entry_events_org_idx on public.finance_entry_events(organization_id,entry_id,created_at);

create table public.finance_settings (
  organization_id uuid primary key references public.organizations(id),
  pix_key text check (pix_key is null or char_length(pix_key) between 3 and 100),
  pix_type text check (pix_type in ('cpf','cnpj','email','telefone','aleatoria')),
  instructions text not null default '' check (char_length(instructions)<=1500),
  published boolean not null default false,
  updated_by uuid references koinon_private.identities(id),
  updated_at timestamptz not null default now(),
  check ((pix_key is null)=(pix_type is null)),
  check (not published or pix_key is not null)
);
create table public.finance_settings_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  actor_id uuid not null references koinon_private.identities(id),
  action text not null check (action in ('saved','published','unpublished')),
  key_changed boolean not null,
  old_published boolean not null,
  new_published boolean not null,
  created_at timestamptz not null default now()
);
create index finance_settings_events_org_idx on public.finance_settings_events(organization_id,created_at desc);

create table public.finance_export_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  actor_id uuid not null references koinon_private.identities(id),
  nominal boolean not null,
  purpose text not null check (char_length(trim(purpose)) between 5 and 300),
  period_start date not null,
  period_end date not null,
  created_at timestamptz not null default now(),
  check (period_start<period_end)
);
create index finance_export_audit_org_idx on public.finance_export_audit(organization_id,created_at desc);

create table public.finance_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  requested_by uuid not null references koinon_private.identities(id),
  target_id uuid not null references koinon_private.identities(id),
  reason text not null check (char_length(trim(reason)) between 20 and 500),
  evidence_reference text check (evidence_reference is null or char_length(evidence_reference)<=120),
  status text not null default 'pending' check (status in ('pending','approved','expired')),
  support_approval_1 uuid references koinon_private.identities(id),
  support_approval_2 uuid references koinon_private.identities(id),
  approved_by uuid references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '7 days',
  approved_at timestamptz,
  unique (organization_id,id)
);
create unique index finance_recovery_one_pending_idx on public.finance_recovery_requests(organization_id) where status='pending';

create function koinon_private.finance_role(p_organization_id uuid)
returns text language sql stable security definer set search_path='' as $$
  select a.role from public.finance_access a
  where a.organization_id=p_organization_id
    and a.identity_id=koinon_private.current_identity_id() and a.active
    and koinon_private.has_active_membership(p_organization_id,null)
$$;
revoke all on function koinon_private.finance_role(uuid) from public,anon;
grant execute on function koinon_private.finance_role(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['finance_activation','finance_access','finance_access_audit',
    'finance_categories','finance_entries','finance_entry_events','finance_settings',
    'finance_settings_events','finance_export_audit','finance_recovery_requests'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
end $$;
-- Direct reads may support non-nominal reports, but the contributor link is
-- available only through audited, role-scoped RPCs. A table-level SELECT grant
-- would let even a finance administrator bypass nominal export auditing.
revoke select on public.finance_entries from authenticated;
grant select (id,organization_id,kind,category_id,amount_cents,currency,occurred_on,
  description,status,created_at,voided_at,correction_of_id)
  on public.finance_entries to authenticated;
create policy finance_activation_read on public.finance_activation for select to authenticated
  using (koinon_private.has_active_membership(organization_id,'gestor'));
create policy finance_access_read on public.finance_access for select to authenticated
  using (koinon_private.finance_role(organization_id)='administrador_financeiro'
    or (identity_id=koinon_private.current_identity_id() and koinon_private.finance_role(organization_id) is not null));
create policy finance_access_audit_read on public.finance_access_audit for select to authenticated
  using (koinon_private.finance_role(organization_id)='administrador_financeiro');
create policy finance_categories_read on public.finance_categories for select to authenticated
  using (koinon_private.finance_role(organization_id) is not null);
create policy finance_entries_read on public.finance_entries for select to authenticated
  using (koinon_private.finance_role(organization_id) is not null);
create policy finance_entry_events_read on public.finance_entry_events for select to authenticated
  using (koinon_private.finance_role(organization_id) is not null);
create policy finance_settings_read on public.finance_settings for select to authenticated
  using (koinon_private.finance_role(organization_id)='administrador_financeiro');
create policy finance_settings_events_read on public.finance_settings_events for select to authenticated
  using (koinon_private.finance_role(organization_id)='administrador_financeiro');
create policy finance_export_audit_read on public.finance_export_audit for select to authenticated
  using (koinon_private.finance_role(organization_id)='administrador_financeiro');
create policy finance_recovery_read on public.finance_recovery_requests for select to authenticated
  using (koinon_private.has_active_membership(organization_id,'gestor')
    or koinon_private.is_platform_administrator());

create function public.finance_activate(p_organization_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id();
begin
  if actor is null or not koinon_private.has_active_membership(p_organization_id,'gestor') then
    raise exception 'finance access denied';
  end if;
  perform 1 from public.organizations where id=p_organization_id and status='active' for update;
  if not found or exists(select 1 from public.finance_activation where organization_id=p_organization_id) then
    raise exception 'finance already activated or unavailable';
  end if;
  insert into public.finance_activation(organization_id,activated_by) values(p_organization_id,actor);
  insert into public.finance_access(organization_id,identity_id,role,granted_by)
    values(p_organization_id,actor,'administrador_financeiro',actor);
  insert into public.finance_access_audit(organization_id,actor_id,target_id,action,new_role)
    values(p_organization_id,actor,actor,'activated','administrador_financeiro');
  insert into public.finance_settings(organization_id,updated_by) values(p_organization_id,actor);
  insert into public.finance_categories(organization_id,kind,name,created_by) values
    (p_organization_id,'receita','Dízimos',actor),(p_organization_id,'receita','Ofertas',actor),
    (p_organization_id,'receita','Doações',actor),(p_organization_id,'receita','Outras receitas',actor),
    (p_organization_id,'despesa','Administrativa',actor),(p_organization_id,'despesa','Pastoral',actor),
    (p_organization_id,'despesa','Manutenção',actor),(p_organization_id,'despesa','Outras despesas',actor);
end $$;
revoke all on function public.finance_activate(uuid) from public,anon;
grant execute on function public.finance_activate(uuid) to authenticated;

create function public.finance_set_access(p_organization_id uuid,p_target_id uuid,p_role text,p_active boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); previous_role text; previous_active boolean;
begin
  if actor is null or koinon_private.finance_role(p_organization_id) is distinct from 'administrador_financeiro'
    or p_target_id is null or p_role is null or p_role not in ('administrador_financeiro','tesoureiro','leitor_financeiro')
    or p_active is null then raise exception 'finance access denied'; end if;
  perform 1 from public.finance_activation where organization_id=p_organization_id for update;
  if not exists(select 1 from public.organization_memberships m
    where m.organization_id=p_organization_id and m.user_id=p_target_id and m.active)
  then raise exception 'target is not an active organization member'; end if;
  select role,active into previous_role,previous_active from public.finance_access
    where organization_id=p_organization_id and identity_id=p_target_id;
  if previous_role='administrador_financeiro' and previous_active
    and (p_role<>'administrador_financeiro' or not p_active)
    and (select count(*) from public.finance_access a join public.organization_memberships m
      on (m.organization_id,m.user_id)=(a.organization_id,a.identity_id)
      where a.organization_id=p_organization_id and a.role='administrador_financeiro' and a.active and m.active)<=1
  then raise exception 'last finance administrator cannot be revoked'; end if;
  insert into public.finance_access(organization_id,identity_id,role,active,granted_by)
    values(p_organization_id,p_target_id,p_role,p_active,actor)
    on conflict(organization_id,identity_id) do update set role=excluded.role,active=excluded.active,
      granted_by=actor,updated_at=now();
  insert into public.finance_access_audit(organization_id,actor_id,target_id,action,old_role,new_role)
    values(p_organization_id,actor,p_target_id,
      case when previous_role is null then 'granted' when not p_active then 'revoked' else 'changed' end,
      previous_role,p_role);
end $$;
revoke all on function public.finance_set_access(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.finance_set_access(uuid,uuid,text,boolean) to authenticated;

create function public.member_contribution_info(p_organization_id uuid)
returns table(organization_name text,pix_key text,pix_type text,instructions text)
language sql stable security definer set search_path='' as $$
  select o.name,s.pix_key,s.pix_type,s.instructions
  from public.finance_settings s join public.organizations o on o.id=s.organization_id
  where s.organization_id=p_organization_id and s.published and o.status='active'
    and koinon_private.has_member_access(p_organization_id)
$$;
revoke all on function public.member_contribution_info(uuid) from public,anon;
grant execute on function public.member_contribution_info(uuid) to authenticated;

-- Recovery is available only after an activated church has lost every eligible
-- finance administrator. A second manager, or two distinct platform support
-- administrators, must approve. Support never receives finance read access.
create function koinon_private.finance_has_eligible_admin(p_organization_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.finance_access a
    join public.organization_memberships m on (m.organization_id,m.user_id)=(a.organization_id,a.identity_id)
    where a.organization_id=p_organization_id and a.role='administrador_financeiro' and a.active and m.active)
$$;
revoke all on function koinon_private.finance_has_eligible_admin(uuid) from public,anon,authenticated;

create function public.finance_request_recovery(p_organization_id uuid,p_reason text,p_evidence_reference text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); request_id uuid;
begin
  if actor is null or not koinon_private.has_active_membership(p_organization_id,'gestor')
    or char_length(trim(coalesce(p_reason,''))) not between 20 and 500
    or (p_evidence_reference is not null and char_length(p_evidence_reference)>120)
  then raise exception 'finance recovery denied'; end if;
  perform 1 from public.finance_activation where organization_id=p_organization_id for update;
  if not found or koinon_private.finance_has_eligible_admin(p_organization_id) then
    raise exception 'finance recovery unavailable'; end if;
  update public.finance_recovery_requests set status='expired'
    where organization_id=p_organization_id and status='pending' and expires_at<=now();
  insert into public.finance_recovery_requests(organization_id,requested_by,target_id,reason,evidence_reference)
    values(p_organization_id,actor,actor,trim(p_reason),nullif(trim(p_evidence_reference),'')) returning id into request_id;
  return request_id;
end $$;
revoke all on function public.finance_request_recovery(uuid,text,text) from public,anon;
grant execute on function public.finance_request_recovery(uuid,text,text) to authenticated;

create function koinon_private.finish_finance_recovery(p_request_id uuid,p_actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare request public.finance_recovery_requests%rowtype;
begin
  select * into request from public.finance_recovery_requests where id=p_request_id for update;
  if not found or request.status<>'pending' or request.expires_at<=now()
    or koinon_private.finance_has_eligible_admin(request.organization_id)
    or not exists(select 1 from public.organization_memberships m
      where m.organization_id=request.organization_id and m.user_id=request.target_id
        and m.active and m.role='gestor')
  then raise exception 'finance recovery unavailable'; end if;
  insert into public.finance_access(organization_id,identity_id,role,active,granted_by)
    values(request.organization_id,request.target_id,'administrador_financeiro',true,p_actor)
    on conflict(organization_id,identity_id) do update set role='administrador_financeiro',
      active=true,granted_by=p_actor,updated_at=now();
  update public.finance_recovery_requests set status='approved',approved_by=p_actor,approved_at=now()
    where id=p_request_id;
  insert into public.finance_access_audit(organization_id,actor_id,target_id,action,new_role,reason)
    values(request.organization_id,p_actor,request.target_id,'recovered','administrador_financeiro',
      'Recovery request '||p_request_id::text);
end $$;
revoke all on function koinon_private.finish_finance_recovery(uuid,uuid) from public,anon,authenticated;

create function public.finance_approve_recovery_as_manager(p_request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); request public.finance_recovery_requests%rowtype;
begin
  select * into request from public.finance_recovery_requests where id=p_request_id for update;
  if actor is null or not found or request.status<>'pending' or request.expires_at<=now()
    or actor in (request.requested_by,request.target_id)
    or not koinon_private.has_active_membership(request.organization_id,'gestor')
  then raise exception 'finance recovery denied'; end if;
  perform koinon_private.finish_finance_recovery(p_request_id,actor);
end $$;
revoke all on function public.finance_approve_recovery_as_manager(uuid) from public,anon;
grant execute on function public.finance_approve_recovery_as_manager(uuid) to authenticated;

create function public.finance_approve_recovery_as_support(p_request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); request public.finance_recovery_requests%rowtype;
begin
  select * into request from public.finance_recovery_requests where id=p_request_id for update;
  if actor is null or not found or request.status<>'pending' or request.expires_at<=now()
    or actor in (request.requested_by,request.target_id)
    or not koinon_private.is_platform_administrator()
    or request.support_approval_1=actor
  then raise exception 'finance recovery denied'; end if;
  if request.support_approval_1 is null then
    update public.finance_recovery_requests set support_approval_1=actor where id=p_request_id;
  else
    update public.finance_recovery_requests set support_approval_2=actor where id=p_request_id;
    perform koinon_private.finish_finance_recovery(p_request_id,actor);
  end if;
end $$;
revoke all on function public.finance_approve_recovery_as_support(uuid) from public,anon;
grant execute on function public.finance_approve_recovery_as_support(uuid) to authenticated;
