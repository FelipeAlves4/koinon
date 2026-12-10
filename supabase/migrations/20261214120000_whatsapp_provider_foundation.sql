-- WhatsApp Foundation 01: provider-neutral channels, messages and events.
-- Additive and local-only until the operator applies it. It does not touch the Cloud API
-- tables (public.whatsapp_connections, outbox). The backend acts only through the
-- koinon_whatsapp_gateway functions below; managers can only read their own tenant.
-- No credentials are stored here: provider API keys live in the server environment.

create table public.whatsapp_channels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  provider text not null check (provider in ('mock', 'evolution', 'cloud')),
  external_instance_id text not null check (external_instance_id ~ '^[A-Za-z0-9_-]{3,64}$'),
  state text not null default 'disconnected'
    check (state in ('disconnected', 'connecting', 'awaiting_pairing', 'connected',
                     'degraded', 'failed')),
  simulated boolean not null,
  last_state_change_at timestamptz not null default now(),
  last_failure_code text check (char_length(last_failure_code) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A simulated channel can only use the mock provider, and the mock is always simulated.
  check ((provider = 'mock') = simulated),
  unique (id, organization_id),
  -- An external identity belongs to exactly one organization.
  unique (provider, external_instance_id)
);
-- At most one live channel per organization and provider. A failed or disconnected channel
-- no longer blocks creating a new one.
create unique index whatsapp_channel_live_unique
  on public.whatsapp_channels (organization_id, provider)
  where state not in ('disconnected', 'failed');

create table koinon_whatsapp.channel_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel_id uuid not null,
  direction text not null check (direction in ('outbound', 'inbound')),
  external_message_id text check (char_length(external_message_id) between 1 and 200),
  state text not null check (state in ('pending', 'processing', 'accepted', 'sent', 'delivered',
    'read', 'failed', 'delivery_unknown', 'cancelled')),
  idempotency_key text check (char_length(idempotency_key) between 8 and 120),
  -- Authorized recipient only; the phone number itself is not stored here.
  person_id uuid references public.people(id),
  failure_code text check (char_length(failure_code) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (channel_id, organization_id)
    references public.whatsapp_channels (id, organization_id),
  check (direction = 'inbound' or idempotency_key is not null)
);
create unique index channel_message_idempotency
  on koinon_whatsapp.channel_messages (channel_id, idempotency_key)
  where idempotency_key is not null;
create unique index channel_message_external
  on koinon_whatsapp.channel_messages (channel_id, direction, external_message_id)
  where external_message_id is not null;

create table koinon_whatsapp.channel_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel_id uuid not null,
  provider text not null,
  dedup_key text not null check (char_length(dedup_key) between 1 and 300),
  event_type text not null check (event_type in ('connection_update', 'message_status',
    'message_inbound', 'pairing_update', 'ignored')),
  processing_state text not null check (processing_state in ('processed', 'stale', 'ignored')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  foreign key (channel_id, organization_id)
    references public.whatsapp_channels (id, organization_id),
  unique (provider, dedup_key)
);

alter table public.whatsapp_channels enable row level security;
alter table koinon_whatsapp.channel_messages enable row level security;
alter table koinon_whatsapp.channel_events enable row level security;
revoke all on public.whatsapp_channels from public, anon, authenticated;
revoke all on koinon_whatsapp.channel_messages, koinon_whatsapp.channel_events
  from public, anon, authenticated;
grant select on public.whatsapp_channels to authenticated;
create policy whatsapp_channel_manager_read on public.whatsapp_channels
  for select to authenticated
  using (koinon_private.has_active_membership(organization_id, 'gestor'));

create function koinon_whatsapp.message_rank(p_state text) returns integer
language sql immutable set search_path = '' as $$
  select case p_state when 'pending' then 0 when 'processing' then 1 when 'accepted' then 2
    when 'sent' then 3 when 'delivered' then 4 when 'read' then 5 else null end
$$;

