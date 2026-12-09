-- Launch Sprint 03: WhatsApp Cloud API messaging over the existing outbox.
-- Additive: new tables, new columns on communication_outbox (template_id becomes
-- optional for service-window messages) and two least-privilege roles.
-- Managers act through authenticated RPCs; the backend acts only through
-- koinon_whatsapp functions; nothing here needs anon or service_role.

do $$
declare
  r text;
  existing record;
begin
  foreach r in array array['koinon_whatsapp_gateway', 'koinon_whatsapp_operator'] loop
    select rolsuper, rolbypassrls, rolcanlogin, rolcreaterole, rolcreatedb, rolreplication
      into existing from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format(
        'create role %I nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls', r);
    elsif existing.rolsuper or existing.rolbypassrls or existing.rolcanlogin
       or existing.rolcreaterole or existing.rolcreatedb or existing.rolreplication then
      raise exception '% exists with unsafe attributes', r;
    end if;
  end loop;
end$$;

create schema koinon_whatsapp;
revoke all on schema koinon_whatsapp from public;
grant usage on schema koinon_whatsapp to koinon_whatsapp_gateway, koinon_whatsapp_operator;

-- System actor of opt-outs received by webhook. No identity link, no membership.
insert into koinon_private.identities(id) values ('f0000000-0000-4000-8000-0000000000f2');

create table public.whatsapp_connections (
  organization_id uuid primary key references public.organizations(id),
  waba_id text not null check (waba_id ~ '^[0-9]{5,32}$'),
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,32}$'),
  display_phone text,
  verified_name text,
  quality_rating text,
  state text not null default 'pendente'
    check (state in ('pendente', 'conectado', 'erro', 'desconectado')),
  mocked boolean not null default false,
  paused boolean not null default false,
  per_minute_limit integer not null default 20 check (per_minute_limit between 1 and 600),
  daily_limit integer not null default 250 check (daily_limit between 1 and 100000),
  check_requested_at timestamptz,
  last_check_at timestamptz,
  last_error text,
  last_webhook_at timestamptz,
  updated_at timestamptz not null default now()
);
-- One receiving number belongs to at most one organization at a time.
create unique index whatsapp_connection_number_unique
  on public.whatsapp_connections (phone_number_id) where state <> 'desconectado';

create table koinon_whatsapp.credentials (
  organization_id uuid primary key references public.whatsapp_connections(organization_id),
  token_ciphertext text not null check (char_length(token_ciphertext) between 32 and 8192)
);
create table koinon_whatsapp.settings (
  id boolean primary key default true check (id),
  paused boolean not null default false
);
insert into koinon_whatsapp.settings default values;
create table koinon_whatsapp.contacts (
  organization_id uuid not null references public.organizations(id),
  phone_key text not null,
  last_inbound_at timestamptz,
  opted_out_at timestamptz,
  primary key (organization_id, phone_key)
);
create table koinon_whatsapp.inbound_messages (
  phone_number_id text not null,
  message_id text not null,
  received_at timestamptz not null default now(),
  primary key (phone_number_id, message_id)
);
create table koinon_whatsapp.status_events (
  phone_number_id text not null,
  message_id text not null,
  status text not null check (status in ('sent', 'delivered', 'read', 'failed')),
  error_code text,
  occurred_at timestamptz not null,
  primary key (phone_number_id, message_id, status)
);

-- Templates approved by Meta, registered by the operator. Read-only for managers.
create table public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (name ~ '^[a-z0-9_]+$' and char_length(name) <= 512),
  language text not null check (language ~ '^[a-z]{2,3}(_[A-Z]{2})?$'),
  category text not null check (category in ('utility', 'marketing')),
  purpose text not null check (purpose in ('acolhimento', 'eventos', 'comunicados')),
  body text not null check (char_length(body) between 1 and 1024),
  variables text[] not null default '{}',
  status text not null default 'approved'
    check (status in ('approved', 'paused', 'rejected', 'disabled')),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name, language),
  -- Welcoming consent never authorizes marketing.
  check (category <> 'marketing' or purpose <> 'acolhimento'),
  check (variables <@ array['primeiro_nome', 'nome_completo', 'igreja', 'congregacao', 'texto'])
);

create table public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(name) between 3 and 100),
  kind text not null check (kind in ('template', 'livre')),
  template_id uuid,
  template_name text,
  purpose text not null check (purpose in ('acolhimento', 'eventos', 'comunicados')),
  phone_number_id text not null,
  body text not null,
  request_key uuid not null,
  eligible integer not null,
  excluded jsonb not null default '{}'::jsonb,
  created_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references koinon_private.identities(id),
  unique (organization_id, id),
  unique (organization_id, request_key),
  foreign key (organization_id, template_id)
    references public.whatsapp_templates(organization_id, id)
);

alter table public.communication_outbox alter column template_id drop not null;
alter table public.communication_outbox
  add column campaign_id uuid,
  add column recipient_phone text,
  add column template_parameters jsonb,
  add column mocked boolean not null default false,
  add column next_attempt_at timestamptz,
  add column sent_at timestamptz,
  add column delivered_at timestamptz,
  add column read_at timestamptz,
  add column error_code text,
  add constraint communication_outbox_campaign_fk foreign key (organization_id, campaign_id)
    references public.whatsapp_campaigns(organization_id, id),
  add constraint communication_outbox_origin_check
    check (template_id is not null or campaign_id is not null);
