-- Evolution real connection support. Additive; never applied remotely by this migration.
-- Keep secrets and QR material out of Postgres. Only the connected display identity and the
-- manager-controlled emergency sending pause are persisted with the tenant-owned channel.
alter table public.whatsapp_channels
  add column connected_phone text,
  add column sending_paused boolean not null default false,
  add constraint whatsapp_channel_connected_phone_check
    check (connected_phone is null or connected_phone ~ '^[0-9]{8,15}$');

create or replace function koinon_whatsapp.channel_get(p_channel_id uuid, p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'organizationId', c.organization_id,
    'provider', c.provider, 'externalInstanceId', c.external_instance_id, 'state', c.state,
    'simulated', c.simulated, 'lastChangeAt', c.last_state_change_at,
    'lastFailureCode', c.last_failure_code, 'createdAt', c.created_at,
    'phoneNumber', c.connected_phone, 'sendingPaused', c.sending_paused)
  from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.id = p_channel_id and c.organization_id = p_organization_id
$$;

create or replace function koinon_whatsapp.channel_list(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id,
    'organizationId', c.organization_id, 'provider', c.provider,
    'externalInstanceId', c.external_instance_id, 'state', c.state,
    'simulated', c.simulated, 'lastChangeAt', c.last_state_change_at,
    'lastFailureCode', c.last_failure_code, 'createdAt', c.created_at,
    'phoneNumber', c.connected_phone, 'sendingPaused', c.sending_paused)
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
      last_state_change_at = now(), updated_at = now(),
      connected_phone = case when p_state = 'disconnected' and provider = 'evolution'
                             then null else connected_phone end
  where id = p_channel_id and organization_id = p_organization_id;
  if v_old is distinct from p_state then
    perform koinon_whatsapp.activity_add(
      p_organization_id, p_channel_id,
      case p_state when 'disconnected' then 'disconnected' else 'state_changed' end,
      coalesce(p_failure_code, p_state), null);
  end if;
  return true;
end$$;

create function koinon_whatsapp.channel_set_phone(
  p_channel_id uuid, p_organization_id uuid, p_phone text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_phone is not null and p_phone !~ '^[0-9]{8,15}$' then
    raise exception 'invalid phone' using errcode = '22023';
  end if;
  update public.whatsapp_channels set connected_phone = p_phone, updated_at = now()
  where id = p_channel_id and organization_id = p_organization_id
    and provider = 'evolution';
  return found;
end$$;

create function koinon_whatsapp.channel_set_sending_paused(
  p_channel_id uuid, p_organization_id uuid, p_paused boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_old boolean;
begin
  select sending_paused into v_old from public.whatsapp_channels
  where id = p_channel_id and organization_id = p_organization_id for update;
  if not found then return false; end if;
  update public.whatsapp_channels set sending_paused = p_paused, updated_at = now()
  where id = p_channel_id and organization_id = p_organization_id;
  if v_old is distinct from p_paused then
    perform koinon_whatsapp.activity_add(p_organization_id, p_channel_id, 'state_changed',
      case when p_paused then 'sending_paused' else 'sending_resumed' end, null);
  end if;
  return true;
end$$;

revoke all on function
  koinon_whatsapp.channel_set_phone(uuid, uuid, text),
  koinon_whatsapp.channel_set_sending_paused(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  koinon_whatsapp.channel_set_phone(uuid, uuid, text),
  koinon_whatsapp.channel_set_sending_paused(uuid, uuid, boolean)
  to koinon_whatsapp_gateway;

-- Atomic send gate: serialize the emergency pause and message reservation on the tenant-owned
-- channel row, so a pause racing with a send cannot authorize a later operation.
create or replace function koinon_whatsapp.channel_message_begin(
  p_channel_id uuid, p_organization_id uuid, p_idempotency_key text, p_person_id uuid,
  p_purpose text default null, p_body_length integer default null,
  p_fingerprint text default null, p_fingerprint_version smallint default null,
  p_alternates text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_channel public.whatsapp_channels;
  v_row koinon_whatsapp.channel_messages;
  v_conflict boolean;
begin
  select c.* into v_channel from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.id = p_channel_id and c.organization_id = p_organization_id for update of c;
  if not found then
    raise exception 'channel not found or organization not active' using errcode = '42501';
  end if;
  if p_person_id is not null and not exists (
       select 1 from public.people where id = p_person_id
         and organization_id = p_organization_id) then
    raise exception 'recipient not found' using errcode = '42501';
  end if;
  -- Retries for a prior intent return the same row even if an operator paused after it ran.
  select * into v_row from koinon_whatsapp.channel_messages
  where channel_id = p_channel_id and idempotency_key = p_idempotency_key;
  if found then
    v_conflict := v_row.request_fingerprint is not null
      and v_row.request_fingerprint is distinct from p_fingerprint
      and v_row.request_fingerprint <> all (coalesce(p_alternates, array[]::text[]));
    return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', false,
                              'conflict', v_conflict);
  end if;
  if v_channel.sending_paused then
    return jsonb_build_object('error', 'sending_paused');
  end if;
  if v_channel.state <> 'connected' then
    return jsonb_build_object('error', 'channel_not_connected');
  end if;
  insert into koinon_whatsapp.channel_messages
    (organization_id, channel_id, direction, state, idempotency_key, person_id, purpose,
     body_length, request_fingerprint, fingerprint_version)
  values (p_organization_id, p_channel_id, 'outbound', 'processing', p_idempotency_key,
          p_person_id, p_purpose, p_body_length, p_fingerprint, p_fingerprint_version)
  returning * into v_row;
  perform koinon_whatsapp.activity_add(p_organization_id, p_channel_id, 'message_submitted',
                                       p_purpose, v_row.id);
  return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', true,
                            'conflict', false);
end$$;