-- The caller (Flask) has already authorized the user; the active organization is still
-- re-checked here, so a suspended or pending organization can never get a channel.
create function koinon_whatsapp.channel_register(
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
  return v_id;
end$$;

-- Tenant is always taken from the stored channel, never from the caller's argument alone.
create function koinon_whatsapp.channel_get(p_channel_id uuid, p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'organizationId', c.organization_id,
    'provider', c.provider, 'externalInstanceId', c.external_instance_id, 'state', c.state,
    'simulated', c.simulated)
  from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.id = p_channel_id and c.organization_id = p_organization_id
$$;

create function koinon_whatsapp.channel_set_state(
  p_channel_id uuid, p_organization_id uuid, p_state text, p_failure_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.whatsapp_channels
  set state = p_state, last_failure_code = left(p_failure_code, 40),
      last_state_change_at = now(), updated_at = now()
  where id = p_channel_id and organization_id = p_organization_id;
  return found;
end$$;

-- Idempotent outbound registration: the same key returns the same row, creates nothing.
create function koinon_whatsapp.channel_message_begin(
  p_channel_id uuid, p_organization_id uuid, p_idempotency_key text, p_person_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row koinon_whatsapp.channel_messages;
begin
  if not exists (select 1 from public.whatsapp_channels c
                 join public.organizations o on o.id = c.organization_id and o.status = 'active'
                 where c.id = p_channel_id and c.organization_id = p_organization_id) then
    raise exception 'channel not found or organization not active' using errcode = '42501';
  end if;
  if p_person_id is not null and not exists (
       select 1 from public.people where id = p_person_id and organization_id = p_organization_id) then
    raise exception 'recipient not found' using errcode = '42501';
  end if;
  insert into koinon_whatsapp.channel_messages
    (organization_id, channel_id, direction, state, idempotency_key, person_id)
  values (p_organization_id, p_channel_id, 'outbound', 'processing', p_idempotency_key,
          p_person_id)
  on conflict (channel_id, idempotency_key) where idempotency_key is not null do nothing
  returning * into v_row;
  if v_row.id is not null then
    return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', true);
  end if;
  select * into v_row from koinon_whatsapp.channel_messages
  where channel_id = p_channel_id and idempotency_key = p_idempotency_key;
  return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', false);
end$$;

create function koinon_whatsapp.channel_message_result(
  p_message_id uuid, p_organization_id uuid, p_state text, p_external_message_id text,
  p_failure_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update koinon_whatsapp.channel_messages
  set state = p_state, external_message_id = coalesce(p_external_message_id, external_message_id),
      failure_code = left(p_failure_code, 40), updated_at = now()
  where id = p_message_id and organization_id = p_organization_id and direction = 'outbound'
    and state in ('processing', 'pending');
  return found;
end$$;

-- Webhook ingestion: the organization comes only from the channel found by the external
-- instance id. Duplicates are no-ops; out-of-order receipts never move a message back.
create function koinon_whatsapp.channel_ingest_event(
  p_provider text, p_external_instance_id text, p_dedup_key text, p_event_type text,
  p_occurred_at timestamptz, p_connection_state text, p_external_message_id text,
  p_message_state text, p_failure_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_channel public.whatsapp_channels;
  v_message koinon_whatsapp.channel_messages;
  v_outcome text := 'processed';
  v_at timestamptz := least(p_occurred_at, now());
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
    else
      v_outcome := 'stale';
    end if;
  elsif p_event_type = 'message_status' and p_message_state is not null then
    select * into v_message from koinon_whatsapp.channel_messages
    where channel_id = v_channel.id and direction = 'outbound'
      and external_message_id = p_external_message_id for update;
    if not found then
      v_outcome := 'stale';
    elsif v_message.state in ('failed', 'cancelled') then
      v_outcome := 'stale';
    elsif p_message_state in ('failed', 'delivery_unknown') then
      if koinon_whatsapp.message_rank(v_message.state) >= 4 then
        v_outcome := 'stale';
      else
        update koinon_whatsapp.channel_messages
        set state = p_message_state, failure_code = left(p_failure_code, 40), updated_at = now()
        where id = v_message.id;
      end if;
    elsif koinon_whatsapp.message_rank(p_message_state)
          > coalesce(koinon_whatsapp.message_rank(v_message.state), 2) then
      update koinon_whatsapp.channel_messages
      set state = p_message_state, updated_at = now() where id = v_message.id;
    else
      v_outcome := 'stale';
    end if;
  elsif p_event_type = 'message_inbound' and p_external_message_id is not null then
    insert into koinon_whatsapp.channel_messages
      (organization_id, channel_id, direction, external_message_id, state)
    values (v_channel.organization_id, v_channel.id, 'inbound', p_external_message_id, 'delivered')
    on conflict (channel_id, direction, external_message_id)
      where external_message_id is not null do nothing;
  end if;
  if v_outcome = 'stale' then
    update koinon_whatsapp.channel_events set processing_state = 'stale'
    where provider = p_provider and dedup_key = p_dedup_key;
  end if;
  return v_outcome;
end$$;

-- A message left in 'processing' (crash between persistence and provider answer, or a
-- result that could not be saved) is never resent: after the window it becomes
-- delivery_unknown, which only a real receipt can resolve.
create function koinon_whatsapp.channel_message_reconcile(p_older_than_seconds integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if p_older_than_seconds is null or p_older_than_seconds < 60 then
    raise exception 'window must be at least 60 seconds' using errcode = '22023';
  end if;
  update koinon_whatsapp.channel_messages
  set state = 'delivery_unknown', failure_code = 'stuck_processing', updated_at = now()
  where direction = 'outbound' and state in ('processing', 'pending')
    and updated_at < now() - make_interval(secs => p_older_than_seconds);
  get diagnostics v_count = row_count;
  return v_count;
end$$;

revoke all on function
  koinon_whatsapp.message_rank(text),
  koinon_whatsapp.channel_message_reconcile(integer),
  koinon_whatsapp.channel_register(uuid, text, text),
  koinon_whatsapp.channel_get(uuid, uuid),
  koinon_whatsapp.channel_set_state(uuid, uuid, text, text),
  koinon_whatsapp.channel_message_begin(uuid, uuid, text, uuid),
  koinon_whatsapp.channel_message_result(uuid, uuid, text, text, text),
  koinon_whatsapp.channel_ingest_event(text, text, text, text, timestamptz, text, text, text, text)
  from public, anon, authenticated;
grant execute on function
  koinon_whatsapp.channel_message_reconcile(integer),
  koinon_whatsapp.channel_register(uuid, text, text),
  koinon_whatsapp.channel_get(uuid, uuid),
  koinon_whatsapp.channel_set_state(uuid, uuid, text, text),
  koinon_whatsapp.channel_message_begin(uuid, uuid, text, uuid),
  koinon_whatsapp.channel_message_result(uuid, uuid, text, text, text),
  koinon_whatsapp.channel_ingest_event(text, text, text, text, timestamptz, text, text, text, text)
  to koinon_whatsapp_gateway;
