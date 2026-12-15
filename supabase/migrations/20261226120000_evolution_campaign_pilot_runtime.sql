-- Release gates for controlled Evolution campaign execution.
-- Empty by default: no organization is allowed to create or send a campaign until an operator
-- explicitly authorizes it. The gateway role receives no table access.

create table koinon_whatsapp.evolution_campaign_pilots (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  enabled boolean not null default false,
  authorized_by text not null check (char_length(trim(authorized_by)) between 1 and 120),
  reason text not null check (char_length(trim(reason)) between 8 and 500),
  authorized_at timestamptz not null default now(),
  valid_until timestamptz not null,
  check (valid_until > authorized_at)
);
alter table koinon_whatsapp.evolution_campaign_pilots enable row level security;
revoke all on koinon_whatsapp.evolution_campaign_pilots from public, anon, authenticated,
  service_role, koinon_whatsapp_gateway;

create function koinon_private.evolution_campaign_pilot_enabled(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from koinon_whatsapp.evolution_campaign_pilots p
    where p.organization_id = p_organization_id and p.enabled and p.valid_until > now()
  )
$$;
revoke all on function koinon_private.evolution_campaign_pilot_enabled(uuid)
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;

create function koinon_private.require_evolution_campaign_pilot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.channel_id is not null and not
      koinon_private.evolution_campaign_pilot_enabled(new.organization_id) then
    raise exception 'Evolution campaign pilot is not authorized' using errcode = '42501';
  end if;
  return new;
end$$;
revoke all on function koinon_private.require_evolution_campaign_pilot()
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;
create trigger evolution_campaign_requires_pilot
  before insert or update of channel_id, organization_id on public.whatsapp_campaigns
  for each row execute function koinon_private.require_evolution_campaign_pilot();

-- A claimed outbox row is revalidated transactionally at the last DB boundary before the
-- provider call. A pause/cancel/pilot revoke/consent or phone change after claim therefore
-- prevents a not-yet-started provider send. In-flight provider calls cannot be recalled.
create or replace function koinon_whatsapp.channel_message_begin(
  p_channel_id uuid, p_organization_id uuid, p_idempotency_key text, p_person_id uuid,
  p_purpose text default null, p_body_length integer default null,
  p_fingerprint text default null, p_fingerprint_version smallint default null,
  p_alternates text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row koinon_whatsapp.channel_messages;
  v_conflict boolean;
  v_channel public.whatsapp_channels%rowtype;
  v_outbox public.communication_outbox%rowtype;
  v_campaign public.whatsapp_campaigns%rowtype;
  v_reason text;
begin
  select c.* into v_channel from public.whatsapp_channels c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
    where c.id = p_channel_id and c.organization_id = p_organization_id
    for update of c;
  if not found then
    raise exception 'channel not found or organization not active' using errcode = '42501';
  end if;
  if v_channel.state <> 'connected' then
    return jsonb_build_object('error', 'channel_not_connected');
  end if;
  if v_channel.sending_paused then
    return jsonb_build_object('error', 'sending_paused');
  end if;
  if p_person_id is not null and not exists (
       select 1 from public.people where id = p_person_id
         and organization_id = p_organization_id) then
    raise exception 'recipient not found' using errcode = '42501';
  end if;

  select * into v_outbox from public.communication_outbox x
  where x.provider = 'evolution' and x.organization_id = p_organization_id
    and x.active_attempt_key = p_idempotency_key and x.status = 'processando'
  for update;
  if found then
    select * into v_campaign from public.whatsapp_campaigns c
    where c.id = v_outbox.campaign_id and c.organization_id = p_organization_id
      and c.channel_id = p_channel_id
    for update;
    if not found or v_campaign.cancelled_at is not null then
      return jsonb_build_object('error', 'campaign_cancelled');
    end if;
    if v_campaign.paused_at is not null then
      return jsonb_build_object('error', 'campaign_paused');
    end if;
    if v_outbox.person_id is distinct from p_person_id
       or v_outbox.purpose is distinct from p_purpose then
      return jsonb_build_object('error', 'recipient_not_authorized');
    end if;
    if not koinon_private.evolution_campaign_pilot_enabled(p_organization_id) then
      return jsonb_build_object('error', 'pilot_unavailable');
    end if;
    v_reason := koinon_whatsapp.ineligibility(
      p_organization_id, p_person_id, p_purpose, 'canal');
    if v_reason is not null or not exists (
      select 1 from public.people p where p.id = p_person_id
        and p.organization_id = p_organization_id
        and p.phone = v_outbox.recipient_phone
    ) then
      return jsonb_build_object('error', 'recipient_not_authorized');
    end if;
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
  select * into v_row from koinon_whatsapp.channel_messages
  where channel_id = p_channel_id and idempotency_key = p_idempotency_key;
  v_conflict := v_row.request_fingerprint is not null
    and v_row.request_fingerprint is distinct from p_fingerprint
    and v_row.request_fingerprint <> all (coalesce(p_alternates, array[]::text[]));
  return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'created', false,
                            'conflict', v_conflict);