alter table public.communication_outbox drop constraint communication_outbox_status_check;
alter table public.communication_outbox add constraint communication_outbox_status_check
  check (status in ('agendada', 'pendente', 'processando', 'simulada', 'aceita', 'enviada',
    'entregue', 'lida', 'falhou', 'cancelada', 'bloqueada_por_consentimento',
    'resultado_incerto'));
create unique index communication_outbox_campaign_person
  on public.communication_outbox (campaign_id, person_id) where campaign_id is not null;
create index communication_outbox_campaign_queue
  on public.communication_outbox (organization_id, scheduled_at, id)
  where campaign_id is not null and status in ('pendente', 'processando');
create unique index communication_outbox_provider_message
  on public.communication_outbox (provider_message_id)
  where campaign_id is not null and provider_message_id is not null;

alter table public.whatsapp_connections enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.whatsapp_campaigns enable row level security;
alter table koinon_whatsapp.credentials enable row level security;
alter table koinon_whatsapp.settings enable row level security;
alter table koinon_whatsapp.contacts enable row level security;
alter table koinon_whatsapp.inbound_messages enable row level security;
alter table koinon_whatsapp.status_events enable row level security;
revoke all on all tables in schema koinon_whatsapp from public, anon, authenticated;
revoke all on public.whatsapp_connections, public.whatsapp_templates, public.whatsapp_campaigns
  from public, anon, authenticated;
grant select on public.whatsapp_connections, public.whatsapp_templates, public.whatsapp_campaigns
  to authenticated;
create policy whatsapp_connection_manager_read on public.whatsapp_connections
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy whatsapp_template_manager_read on public.whatsapp_templates
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy whatsapp_campaign_manager_read on public.whatsapp_campaigns
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));

-- Brazilian numbers may arrive from Meta without the ninth digit.
create function koinon_whatsapp.phone_key(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'),
    '^(55[1-9][0-9])9([6-9][0-9]{7})$', '\1\2');
$$;

-- The single eligibility rule, used at creation and again right before sending.
create function koinon_whatsapp.ineligibility(
  p_organization_id uuid, p_person_id uuid, p_purpose text, p_kind text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  p record;
  c record;
begin
  select x.status, x.phone into p from public.people x
  where x.id = p_person_id and x.organization_id = p_organization_id;
  if not found then return 'nao_encontrado'; end if;
  if p.status = 'arquivado' then return 'arquivado'; end if;
  if p.phone is null or p.phone !~ '^[+][1-9][0-9]{7,14}$'
     or (p.phone like '+55%' and p.phone !~ '^[+]55[1-9][0-9][0-9]{8,9}$') then
    return 'telefone_invalido';
  end if;
  select * into c from koinon_whatsapp.contacts k
  where k.organization_id = p_organization_id and k.phone_key = koinon_whatsapp.phone_key(p.phone);
  if c.opted_out_at is not null then return 'descadastrado'; end if;
  if not exists (select 1 from public.communication_preferences f
      where f.organization_id = p_organization_id and f.person_id = p_person_id
        and f.channel = 'whatsapp' and f.purpose = p_purpose and f.allowed) then
    return 'sem_consentimento';
  end if;
  if p_kind = 'livre'
     and (c.last_inbound_at is null or c.last_inbound_at <= now() - interval '24 hours') then
    return 'fora_da_janela';
  end if;
  return null;
end$$;

create function koinon_private.whatsapp_audience(
  p_organization_id uuid, p_audience jsonb, p_purpose text, p_kind text)
returns table (person_id uuid, name text, phone text, congregation text, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
  ids uuid[];
  congregations uuid[];
  v_status text;
begin
  if p_audience is null or jsonb_typeof(p_audience) <> 'object'
     or (p_audience - array['personIds', 'status', 'congregationIds']) <> '{}'::jsonb
     or p_purpose is null or p_purpose not in ('acolhimento', 'eventos', 'comunicados') then
    raise exception 'invalid audience';
  end if;
  if p_audience ? 'personIds' then
    select array_agg(distinct v::uuid) into ids
    from jsonb_array_elements_text(p_audience -> 'personIds') v;
    if ids is null or cardinality(ids) > 500 or p_audience ? 'status'
       or p_audience ? 'congregationIds' then
      raise exception 'invalid audience';
    end if;
    -- An identifier of another tenant is an error, never a silent skip.
    if (select count(*) from public.people x
        where x.organization_id = p_organization_id and x.id = any (ids)) <> cardinality(ids) then
      raise exception 'person not found';
    end if;
  else
    v_status := p_audience ->> 'status';
    if v_status is null or v_status not in ('membro', 'visitante', 'todos') then
      raise exception 'invalid audience';
    end if;
    select array_agg(distinct v::uuid) into congregations
    from jsonb_array_elements_text(coalesce(p_audience -> 'congregationIds', '[]'::jsonb)) v;
    if congregations is not null and (select count(*) from public.congregations g
        where g.organization_id = p_organization_id and g.active and g.id = any (congregations))
        <> cardinality(congregations) then
      raise exception 'active congregation required';
    end if;
    select array_agg(x.id) into ids from public.people x
    where x.organization_id = p_organization_id and x.status <> 'arquivado'
      and (v_status = 'todos' or x.status = v_status)
      and (congregations is null or x.congregation_id = any (congregations));
    if cardinality(ids) > 1000 then raise exception 'audience too large'; end if;
  end if;
  return query
    with base as (
      select x.id, x.name, x.phone, g.name as congregation,
             koinon_whatsapp.ineligibility(p_organization_id, x.id, p_purpose, p_kind) as reason
      from public.people x
      left join public.congregations g
        on g.id = x.congregation_id and g.organization_id = x.organization_id
      where x.organization_id = p_organization_id and x.id = any (ids)
    ), ranked as (
      select b.*, row_number() over (
        partition by koinon_whatsapp.phone_key(b.phone), b.reason is null
        order by b.name, b.id) as position
      from base b
    )
    select r.id, r.name, r.phone, r.congregation,
           coalesce(r.reason, case when r.position > 1 then 'telefone_repetido' end)
    from ranked r order by r.name, r.id;
end$$;

create function koinon_private.whatsapp_fill(
  p_text text, p_name text, p_church text, p_congregation text)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(p_text,
    '{primeiro_nome}', split_part(trim(p_name), ' ', 1)), '{nome_completo}', trim(p_name)),
    '{igreja}', p_church), '{congregacao}', coalesce(p_congregation, 'Comunidade'));
