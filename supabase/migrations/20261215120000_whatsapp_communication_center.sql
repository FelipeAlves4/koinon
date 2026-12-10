-- Product Evolution 02: Communication Center on top of the provider-neutral channels.
-- Additive: persistent mock state, request fingerprints for idempotency, an activity
-- timeline, recipient eligibility on the existing single rule, and listing/summary
-- functions. Message text is NOT stored (privacy): only its length and a keyed fingerprint.
-- Local only until the operator applies it. The gateway login acts only through these
-- functions; managers never write these tables.

-- ---------------------------------------------------------------------------------------
-- Persistent mock provider state (one row per simulated instance). No organization column on
-- purpose: every mock_* function proves that the id belongs to a provider='mock' channel,
-- so a real channel's identity can never be simulated or modified.
create table koinon_whatsapp.mock_instances (
  external_instance_id text primary key
    check (external_instance_id ~ '^[A-Za-z0-9_-]{3,64}$'),
  state text not null check (state in ('disconnected', 'connecting', 'awaiting_pairing',
    'connected', 'degraded', 'failed')),
  pairing_expires_at timestamptz,
  message_seq bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table koinon_whatsapp.mock_instances enable row level security;
revoke all on koinon_whatsapp.mock_instances from public, anon, authenticated;

create function koinon_whatsapp.mock_assert(p_external_instance_id text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.whatsapp_channels
                 where provider = 'mock' and simulated
                   and external_instance_id = p_external_instance_id) then
    raise exception 'not a simulated channel' using errcode = '42501';
  end if;
end$$;

create function koinon_whatsapp.mock_create(p_external_instance_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_state text;
begin
  perform koinon_whatsapp.mock_assert(p_external_instance_id);
  insert into koinon_whatsapp.mock_instances (external_instance_id, state)
  values (p_external_instance_id, 'awaiting_pairing')
  on conflict (external_instance_id) do nothing;
  select state into v_state from koinon_whatsapp.mock_instances
  where external_instance_id = p_external_instance_id;
  return v_state;
end$$;

create function koinon_whatsapp.mock_state(p_external_instance_id text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform koinon_whatsapp.mock_assert(p_external_instance_id);
  return (select state from koinon_whatsapp.mock_instances
          where external_instance_id = p_external_instance_id);
end$$;

create function koinon_whatsapp.mock_set_state(p_external_instance_id text, p_state text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_whatsapp.mock_assert(p_external_instance_id);
  update koinon_whatsapp.mock_instances
  set state = p_state, updated_at = now(),
      pairing_expires_at = case when p_state = 'awaiting_pairing' then pairing_expires_at end
  where external_instance_id = p_external_instance_id;
  if not found then return null; end if;
  return p_state;
end$$;

-- Deterministic demonstration code per instance; the expiry is refreshed on each request.
create function koinon_whatsapp.mock_pairing(p_external_instance_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_expires timestamptz := now() + interval '120 seconds';
begin
  perform koinon_whatsapp.mock_assert(p_external_instance_id);
  update koinon_whatsapp.mock_instances
  set pairing_expires_at = v_expires, updated_at = now()
  where external_instance_id = p_external_instance_id and state = 'awaiting_pairing';
  if not found then return null; end if;
  return jsonb_build_object(
    'code', 'SALMO23-SIMULATED-QR-DEMO-' || upper(substr(md5(p_external_instance_id), 1, 8)),
    'expiresAt', v_expires);
end$$;

create function koinon_whatsapp.mock_next_message(p_external_instance_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_seq bigint;
begin
  perform koinon_whatsapp.mock_assert(p_external_instance_id);
  update koinon_whatsapp.mock_instances set message_seq = message_seq + 1, updated_at = now()
  where external_instance_id = p_external_instance_id and state = 'connected'
  returning message_seq into v_seq;
  if v_seq is null then return null; end if;
  return 'mock.' || p_external_instance_id || '.' || lpad(v_seq::text, 6, '0');
end$$;

-- ---------------------------------------------------------------------------------------
-- Activity timeline (our own record of what happened to a channel).
create table koinon_whatsapp.channel_activity (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel_id uuid not null,
  kind text not null check (kind in ('channel_created', 'pairing_requested', 'state_changed',
    'disconnected', 'message_submitted', 'message_accepted', 'message_sent',
    'message_delivered', 'message_read', 'message_failed', 'message_uncertain',
    'message_received', 'reconciled')),
  detail text check (char_length(detail) <= 40),
  message_id uuid references koinon_whatsapp.channel_messages(id),
  created_at timestamptz not null default now(),
  foreign key (channel_id, organization_id)
    references public.whatsapp_channels (id, organization_id)
);
create index channel_activity_timeline
  on koinon_whatsapp.channel_activity (channel_id, created_at desc, id desc);
alter table koinon_whatsapp.channel_activity enable row level security;
revoke all on koinon_whatsapp.channel_activity from public, anon, authenticated;

create function koinon_whatsapp.activity_add(
  p_organization_id uuid, p_channel_id uuid, p_kind text, p_detail text, p_message_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into koinon_whatsapp.channel_activity (organization_id, channel_id, kind, detail,
                                                message_id)
  values (p_organization_id, p_channel_id, p_kind, left(p_detail, 40), p_message_id)
$$;

-- ---------------------------------------------------------------------------------------
-- Idempotency by request fingerprint (keyed HMAC computed by the backend, never the text).
alter table koinon_whatsapp.channel_messages
  add column request_fingerprint text check (char_length(request_fingerprint) = 64),
  add column fingerprint_version smallint,
  add column purpose text check (purpose in ('acolhimento', 'eventos', 'comunicados')),
  add column body_length integer check (body_length between 1 and 4096);

drop function koinon_whatsapp.channel_message_begin(uuid, uuid, text, uuid);
create function koinon_whatsapp.channel_message_begin(
  p_channel_id uuid, p_organization_id uuid, p_idempotency_key text, p_person_id uuid,
  p_purpose text default null, p_body_length integer default null,
  p_fingerprint text default null, p_fingerprint_version smallint default null,
  p_alternates text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row koinon_whatsapp.channel_messages;
  v_conflict boolean;
begin
  if not exists (select 1 from public.whatsapp_channels c
                 join public.organizations o on o.id = c.organization_id and o.status = 'active'
                 where c.id = p_channel_id and c.organization_id = p_organization_id) then
    raise exception 'channel not found or organization not active' using errcode = '42501';
  end if;
  if p_person_id is not null and not exists (
       select 1 from public.people where id = p_person_id
         and organization_id = p_organization_id) then
    raise exception 'recipient not found' using errcode = '42501';
  end if;
  insert into koinon_whatsapp.channel_messages
    (organization_id, channel_id, direction, state, idempotency_key, person_id, purpose,
     body_length, request_fingerprint, fingerprint_version)
  values (p_organization_id, p_channel_id, 'outbound', 'processing', p_idempotency_key,
          p_person_id, p_purpose, p_body_length, p_fingerprint, p_fingerprint_version)
  on conflict (channel_id, idempotency_key) where idempotency_key is not null do nothing
  returning * into v_row;
  if v_row.id is not null then
    perform koinon_whatsapp.activity_add(p_organization_id, p_channel_id, 'message_submitted',
                                         p_purpose, v_row.id);
    return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', true,
                              'conflict', false);
  end if;
  -- Same key already reserved: the stored fingerprint decides in the same transaction.
  select * into v_row from koinon_whatsapp.channel_messages
  where channel_id = p_channel_id and idempotency_key = p_idempotency_key;
  -- A row created before fingerprints existed cannot be compared: it is returned as is.
  v_conflict := v_row.request_fingerprint is not null
    and v_row.request_fingerprint is distinct from p_fingerprint
    and v_row.request_fingerprint <> all (coalesce(p_alternates, array[]::text[]));
  return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', false,
                            'conflict', v_conflict);
end$$;

-- ---------------------------------------------------------------------------------------
-- Recipient eligibility: the single existing rule (koinon_whatsapp.ineligibility), with a
-- non-Meta kind, so the 24 h window of the Cloud API does not apply to these channels.
create function koinon_whatsapp.channel_recipient(
  p_organization_id uuid, p_person_id uuid, p_purpose text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_reason text; v_phone text;
begin
  if p_purpose is null or p_purpose not in ('acolhimento', 'eventos', 'comunicados')
     or not exists (select 1 from public.organizations
                    where id = p_organization_id and status = 'active') then
    return jsonb_build_object('reason', 'nao_permitido', 'phone', null);
  end if;
  v_reason := koinon_whatsapp.ineligibility(p_organization_id, p_person_id, p_purpose, 'canal');
  if v_reason is not null then
    return jsonb_build_object('reason', v_reason, 'phone', null);
  end if;
  select regexp_replace(phone, '[^0-9]', '', 'g') into v_phone from public.people
  where id = p_person_id and organization_id = p_organization_id;
  return jsonb_build_object('reason', null, 'phone', v_phone);
end$$;

-- Only people who may be contacted for the purpose; the number is never returned.
create function koinon_whatsapp.channel_recipient_options(
  p_organization_id uuid, p_purpose text, p_search text, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_purpose is null or p_purpose not in ('acolhimento', 'eventos', 'comunicados')
     or not exists (select 1 from public.organizations
                    where id = p_organization_id and status = 'active') then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name)
                                    order by r.name, r.id)
    from (select x.id, x.name from public.people x
          where x.organization_id = p_organization_id and x.status <> 'arquivado'
            and (p_search is null or x.name ilike '%' || replace(replace(replace(
                   p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%')
            and koinon_whatsapp.ineligibility(
                  p_organization_id, x.id, p_purpose, 'canal') is null
          order by x.name, x.id limit least(greatest(coalesce(p_limit, 50), 1), 100)) r),
    '[]'::jsonb);
end$$;

-- ---------------------------------------------------------------------------------------
-- Existing functions extended with the activity timeline (same signatures, create or replace).
create or replace function koinon_whatsapp.channel_register(
  p_organization_id uuid, p_provider text, p_external_instance_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.organizations
                 where id = p_organization_id and status = 'active') then
    raise exception 'organization is not active' using errcode = '42501';
  end if;
  insert into public.whatsapp_channels
    (organization_id, provider, external_instance_id, state, simulated)
  values (p_organization_id, p_provider, p_external_instance_id, 'connecting',
          p_provider = 'mock')
  returning id into v_id;
  perform koinon_whatsapp.activity_add(p_organization_id, v_id, 'channel_created',
                                       p_provider, null);
  return v_id;
end$$;

create or replace function koinon_whatsapp.channel_get(p_channel_id uuid, p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'organizationId', c.organization_id,
    'provider', c.provider, 'externalInstanceId', c.external_instance_id, 'state', c.state,
    'simulated', c.simulated, 'lastChangeAt', c.last_state_change_at,
    'lastFailureCode', c.last_failure_code, 'createdAt', c.created_at)
  from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.id = p_channel_id and c.organization_id = p_organization_id
$$;

create function koinon_whatsapp.channel_list(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'organizationId', c.organization_id,
    'provider', c.provider, 'externalInstanceId', c.external_instance_id, 'state', c.state,
    'simulated', c.simulated, 'lastChangeAt', c.last_state_change_at,
    'lastFailureCode', c.last_failure_code, 'createdAt', c.created_at)
    order by c.created_at desc, c.id), '[]'::jsonb)
  from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.organization_id = p_organization_id
$$;

create or replace function koinon_whatsapp.channel_set_state(
  p_channel_id uuid, p_organization_id uuid, p_state text, p_failure_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  select state into v_old from public.whatsapp_channels
  where id = p_channel_id and organization_id = p_organization_id for update;
  if not found then return false; end if;
  update public.whatsapp_channels
  set state = p_state, last_failure_code = left(p_failure_code, 40),
      last_state_change_at = now(), updated_at = now()
  where id = p_channel_id and organization_id = p_organization_id;
  if v_old is distinct from p_state then
    perform koinon_whatsapp.activity_add(
      p_organization_id, p_channel_id,
      case p_state when 'disconnected' then 'disconnected' else 'state_changed' end,
      coalesce(p_failure_code, p_state), null);
  end if;
  return true;
end$$;

create or replace function koinon_whatsapp.channel_message_result(
  p_message_id uuid, p_organization_id uuid, p_state text, p_external_message_id text,
  p_failure_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_channel uuid;
begin
  update koinon_whatsapp.channel_messages
  set state = p_state, external_message_id = coalesce(p_external_message_id, external_message_id),
      failure_code = left(p_failure_code, 40), updated_at = now()
  where id = p_message_id and organization_id = p_organization_id and direction = 'outbound'
    and state in ('processing', 'pending')
  returning channel_id into v_channel;
  if v_channel is null then return false; end if;
  perform koinon_whatsapp.activity_add(
    p_organization_id, v_channel,
    case p_state when 'failed' then 'message_failed' when 'delivery_unknown'
      then 'message_uncertain' when 'sent' then 'message_sent' else 'message_accepted' end,
    coalesce(p_failure_code, p_state), p_message_id);
  return true;
end$$;

create or replace function koinon_whatsapp.channel_message_reconcile(p_older_than_seconds integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if p_older_than_seconds is null or p_older_than_seconds < 60 then
    raise exception 'window must be at least 60 seconds' using errcode = '22023';
  end if;
  -- skip locked: a message a receipt is updating right now is left alone; the predicate is
  -- re-checked after the lock, so a receipt that advanced the state is never overwritten.
  with picked as (
    select id from koinon_whatsapp.channel_messages
    where direction = 'outbound' and state in ('processing', 'pending')
      and updated_at < now() - make_interval(secs => p_older_than_seconds)
    order by updated_at, id limit 500 for update skip locked),
  changed as (
    update koinon_whatsapp.channel_messages m
    set state = 'delivery_unknown', failure_code = 'stuck_processing', updated_at = now()
    from picked where m.id = picked.id
    returning m.id, m.organization_id, m.channel_id)
  insert into koinon_whatsapp.channel_activity (organization_id, channel_id, kind, detail,
                                                message_id)
  select organization_id, channel_id, 'reconciled', 'stuck_processing', id from changed;
  get diagnostics v_count = row_count;
  return v_count;
end$$;

create or replace function koinon_whatsapp.channel_ingest_event(
  p_provider text, p_external_instance_id text, p_dedup_key text, p_event_type text,
  p_occurred_at timestamptz, p_connection_state text, p_external_message_id text,
  p_message_state text, p_failure_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_channel public.whatsapp_channels;
  v_message koinon_whatsapp.channel_messages;
  v_outcome text := 'processed';
  v_at timestamptz := least(p_occurred_at, now());
  v_new text;
begin
  select * into v_channel from public.whatsapp_channels
  where provider = p_provider and external_instance_id = p_external_instance_id;
  if not found then return 'unknown_instance'; end if;
  insert into koinon_whatsapp.channel_events
    (organization_id, channel_id, provider, dedup_key, event_type, processing_state, occurred_at)
  values (v_channel.organization_id, v_channel.id, p_provider, p_dedup_key, p_event_type,
          'processed', v_at)
  on conflict (provider, dedup_key) do nothing;
  if not found then return 'duplicate'; end if;

  if p_event_type in ('connection_update', 'pairing_update') and p_connection_state is not null then
    if v_at >= v_channel.last_state_change_at then
      update public.whatsapp_channels
      set state = p_connection_state, last_failure_code = left(p_failure_code, 40),
          last_state_change_at = v_at, updated_at = now()
      where id = v_channel.id;
      if v_channel.state is distinct from p_connection_state then
        perform koinon_whatsapp.activity_add(v_channel.organization_id, v_channel.id,
          case p_connection_state when 'disconnected' then 'disconnected' else 'state_changed' end,
          p_connection_state, null);
      end if;
    else
      v_outcome := 'stale';
    end if;
  elsif p_event_type = 'message_status' and p_message_state is not null then
    select * into v_message from koinon_whatsapp.channel_messages
    where channel_id = v_channel.id and direction = 'outbound'
      and external_message_id = p_external_message_id for update;
    v_new := null;
    if not found then
      v_outcome := 'stale';
    elsif v_message.state in ('failed', 'cancelled') then
      v_outcome := 'stale';
    elsif p_message_state in ('failed', 'delivery_unknown') then
      if koinon_whatsapp.message_rank(v_message.state) >= 4 then
        v_outcome := 'stale';
      else
        v_new := p_message_state;
        update koinon_whatsapp.channel_messages
        set state = p_message_state, failure_code = left(p_failure_code, 40), updated_at = now()
        where id = v_message.id;
      end if;
    elsif koinon_whatsapp.message_rank(p_message_state)
          > coalesce(koinon_whatsapp.message_rank(v_message.state), 2) then
      v_new := p_message_state;
      update koinon_whatsapp.channel_messages
      set state = p_message_state, updated_at = now() where id = v_message.id;
    else
      v_outcome := 'stale';
    end if;
    if v_new is not null then
      perform koinon_whatsapp.activity_add(v_channel.organization_id, v_channel.id,
        case v_new when 'delivered' then 'message_delivered' when 'read' then 'message_read'
          when 'failed' then 'message_failed' when 'delivery_unknown' then 'message_uncertain'
          when 'sent' then 'message_sent' else 'message_accepted' end,
        coalesce(p_failure_code, v_new), v_message.id);
    end if;
  elsif p_event_type = 'message_inbound' and p_external_message_id is not null then
    insert into koinon_whatsapp.channel_messages
      (organization_id, channel_id, direction, external_message_id, state)
    values (v_channel.organization_id, v_channel.id, 'inbound', p_external_message_id, 'delivered')
    on conflict (channel_id, direction, external_message_id)
      where external_message_id is not null do nothing
    returning * into v_message;
    if v_message.id is not null then
      perform koinon_whatsapp.activity_add(v_channel.organization_id, v_channel.id,
        'message_received', null, v_message.id);
    end if;
  end if;
  if v_outcome = 'stale' then
    update koinon_whatsapp.channel_events set processing_state = 'stale'
    where provider = p_provider and dedup_key = p_dedup_key;
  end if;
  return v_outcome;
end$$;

-- ---------------------------------------------------------------------------------------
-- Listing and indicators (keyset pagination, tenant and active-organization checked).
create function koinon_whatsapp.channel_messages_list(
  p_channel_id uuid, p_organization_id uuid, p_limit integer, p_before timestamptz,
  p_before_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50); v_rows jsonb;
begin
  if not exists (select 1 from public.whatsapp_channels c
                 join public.organizations o on o.id = c.organization_id and o.status = 'active'
                 where c.id = p_channel_id and c.organization_id = p_organization_id) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'direction', r.direction,
      'state', r.state, 'purpose', r.purpose, 'personName', r.name,
      'bodyLength', r.body_length, 'failureCode', r.failure_code,
      'createdAt', r.created_at, 'updatedAt', r.updated_at)
      order by r.created_at desc, r.id desc), '[]'::jsonb)
  into v_rows
  from (select m.*, p.name from koinon_whatsapp.channel_messages m
        left join public.people p on p.id = m.person_id and p.organization_id = m.organization_id
        where m.channel_id = p_channel_id and m.organization_id = p_organization_id
          and (p_before is null or (m.created_at, m.id) < (p_before, p_before_id))
        order by m.created_at desc, m.id desc limit v_limit + 1) r;
  return jsonb_build_object('items', v_rows, 'limit', v_limit);
end$$;

create function koinon_whatsapp.channel_activity_list(
  p_channel_id uuid, p_organization_id uuid, p_limit integer, p_before timestamptz,
  p_before_id uuid, p_kind text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50); v_rows jsonb;
begin
  if not exists (select 1 from public.whatsapp_channels c
                 join public.organizations o on o.id = c.organization_id and o.status = 'active'
                 where c.id = p_channel_id and c.organization_id = p_organization_id) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'detail', r.detail,
      'messageId', r.message_id, 'createdAt', r.created_at)
      order by r.created_at desc, r.id desc), '[]'::jsonb)
  into v_rows
  from (select a.* from koinon_whatsapp.channel_activity a
        where a.channel_id = p_channel_id and a.organization_id = p_organization_id
          and (p_kind is null or a.kind = p_kind)
          and (p_before is null or (a.created_at, a.id) < (p_before, p_before_id))
        order by a.created_at desc, a.id desc limit v_limit + 1) r;
  return jsonb_build_object('items', v_rows, 'limit', v_limit);
end$$;

create function koinon_whatsapp.channel_summary(p_channel_id uuid, p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_simulated boolean;
begin
  select c.simulated into v_simulated from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.id = p_channel_id and c.organization_id = p_organization_id;
  if not found then return null; end if;
  return (select jsonb_build_object(
    'simulated', v_simulated,
    'processed', count(*) filter (where direction = 'outbound'),
    'delivered', count(*) filter (where direction = 'outbound' and state in ('delivered', 'read')),
    'pending', count(*) filter (where direction = 'outbound'
                                and state in ('pending', 'processing', 'accepted', 'sent')),
    'failed', count(*) filter (where direction = 'outbound' and state in ('failed', 'cancelled')),
    'uncertain', count(*) filter (where direction = 'outbound' and state = 'delivery_unknown'),
    'received', count(*) filter (where direction = 'inbound'))
    from koinon_whatsapp.channel_messages
    where channel_id = p_channel_id and organization_id = p_organization_id);
end$$;

create function koinon_whatsapp.channel_activity_record(
  p_channel_id uuid, p_organization_id uuid, p_kind text, p_detail text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_kind <> 'pairing_requested' or not exists (
       select 1 from public.whatsapp_channels where id = p_channel_id
         and organization_id = p_organization_id) then
    return false;
  end if;
  perform koinon_whatsapp.activity_add(p_organization_id, p_channel_id, p_kind, p_detail, null);
  return true;
end$$;

-- Simulation controls need the provider-side id of one of the tenant's own messages.
create function koinon_whatsapp.channel_message_ref(
  p_message_id uuid, p_channel_id uuid, p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('externalMessageId', m.external_message_id, 'state', m.state)
  from koinon_whatsapp.channel_messages m
  join public.organizations o on o.id = m.organization_id and o.status = 'active'
  where m.id = p_message_id and m.channel_id = p_channel_id
    and m.organization_id = p_organization_id and m.direction = 'outbound'
$$;

-- ---------------------------------------------------------------------------------------
revoke all on function
  koinon_whatsapp.mock_assert(text), koinon_whatsapp.mock_create(text),
  koinon_whatsapp.mock_state(text), koinon_whatsapp.mock_set_state(text, text),
  koinon_whatsapp.mock_pairing(text), koinon_whatsapp.mock_next_message(text),
  koinon_whatsapp.activity_add(uuid, uuid, text, text, uuid),
  koinon_whatsapp.channel_message_begin(uuid, uuid, text, uuid, text, integer, text, smallint,
                                        text[]),
  koinon_whatsapp.channel_recipient(uuid, uuid, text),
  koinon_whatsapp.channel_recipient_options(uuid, text, text, integer),
  koinon_whatsapp.channel_list(uuid),
  koinon_whatsapp.channel_messages_list(uuid, uuid, integer, timestamptz, uuid),
  koinon_whatsapp.channel_activity_list(uuid, uuid, integer, timestamptz, uuid, text),
  koinon_whatsapp.channel_summary(uuid, uuid),
  koinon_whatsapp.channel_activity_record(uuid, uuid, text, text),
  koinon_whatsapp.channel_message_ref(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  koinon_whatsapp.mock_create(text), koinon_whatsapp.mock_state(text),
  koinon_whatsapp.mock_set_state(text, text), koinon_whatsapp.mock_pairing(text),
  koinon_whatsapp.mock_next_message(text),
  koinon_whatsapp.channel_message_begin(uuid, uuid, text, uuid, text, integer, text, smallint,
                                        text[]),
  koinon_whatsapp.channel_recipient(uuid, uuid, text),
  koinon_whatsapp.channel_recipient_options(uuid, text, text, integer),
  koinon_whatsapp.channel_list(uuid),
  koinon_whatsapp.channel_messages_list(uuid, uuid, integer, timestamptz, uuid),
  koinon_whatsapp.channel_activity_list(uuid, uuid, integer, timestamptz, uuid, text),
  koinon_whatsapp.channel_summary(uuid, uuid),
  koinon_whatsapp.channel_activity_record(uuid, uuid, text, text),
  koinon_whatsapp.channel_message_ref(uuid, uuid, uuid)
  to koinon_whatsapp_gateway;