end$$;

revoke all on function koinon_whatsapp.channel_message_begin(
  uuid, uuid, text, uuid, text, integer, text, smallint, text[])
  from public, anon, authenticated;
grant execute on function koinon_whatsapp.channel_message_begin(
  uuid, uuid, text, uuid, text, integer, text, smallint, text[])
  to koinon_whatsapp_gateway;

create or replace function koinon_whatsapp.evolution_campaign_release(
  p_outbox_id uuid, p_error text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare o public.communication_outbox%rowtype; next_status text;
begin
  if p_error is null or p_error not in (
    'recipient_not_authorized', 'channel_not_connected', 'sending_paused', 'provider_mismatch',
    'invalid_text', 'idempotency_unavailable', 'recipient_policy_unavailable',
    'campaign_paused', 'campaign_cancelled', 'pilot_unavailable'
  ) then raise exception 'invalid campaign release'; end if;
  select * into o from public.communication_outbox
    where id = p_outbox_id and provider = 'evolution' and status = 'processando' for update;
  if not found then return false; end if;
  next_status := case
    when p_error = 'recipient_not_authorized' then 'bloqueada_por_consentimento'
    when p_error in ('channel_not_connected', 'sending_paused', 'campaign_paused') then 'pendente'
    when p_error in ('campaign_cancelled', 'pilot_unavailable') then 'cancelada'
    else 'falhou' end;
  update public.communication_outbox set status = next_status, error_code = p_error,
    next_attempt_at = case when next_status = 'pendente' then now() + interval '1 minute' end,
    processed_at = case when next_status = 'pendente' then null else now() end,
    active_attempt_key = null, locked_at = null, updated_at = now() where id = o.id;
  insert into public.communication_delivery_attempts
    (organization_id, outbox_id, attempt, outcome, details)
  values (o.organization_id, o.id, o.attempts,
    case when p_error = 'recipient_not_authorized' then 'blocked'
      when next_status = 'cancelada' then 'cancelled' else 'failed' end,
    jsonb_build_object('error', p_error));
  return true;
end$$;
revoke all on function koinon_whatsapp.evolution_campaign_release(uuid,text)
  from public, anon, authenticated;
grant execute on function koinon_whatsapp.evolution_campaign_release(uuid,text)
  to koinon_whatsapp_gateway;

-- The original claim lock was per organization AND channel while rate caps are per
-- organization. Serialize the single low-volume campaign claim transaction globally so
-- two channels/worker replicas cannot both pass the same tenant's cap concurrently.
create function koinon_whatsapp.evolution_campaign_claim_serialized()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('salmo23:evolution_campaign_claim', 0));
  -- Reconcile stale claims against the current campaign/pilot state before the old
  -- dispatcher turns every >15m claim into uncertain. A paused row can resume later;
  -- cancellation/revocation stays terminal. Otherwise uncertainty is never retried.
  with reaped as (
    update public.communication_outbox x set
      status = case
        when c.cancelled_at is not null
          or not koinon_private.evolution_campaign_pilot_enabled(x.organization_id)
          then 'cancelada'
        when c.paused_at is not null then 'pendente'
        else 'resultado_incerto' end,
      error_code = case
        when c.cancelled_at is not null then 'campaign_cancelled'
        when not koinon_private.evolution_campaign_pilot_enabled(x.organization_id)
          then 'pilot_unavailable'
        when c.paused_at is not null then 'campaign_paused'
        else 'worker_interrupted' end,
      next_attempt_at = case when c.paused_at is not null
        and c.cancelled_at is null
        and koinon_private.evolution_campaign_pilot_enabled(x.organization_id)
        then now() + interval '1 minute' end,
      processed_at = case when c.paused_at is not null and c.cancelled_at is null
        and koinon_private.evolution_campaign_pilot_enabled(x.organization_id)
        then null else now() end,
      active_attempt_key = null, locked_at = null, updated_at = now()
    from public.whatsapp_campaigns c
    where c.id = x.campaign_id and c.organization_id = x.organization_id
      and x.provider = 'evolution' and x.status = 'processando'
      and x.locked_at < now() - interval '15 minutes'
    returning x.organization_id, x.id, x.attempts, x.status, x.error_code
  )
  insert into public.communication_delivery_attempts
    (organization_id, outbox_id, attempt, outcome, details)
  select organization_id, id, attempts,
    case when status = 'resultado_incerto' then 'unknown' else 'cancelled' end,
    jsonb_build_object('error', error_code)
  from reaped;
  return koinon_whatsapp.evolution_campaign_claim();
end$$;
revoke all on function koinon_whatsapp.evolution_campaign_claim()
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;
revoke all on function koinon_whatsapp.evolution_campaign_claim_serialized()
  from public, anon, authenticated, service_role;
grant execute on function koinon_whatsapp.evolution_campaign_claim_serialized()
  to koinon_whatsapp_gateway;