$$;

-- Validates the message and returns the template row fields used downstream.
create function koinon_private.whatsapp_message(
  p_organization_id uuid, p_message jsonb,
  out kind text, out template_id uuid, out template_name text, out purpose text,
  out body text, out variables text[], out texts jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.whatsapp_templates%rowtype;
  value text;
begin
  if p_message is null or jsonb_typeof(p_message) <> 'object'
     or (p_message - array['kind', 'templateId', 'texts', 'body', 'purpose']) <> '{}'::jsonb then
    raise exception 'invalid message';
  end if;
  kind := p_message ->> 'kind';
  texts := coalesce(p_message -> 'texts', '{}'::jsonb);
  if kind = 'template' then
    select * into t from public.whatsapp_templates w
    where w.id = (p_message ->> 'templateId')::uuid and w.organization_id = p_organization_id
      and w.status = 'approved';
    if not found then raise exception 'approved template required'; end if;
    template_id := t.id; template_name := t.name; purpose := t.purpose;
    body := t.body; variables := t.variables;
    for i in 1 .. coalesce(array_length(variables, 1), 0) loop
      if variables[i] = 'texto' then
        value := trim(coalesce(texts ->> i::text, ''));
        if char_length(value) not between 1 and 60 or value ~ '[[:cntrl:]{}]' or value ~ ' {4}' then
          raise exception 'invalid template variable';
        end if;
      end if;
    end loop;
  elsif kind = 'livre' then
    purpose := p_message ->> 'purpose';
    body := trim(coalesce(p_message ->> 'body', ''));
    variables := '{}';
    if purpose is null or purpose not in ('acolhimento', 'eventos', 'comunicados')
       or char_length(body) not between 1 and 800
       or regexp_replace(body, '\{(primeiro_nome|nome_completo|igreja|congregacao)\}', '', 'g')
          ~ '[{}]' then
      raise exception 'invalid message';
    end if;
  else
    raise exception 'invalid message';
  end if;
end$$;

create function koinon_private.whatsapp_render(
  p_body text, p_variables text[], p_texts jsonb, p_name text, p_church text,
  p_congregation text, out rendered text, out parameters jsonb)
language plpgsql immutable set search_path = '' as $$
declare
  value text;
begin
  rendered := p_body;
  parameters := '[]'::jsonb;
  if coalesce(array_length(p_variables, 1), 0) = 0 then
    rendered := koinon_private.whatsapp_fill(p_body, p_name, p_church, p_congregation);
  end if;
  for i in 1 .. coalesce(array_length(p_variables, 1), 0) loop
    value := case p_variables[i]
      when 'texto' then trim(p_texts ->> i::text)
      else koinon_private.whatsapp_fill('{' || p_variables[i] || '}', p_name, p_church,
                                        p_congregation)
    end;
    parameters := parameters || to_jsonb(value);
    rendered := replace(rendered, '{{' || i || '}}', value);
  end loop;
  rendered := left(rendered, 1200);
end$$;

create function koinon_private.preview_whatsapp_campaign(
  p_organization_id uuid, p_message jsonb, p_audience jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m record;
  v_church text;
  v_eligible integer;
  v_excluded jsonb;
  v_sample text;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into m from koinon_private.whatsapp_message(p_organization_id, p_message);
  select o.name into v_church from public.organizations o where o.id = p_organization_id;
  with audience as materialized (
    select * from koinon_private.whatsapp_audience(
      p_organization_id, p_audience, m.purpose, m.kind)
  )
  select (select count(*) from audience a where a.reason is null),
         coalesce((select jsonb_object_agg(x.reason, x.total) from (
           select a.reason, count(*) as total from audience a
           where a.reason is not null group by a.reason) x), '{}'::jsonb),
         (select (koinon_private.whatsapp_render(
             m.body, m.variables, m.texts, a.name, v_church, a.congregation)).rendered
          from audience a where a.reason is null order by a.name, a.person_id limit 1)
  into v_eligible, v_excluded, v_sample;
  return jsonb_build_object('eligible', v_eligible, 'excluded', v_excluded,
    'sample', v_sample, 'purpose', m.purpose);
end$$;

create function koinon_private.create_whatsapp_campaign(
  p_organization_id uuid, p_request_key uuid, p_name text, p_message jsonb, p_audience jsonb,
  p_expected_eligible integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  m record;
  c public.whatsapp_connections%rowtype;
  v_church text;
  v_id uuid;
  v_eligible integer;
  v_excluded jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_request_key is null or char_length(trim(coalesce(p_name, ''))) not between 3 and 100 then
    raise exception 'invalid campaign';
  end if;
  -- The connection row serializes confirmations of one organization.
  select * into c from public.whatsapp_connections
  where organization_id = p_organization_id for update;
  select id into v_id from public.whatsapp_campaigns
  where organization_id = p_organization_id and request_key = p_request_key;
  if v_id is not null then return v_id; end if;
  if c.organization_id is null or c.state <> 'conectado' then
    raise exception 'whatsapp not connected';
  end if;
  select * into m from koinon_private.whatsapp_message(p_organization_id, p_message);
  select o.name into v_church from public.organizations o where o.id = p_organization_id;

  create temporary table whatsapp_selected on commit drop as
    select * from koinon_private.whatsapp_audience(
      p_organization_id, p_audience, m.purpose, m.kind);
  select count(*) filter (where reason is null) into v_eligible from pg_temp.whatsapp_selected;
  select coalesce(jsonb_object_agg(x.reason, x.total), '{}'::jsonb) into v_excluded from (
    select reason, count(*) as total from pg_temp.whatsapp_selected
    where reason is not null group by reason) x;
  if v_eligible = 0 then raise exception 'no eligible recipient'; end if;
  -- The manager confirms a number; a different one needs a new preview.
  if v_eligible is distinct from p_expected_eligible then
    raise exception 'audience changed';
  end if;

  insert into public.whatsapp_campaigns
    (organization_id, name, kind, template_id, template_name, purpose, phone_number_id, body,
     request_key, eligible, excluded, created_by)
  values (p_organization_id, trim(p_name), m.kind, m.template_id, m.template_name, m.purpose,
          c.phone_number_id, m.body, p_request_key, v_eligible, v_excluded,
          koinon_private.current_identity_id())
  returning id into v_id;
  insert into public.communication_outbox
    (organization_id, campaign_id, person_id, purpose, provider, rendered_body,
     template_parameters, recipient_phone, scheduled_at, status, idempotency_key)
  select p_organization_id, v_id, s.person_id, m.purpose, 'whatsapp_cloud', r.rendered,
         r.parameters, s.phone, now(), 'pendente',
         encode(extensions.digest(v_id::text || ':' || s.person_id::text, 'sha256'), 'hex')
  from pg_temp.whatsapp_selected s
  cross join lateral koinon_private.whatsapp_render(
    m.body, m.variables, m.texts, s.name, v_church, s.congregation) r
  where s.reason is null;
  drop table pg_temp.whatsapp_selected;
  return v_id;
end$$;

create function koinon_private.cancel_whatsapp_campaign(
  p_organization_id uuid, p_campaign_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  total integer;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  update public.whatsapp_campaigns
  set cancelled_at = coalesce(cancelled_at, now()),
      cancelled_by = coalesce(cancelled_by, koinon_private.current_identity_id())
  where id = p_campaign_id and organization_id = p_organization_id;
  if not found then raise exception 'campaign not found'; end if;
  update public.communication_outbox
  set status = 'cancelada', error_code = 'cancelled_by_manager', updated_at = now()
  where organization_id = p_organization_id and campaign_id = p_campaign_id
    and status in ('agendada', 'pendente');
  get diagnostics total = row_count;
  return total;
end$$;

create function koinon_private.set_whatsapp_connection(p_organization_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_action is null or p_action not in ('pause', 'resume', 'check', 'disconnect') then
    raise exception 'invalid connection action';
  end if;
  update public.whatsapp_connections
  set paused = case p_action when 'pause' then true when 'resume' then false else paused end,
      check_requested_at = case when p_action = 'check' then now()
        when p_action = 'disconnect' then null else check_requested_at end,
      state = case when p_action = 'disconnect' then 'desconectado' else state end,
      updated_at = now()
  where organization_id = p_organization_id and state <> 'desconectado';
  if not found then raise exception 'whatsapp not connected'; end if;
  if p_action = 'disconnect' then
    delete from koinon_whatsapp.credentials where organization_id = p_organization_id;
    update public.communication_outbox
    set status = 'cancelada', error_code = 'disconnected', updated_at = now()
    where organization_id = p_organization_id and campaign_id is not null
      and status in ('agendada', 'pendente');
  end if;
end$$;

create function koinon_private.list_whatsapp_campaigns(p_organization_id uuid)
returns table (id uuid, name text, kind text, template_name text, purpose text, author text,
  created_at timestamptz, cancelled_at timestamptz, eligible integer, excluded jsonb,
  statuses jsonb, mocked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  return query
    select c.id, c.name, c.kind, c.template_name, c.purpose,
           coalesce(u.email::text, 'Integrante ' || left(c.created_by::text, 8)),
           c.created_at, c.cancelled_at, c.eligible, c.excluded,
           coalesce((select jsonb_object_agg(s.status, s.total) from (
             select o.status, count(*) as total from public.communication_outbox o
             where o.organization_id = c.organization_id and o.campaign_id = c.id
             group by o.status) s), '{}'::jsonb),
           exists (select 1 from public.communication_outbox o
             where o.organization_id = c.organization_id and o.campaign_id = c.id and o.mocked)
    from public.whatsapp_campaigns c
    left join auth.users u on u.id = c.created_by
    where c.organization_id = p_organization_id
    order by c.created_at desc limit 50;
end$$;

-- Auditable opt-out: preferences, people audit and everything still queued.
create function koinon_whatsapp.opt_out(
  p_organization_id uuid, p_phone_key text, p_purposes text[], p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  person record;
  v_purpose text;
begin
  for person in select p.id from public.people p
      where p.organization_id = p_organization_id
        and koinon_whatsapp.phone_key(p.phone) = p_phone_key loop
    foreach v_purpose in array p_purposes loop
      insert into public.communication_preferences
        (organization_id, person_id, channel, purpose, allowed, recorded_at)
      values (p_organization_id, person.id, 'whatsapp', v_purpose, false, now())
      on conflict (organization_id, person_id, channel, purpose)
        do update set allowed = false, recorded_at = excluded.recorded_at;
      insert into public.people_audit_log
        (organization_id, person_id, actor_user_id, action, details)
      values (p_organization_id, person.id, 'f0000000-0000-4000-8000-0000000000f2',
              'communication_consent_updated',
              jsonb_build_object('purpose', v_purpose, 'allowed', false, 'source', p_source));
    end loop;
  end loop;
  update public.communication_outbox
  set status = 'bloqueada_por_consentimento', error_code = p_source, updated_at = now()
  where organization_id = p_organization_id and purpose = any (p_purposes)
    and status in ('agendada', 'pendente')
    and koinon_whatsapp.phone_key(recipient_phone) = p_phone_key;
end$$;

-- Delivery states only move forward; a late or repeated event changes nothing.
create function koinon_whatsapp.apply_status(p_phone_number_id text, p_message_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.communication_outbox%rowtype;
  e record;
  v_status text;
  v_rank integer;
begin
  select x.* into o from public.communication_outbox x
  join public.whatsapp_campaigns c
    on c.id = x.campaign_id and c.organization_id = x.organization_id
  where x.provider_message_id = p_message_id and c.phone_number_id = p_phone_number_id
  for update of x;
  if not found then return; end if;
  v_status := o.status;
  for e in select * from koinon_whatsapp.status_events s
      where s.phone_number_id = p_phone_number_id and s.message_id = p_message_id
      order by s.occurred_at, case s.status when 'sent' then 1 when 'delivered' then 2
        when 'read' then 3 else 4 end loop
    v_rank := case v_status when 'enviada' then 2 when 'entregue' then 3 when 'lida' then 4
      else 1 end;
    if e.status = 'failed' then
      if v_rank < 3 then
        v_status := 'falhou';
        o.error_code := e.error_code;
      end if;
    elsif v_status <> 'falhou' then
      if e.status = 'sent' then
        o.sent_at := coalesce(o.sent_at, e.occurred_at);
        if v_rank < 2 then v_status := 'enviada'; end if;
      elsif e.status = 'delivered' then
        o.delivered_at := coalesce(o.delivered_at, e.occurred_at);
        if v_rank < 3 then v_status := 'entregue'; end if;
      else
        o.read_at := coalesce(o.read_at, e.occurred_at);
        v_status := 'lida';
      end if;
    end if;
  end loop;
  update public.communication_outbox
  set status = v_status, sent_at = o.sent_at, delivered_at = o.delivered_at,
      read_at = o.read_at, error_code = o.error_code, updated_at = now()
  where id = o.id;
  -- Meta usually reports a marketing opt-out here, after having accepted the send.
  if v_status = 'falhou' and o.error_code = '131050' then
    perform koinon_whatsapp.opt_out(o.organization_id,
      koinon_whatsapp.phone_key(o.recipient_phone), array['eventos', 'comunicados'],
      'meta_marketing_opt_out');
  end if;
end$$;

create function koinon_whatsapp.ingest_status(
  p_phone_number_id text, p_message_id text, p_status text, p_error_code text,
  p_occurred_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if char_length(coalesce(p_message_id, '')) not between 1 and 200
     or p_status is null or p_status not in ('sent', 'delivered', 'read', 'failed')
     or p_occurred_at is null then
    return false;
  end if;
  update public.whatsapp_connections set last_webhook_at = now()
  where phone_number_id = p_phone_number_id;
  if not found then return false; end if;
  insert into koinon_whatsapp.status_events
    (phone_number_id, message_id, status, error_code, occurred_at)
  values (p_phone_number_id, p_message_id, p_status, left(p_error_code, 20),
          least(p_occurred_at, now()))
  on conflict do nothing;
  if found then
    perform koinon_whatsapp.apply_status(p_phone_number_id, p_message_id);
  end if;
  return true;
end$$;

create function koinon_whatsapp.ingest_inbound(
  p_phone_number_id text, p_message_id text, p_from text, p_text text,
  p_occurred_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_key text := koinon_whatsapp.phone_key(p_from);
  v_text text := regexp_replace(lower(trim(coalesce(p_text, ''))), '[.!]+$', '');
  v_at timestamptz;
begin
  if char_length(coalesce(p_message_id, '')) not between 1 and 200
     or char_length(v_key) not between 8 and 15 or p_occurred_at is null
     or p_occurred_at > now() + interval '5 minutes' then
    return false;
  end if;
  update public.whatsapp_connections set last_webhook_at = now()
  where phone_number_id = p_phone_number_id and state <> 'desconectado'
  returning organization_id into v_org;
  if v_org is null then return false; end if;
  insert into koinon_whatsapp.inbound_messages (phone_number_id, message_id)
  values (p_phone_number_id, p_message_id) on conflict do nothing;
  if not found then return true; end if;
  -- The provider timestamp, so a delayed delivery never reopens the window.
  v_at := least(p_occurred_at, now());
  insert into koinon_whatsapp.contacts as k (organization_id, phone_key, last_inbound_at)
  values (v_org, v_key, v_at)
  on conflict (organization_id, phone_key)
    do update set last_inbound_at = greatest(k.last_inbound_at, excluded.last_inbound_at);
  if v_text in ('parar', 'sair', 'stop', 'descadastrar', 'cancelar inscrição',
                'cancelar inscricao', 'não quero receber', 'nao quero receber') then
    update koinon_whatsapp.contacts set opted_out_at = v_at
    where organization_id = v_org and phone_key = v_key;
    perform koinon_whatsapp.opt_out(v_org, v_key,
      array['acolhimento', 'eventos', 'comunicados'], 'whatsapp_opt_out');
  elsif v_text = 'voltar' then
    -- Lifts the block only; each consent still has to be recorded again.
    update koinon_whatsapp.contacts set opted_out_at = null
    where organization_id = v_org and phone_key = v_key and opted_out_at < v_at;
  end if;
  return true;
end$$;

create function koinon_whatsapp.claim_check(p_mock boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  select w.organization_id, w.waba_id, w.phone_number_id, k.token_ciphertext into c
  from public.whatsapp_connections w
  join koinon_whatsapp.credentials k on k.organization_id = w.organization_id
  where w.state <> 'desconectado'
    and (w.check_requested_at is not null or w.mocked is distinct from p_mock)
    and (w.last_check_at is null or w.last_check_at < now() - interval '10 seconds')
  order by w.check_requested_at nulls last limit 1
  for update of w skip locked;
  if not found then return null; end if;
  update public.whatsapp_connections set last_check_at = now(), check_requested_at = null
  where organization_id = c.organization_id;
  return jsonb_build_object('organizationId', c.organization_id, 'wabaId', c.waba_id,
    'phoneNumberId', c.phone_number_id, 'token', c.token_ciphertext);
end$$;

create function koinon_whatsapp.record_check(
  p_organization_id uuid, p_ok boolean, p_mock boolean, p_display_phone text,
  p_verified_name text, p_quality text, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.whatsapp_connections
  set state = case when p_ok then 'conectado' else 'erro' end, mocked = p_mock,
      display_phone = left(p_display_phone, 40), verified_name = left(p_verified_name, 120),
      quality_rating = left(p_quality, 20),
      last_error = case when p_ok then null else left(p_error, 60) end, updated_at = now()
  where organization_id = p_organization_id and state <> 'desconectado';
$$;

-- Returns one message already revalidated and marked as being sent, or null.
-- Once returned, it is never handed out again unless the provider rejected it.
create function koinon_whatsapp.claim_send(p_mock boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  org record;
  o public.communication_outbox%rowtype;
  c public.whatsapp_campaigns%rowtype;
  t public.whatsapp_templates%rowtype;
  v_reason text;
  v_token text;
begin
  -- An interrupted send may have reached the provider: never repeated.
  update public.communication_outbox
  set status = 'resultado_incerto', error_code = 'worker_interrupted', locked_at = null,
      updated_at = now()
  where campaign_id is not null and status = 'processando'
    and locked_at < now() - interval '5 minutes';
  if (select paused from koinon_whatsapp.settings) then return null; end if;

  for org in
    select w.organization_id, w.per_minute_limit, w.daily_limit
    from public.whatsapp_connections w
    join public.organizations g on g.id = w.organization_id and g.status = 'active'
    where w.state = 'conectado' and not w.paused and w.mocked = p_mock
      and exists (select 1 from public.communication_outbox x
        where x.organization_id = w.organization_id and x.campaign_id is not null
          and x.status = 'pendente' and coalesce(x.next_attempt_at, x.scheduled_at) <= now())
    order by random()
  loop
    -- Limits are counted under a per-organization lock shared by all workers.
    if not pg_try_advisory_xact_lock(
        hashtextextended('whatsapp:' || org.organization_id::text, 0)) then
      continue;
    end if;
    if (select count(*) from public.communication_delivery_attempts a
          where a.organization_id = org.organization_id and a.outcome = 'claimed'
            and a.created_at > now() - interval '1 minute') >= org.per_minute_limit
       or (select count(*) from public.communication_delivery_attempts a
          where a.organization_id = org.organization_id and a.outcome = 'claimed'
            and a.created_at > now() - interval '24 hours') >= org.daily_limit then
      continue;
    end if;

    loop
      select * into o from public.communication_outbox x
      where x.organization_id = org.organization_id and x.campaign_id is not null
        and x.status = 'pendente' and coalesce(x.next_attempt_at, x.scheduled_at) <= now()
      order by x.scheduled_at, x.id limit 1 for update skip locked;
      exit when not found;
      select * into c from public.whatsapp_campaigns where id = o.campaign_id;
      v_reason := koinon_whatsapp.ineligibility(
        o.organization_id, o.person_id, o.purpose, c.kind);
      if v_reason is null and not exists (select 1 from public.people p
          where p.id = o.person_id and p.phone = o.recipient_phone) then
        v_reason := 'telefone_alterado';
      end if;
      if v_reason is null and c.kind = 'template' then
        select * into t from public.whatsapp_templates
        where id = c.template_id and status = 'approved'
          -- Re-registered with another meaning: the confirmed consent no longer covers it.
          and purpose = o.purpose and body = c.body;
        if not found then v_reason := 'template_indisponivel'; end if;
      end if;
      if v_reason is null and not exists (select 1 from public.whatsapp_connections w
          where w.organization_id = o.organization_id
            and w.phone_number_id = c.phone_number_id) then
        v_reason := 'numero_alterado';
      end if;
      if v_reason is not null then
        update public.communication_outbox
        set status = case when v_reason in ('sem_consentimento', 'descadastrado', 'arquivado')
              then 'bloqueada_por_consentimento' else 'falhou' end,
            error_code = v_reason, updated_at = now()
        where id = o.id;
        insert into public.communication_delivery_attempts
          (organization_id, outbox_id, attempt, outcome, details)
        values (o.organization_id, o.id, o.attempts, 'blocked',
                jsonb_build_object('reason', v_reason));
        continue;
      end if;

      select token_ciphertext into v_token from koinon_whatsapp.credentials
      where organization_id = o.organization_id;
      exit when v_token is null;
      update public.communication_outbox
      set status = 'processando', attempts = attempts + 1, locked_at = now(),
          mocked = p_mock, updated_at = now()
      where id = o.id returning * into o;
      insert into public.communication_delivery_attempts
        (organization_id, outbox_id, attempt, outcome)
      values (o.organization_id, o.id, o.attempts, 'claimed');
      return jsonb_build_object(
        'id', o.id, 'organizationId', o.organization_id, 'attempt', o.attempts,
        'phoneNumberId', c.phone_number_id, 'token', v_token, 'to', o.recipient_phone,
        'kind', c.kind, 'text', case when c.kind = 'livre' then o.rendered_body end,
        'template', case when c.kind = 'template' then jsonb_build_object(
          'name', t.name, 'language', t.language, 'parameters', o.template_parameters) end);
    end loop;
  end loop;
  return null;
end$$;

create function koinon_whatsapp.record_send(
  p_id uuid, p_outcome text, p_message_id text, p_error_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.communication_outbox%rowtype;
  v_phone_number text;
  v_status text;
begin
  if p_outcome is null or p_outcome not in ('accepted', 'retry', 'failed', 'uncertain')
     or (p_outcome = 'accepted' and char_length(coalesce(p_message_id, '')) not between 1 and 200)
  then
    raise exception 'invalid send result';
  end if;
  select * into o from public.communication_outbox
  where id = p_id and campaign_id is not null
    and (status = 'processando'
         or (status = 'resultado_incerto' and p_outcome = 'accepted'))
  for update;
  if not found then raise exception 'send claim not found'; end if;
  v_status := case p_outcome
    when 'accepted' then 'aceita' when 'uncertain' then 'resultado_incerto'
    when 'failed' then 'falhou'
    else case when o.attempts >= 5 then 'falhou' else 'pendente' end end;
  -- Cancelled or disconnected while this message was in flight: not retried.
  if v_status = 'pendente' and (exists (select 1 from public.whatsapp_campaigns
        where id = o.campaign_id and cancelled_at is not null)
      or exists (select 1 from public.whatsapp_connections
        where organization_id = o.organization_id and state = 'desconectado')) then
    v_status := 'cancelada';
  end if;
  update public.communication_outbox
  set status = v_status,
      provider_message_id = case when p_outcome = 'accepted' then p_message_id
        else provider_message_id end,
      error_code = case when p_outcome <> 'accepted' then left(p_error_code, 40) end,
      next_attempt_at = case when v_status = 'pendente'
        then now() + make_interval(secs => least(3600, 30 * (2 ^ (o.attempts - 1))::integer)) end,
      processed_at = case when v_status <> 'pendente' then now() end,
      locked_at = null, updated_at = now()
  where id = o.id;
  insert into public.communication_delivery_attempts
    (organization_id, outbox_id, attempt, outcome, details)
  values (o.organization_id, o.id, o.attempts,
    case p_outcome when 'accepted' then 'sent' when 'uncertain' then 'unknown' else 'failed' end,
    jsonb_strip_nulls(jsonb_build_object('error', left(p_error_code, 40))));
  if p_error_code = '131050' then
    perform koinon_whatsapp.opt_out(o.organization_id,
      koinon_whatsapp.phone_key(o.recipient_phone), array['eventos', 'comunicados'],
      'meta_marketing_opt_out');
  end if;
  if p_outcome = 'accepted' then
    select phone_number_id into v_phone_number from public.whatsapp_campaigns
    where id = o.campaign_id;
    perform koinon_whatsapp.apply_status(v_phone_number, p_message_id);
  end if;
end$$;

-- Operator-assisted setup. The token arrives already encrypted by the backend.
create function koinon_whatsapp.operator_connect(
  p_organization_id uuid, p_waba_id text, p_phone_number_id text, p_token_ciphertext text,
  p_per_minute integer default 20, p_daily integer default 250)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.whatsapp_connections
    (organization_id, waba_id, phone_number_id, per_minute_limit, daily_limit,
     check_requested_at)
  values (p_organization_id, p_waba_id, p_phone_number_id, p_per_minute, p_daily, now())
  on conflict (organization_id) do update set
    waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id,
    per_minute_limit = excluded.per_minute_limit, daily_limit = excluded.daily_limit,
    check_requested_at = now(), last_check_at = null, state = 'pendente', last_error = null,
    display_phone = null, verified_name = null, quality_rating = null, updated_at = now();
  insert into koinon_whatsapp.credentials (organization_id, token_ciphertext)
  values (p_organization_id, p_token_ciphertext)
  on conflict (organization_id) do update set token_ciphertext = excluded.token_ciphertext;
end$$;

create function koinon_whatsapp.operator_save_template(
  p_organization_id uuid, p_name text, p_language text, p_category text, p_purpose text,
  p_body text, p_variables text[], p_status text default 'approved')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_count integer := coalesce(array_length(p_variables, 1), 0);
begin
  -- Positions must be exactly {{1}}..{{n}} and each one mapped to a source.
  if (select count(distinct m[1]) from regexp_matches(p_body, '\{\{([0-9]+)\}\}', 'g') m)
      <> v_count
     or exists (select 1 from regexp_matches(p_body, '\{\{([0-9]+)\}\}', 'g') m
       where m[1]::integer not between 1 and v_count) then
    raise exception 'template variables do not match the body';
  end if;
  insert into public.whatsapp_templates
    (organization_id, name, language, category, purpose, body, variables, status)
  values (p_organization_id, p_name, p_language, p_category, p_purpose, p_body, p_variables,
          p_status)
  on conflict (organization_id, name, language) do update set
    category = excluded.category, purpose = excluded.purpose, body = excluded.body,
    variables = excluded.variables, status = excluded.status, updated_at = now()
  returning id into v_id;
  return v_id;
end$$;

create function koinon_whatsapp.operator_pause_all(p_paused boolean)
returns void language sql security definer set search_path = '' as $$
  update koinon_whatsapp.settings set paused = p_paused;
$$;

revoke all on all functions in schema koinon_whatsapp from public, anon, authenticated;
grant execute on function
  koinon_whatsapp.ingest_status(text, text, text, text, timestamptz),
  koinon_whatsapp.ingest_inbound(text, text, text, text, timestamptz),
  koinon_whatsapp.claim_check(boolean),
  koinon_whatsapp.record_check(uuid, boolean, boolean, text, text, text, text),
  koinon_whatsapp.claim_send(boolean),
  koinon_whatsapp.record_send(uuid, text, text, text)
  to koinon_whatsapp_gateway;
grant execute on function
  koinon_whatsapp.operator_connect(uuid, text, text, text, integer, integer),
  koinon_whatsapp.operator_save_template(uuid, text, text, text, text, text, text[], text),
  koinon_whatsapp.operator_pause_all(boolean)
  to koinon_whatsapp_operator;

revoke all on function
  koinon_private.whatsapp_audience(uuid, jsonb, text, text),
  koinon_private.whatsapp_fill(text, text, text, text),
  koinon_private.whatsapp_message(uuid, jsonb),
  koinon_private.whatsapp_render(text, text[], jsonb, text, text, text),
  koinon_private.preview_whatsapp_campaign(uuid, jsonb, jsonb),
  koinon_private.create_whatsapp_campaign(uuid, uuid, text, jsonb, jsonb, integer),
  koinon_private.cancel_whatsapp_campaign(uuid, uuid),
  koinon_private.set_whatsapp_connection(uuid, text),
  koinon_private.list_whatsapp_campaigns(uuid)
  from public, anon, authenticated;
grant execute on function
  koinon_private.preview_whatsapp_campaign(uuid, jsonb, jsonb),
  koinon_private.create_whatsapp_campaign(uuid, uuid, text, jsonb, jsonb, integer),
  koinon_private.cancel_whatsapp_campaign(uuid, uuid),
  koinon_private.set_whatsapp_connection(uuid, text),
  koinon_private.list_whatsapp_campaigns(uuid)
  to authenticated;

create function public.preview_whatsapp_campaign(
  p_organization_id uuid, p_message jsonb, p_audience jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select koinon_private.preview_whatsapp_campaign(p_organization_id, p_message, p_audience)$$;
create function public.create_whatsapp_campaign(
  p_organization_id uuid, p_request_key uuid, p_name text, p_message jsonb, p_audience jsonb,
  p_expected_eligible integer)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.create_whatsapp_campaign(p_organization_id, p_request_key, p_name,
    p_message, p_audience, p_expected_eligible)$$;
create function public.cancel_whatsapp_campaign(p_organization_id uuid, p_campaign_id uuid)
returns integer language sql security invoker set search_path = '' as $$
  select koinon_private.cancel_whatsapp_campaign(p_organization_id, p_campaign_id)$$;
create function public.set_whatsapp_connection(p_organization_id uuid, p_action text)
returns void language sql security invoker set search_path = '' as $$
  select koinon_private.set_whatsapp_connection(p_organization_id, p_action)$$;
create function public.list_whatsapp_campaigns(p_organization_id uuid)
returns table (id uuid, name text, kind text, template_name text, purpose text, author text,
  created_at timestamptz, cancelled_at timestamptz, eligible integer, excluded jsonb,
  statuses jsonb, mocked boolean)
language sql stable security invoker set search_path = '' as $$
  select * from koinon_private.list_whatsapp_campaigns(p_organization_id)$$;
revoke all on function
  public.preview_whatsapp_campaign(uuid, jsonb, jsonb),
  public.create_whatsapp_campaign(uuid, uuid, text, jsonb, jsonb, integer),
  public.cancel_whatsapp_campaign(uuid, uuid),
  public.set_whatsapp_connection(uuid, text),
  public.list_whatsapp_campaigns(uuid)
  from public, anon;
grant execute on function
  public.preview_whatsapp_campaign(uuid, jsonb, jsonb),
  public.create_whatsapp_campaign(uuid, uuid, text, jsonb, jsonb, integer),
  public.cancel_whatsapp_campaign(uuid, uuid),
  public.set_whatsapp_connection(uuid, text),
  public.list_whatsapp_campaigns(uuid)
  to authenticated;
