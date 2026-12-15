-- Extend the existing audited Evolution pilot decision to QR/connection and single sends.
-- The private SECURITY DEFINER function exposes only an expiring boolean to the gateway role;
-- the underlying pilot table remains inaccessible to API and worker logins.
grant execute on function koinon_private.evolution_campaign_pilot_enabled(uuid)
  to koinon_whatsapp_gateway;
grant usage on schema koinon_private to koinon_whatsapp_gateway;

-- The organization pilot alone is not enough to authorize an individual send. Keep the
-- recipient allowlist private, expiring, and separately auditable under that pilot.
create table koinon_whatsapp.evolution_campaign_pilot_recipients (
  organization_id uuid not null,
  person_id uuid not null,
  enabled boolean not null default true,
  authorized_by text not null check (char_length(trim(authorized_by)) between 1 and 120),
  reason text not null check (char_length(trim(reason)) between 8 and 500),
  authorized_at timestamptz not null default now(),
  valid_until timestamptz not null,
  primary key (organization_id, person_id),
  foreign key (organization_id) references koinon_whatsapp.evolution_campaign_pilots
    (organization_id) on delete cascade,
  foreign key (organization_id, person_id) references public.people
    (organization_id, id) on delete cascade,
  check (valid_until > authorized_at)
);
alter table koinon_whatsapp.evolution_campaign_pilot_recipients enable row level security;
revoke all on koinon_whatsapp.evolution_campaign_pilot_recipients
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;

create function koinon_private.evolution_pilot_recipient_enabled(
  p_organization_id uuid, p_person_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from koinon_whatsapp.evolution_campaign_pilots p
    join koinon_whatsapp.evolution_campaign_pilot_recipients r
      on r.organization_id = p.organization_id
    where p.organization_id = p_organization_id and p.enabled and p.valid_until > now()
      and r.person_id = p_person_id and r.enabled and r.valid_until > now()
  )
$$;
revoke all on function koinon_private.evolution_pilot_recipient_enabled(uuid, uuid)
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;
grant execute on function koinon_private.evolution_pilot_recipient_enabled(uuid, uuid)
  to koinon_whatsapp_gateway;

create function koinon_private.require_evolution_channel_pilot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'evolution'
     and not koinon_private.evolution_campaign_pilot_enabled(new.organization_id) then
    raise exception 'Evolution pilot is not authorized' using errcode = '42501';
  end if;
  return new;
end$$;
revoke all on function koinon_private.require_evolution_channel_pilot()
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;
create trigger evolution_channel_requires_pilot
  before insert or update of organization_id, provider on public.whatsapp_channels
  for each row execute function koinon_private.require_evolution_channel_pilot();

-- Recheck the audited pilot and consent transactionally immediately before reserving any
-- individual Evolution message, in addition to the API checks. Campaign sends keep their
-- existing outbox/campaign revalidation path below.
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
  elsif v_channel.provider = 'evolution' then
    if not koinon_private.evolution_campaign_pilot_enabled(p_organization_id) then
      return jsonb_build_object('error', 'pilot_unavailable');
    end if;
    if not koinon_private.evolution_pilot_recipient_enabled(p_organization_id, p_person_id) then
      return jsonb_build_object('error', 'recipient_not_authorized');
    end if;
    v_reason := koinon_whatsapp.ineligibility(
      p_organization_id, p_person_id, p_purpose, 'canal');
    if v_reason is not null then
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
