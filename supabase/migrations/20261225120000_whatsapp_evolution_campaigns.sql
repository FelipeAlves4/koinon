-- Evolution campaigns reuse the existing campaign/outbox and channel ledger. No new queue.
-- Safe until messaging and Evolution commercial flags are explicitly enabled by an operator.

alter table public.whatsapp_campaigns
  add column channel_id uuid,
  add column paused_at timestamptz,
  add constraint whatsapp_campaign_channel_fk foreign key (channel_id, organization_id)
    references public.whatsapp_channels(id, organization_id);

alter table public.communication_outbox
  add column active_attempt_key text check (active_attempt_key is null or char_length(active_attempt_key) = 64);
alter table public.communication_outbox drop constraint communication_outbox_provider_check;
alter table public.communication_outbox add constraint communication_outbox_provider_check
  check (provider in ('simulado', 'whatsapp_cloud', 'waha', 'evolution'));
create index communication_outbox_evolution_due
  on public.communication_outbox (scheduled_at, id)
  where provider = 'evolution' and status = 'pendente';

create function koinon_private.preview_evolution_whatsapp_campaign(
  p_organization_id uuid, p_channel_id uuid, p_message jsonb, p_audience jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m record; channel public.whatsapp_channels%rowtype; church text;
  eligible integer; excluded jsonb; sample text;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into channel from public.whatsapp_channels
    where id = p_channel_id and organization_id = p_organization_id and provider = 'evolution';
  if not found or channel.state <> 'connected' or channel.sending_paused then
    raise exception 'Evolution channel unavailable';
  end if;
  select * into m from koinon_private.whatsapp_message(p_organization_id, p_message);
  if m.kind <> 'livre' then raise exception 'Evolution supports free text campaigns only'; end if;
  select name into church from public.organizations where id = p_organization_id;
  with audience as materialized (
    select * from koinon_private.whatsapp_audience(
      p_organization_id, p_audience, m.purpose, 'canal')
  )
  select (select count(*) from audience a where a.reason is null),
    coalesce((select jsonb_object_agg(x.reason, x.total) from (
      select a.reason, count(*) total from audience a where a.reason is not null group by a.reason
    ) x), '{}'::jsonb),
    (select (koinon_private.whatsapp_render(
      m.body, m.variables, m.texts, a.name, church, a.congregation)).rendered
      from audience a where a.reason is null order by a.name, a.person_id limit 1)
  into eligible, excluded, sample;
  return jsonb_build_object('eligible', eligible, 'excluded', excluded, 'sample', sample,
    'purpose', m.purpose, 'provider', 'evolution');
end$$;

create function koinon_private.create_evolution_whatsapp_campaign(
  p_organization_id uuid, p_channel_id uuid, p_request_key uuid, p_name text,
  p_message jsonb, p_audience jsonb, p_expected_eligible integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m record; channel public.whatsapp_channels%rowtype; church text; campaign uuid;
  eligible integer; excluded jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_request_key is null or char_length(trim(coalesce(p_name, ''))) not between 3 and 100 then
    raise exception 'invalid campaign';
  end if;
  select * into channel from public.whatsapp_channels
    where id = p_channel_id and organization_id = p_organization_id and provider = 'evolution'
    for update;
  if not found or channel.state <> 'connected' or channel.sending_paused
     or channel.connected_phone is null then
    raise exception 'Evolution channel unavailable';
  end if;
  select id into campaign from public.whatsapp_campaigns
    where organization_id = p_organization_id and request_key = p_request_key;
  if campaign is not null then return campaign; end if;
  select * into m from koinon_private.whatsapp_message(p_organization_id, p_message);
  if m.kind <> 'livre' then raise exception 'Evolution supports free text campaigns only'; end if;
  select name into church from public.organizations where id = p_organization_id;
  create temporary table whatsapp_evolution_selected on commit drop as
    select * from koinon_private.whatsapp_audience(
      p_organization_id, p_audience, m.purpose, 'canal');
  select count(*) filter (where reason is null) into eligible
    from pg_temp.whatsapp_evolution_selected;
  select coalesce(jsonb_object_agg(x.reason, x.total), '{}'::jsonb) into excluded from (
    select reason, count(*) total from pg_temp.whatsapp_evolution_selected
    where reason is not null group by reason
  ) x;
  if eligible = 0 then raise exception 'no eligible recipient'; end if;
  if eligible is distinct from p_expected_eligible then raise exception 'audience changed'; end if;
  insert into public.whatsapp_campaigns
    (organization_id, name, kind, template_id, template_name, purpose, phone_number_id, body,
     request_key, eligible, excluded, created_by, channel_id)
  values (p_organization_id, trim(p_name), 'livre', null, null, m.purpose,
    regexp_replace(channel.connected_phone, '[^0-9]', '', 'g'), m.body,
    p_request_key, eligible, excluded, koinon_private.current_identity_id(), p_channel_id)
  returning id into campaign;
  insert into public.communication_outbox
    (organization_id, campaign_id, person_id, purpose, provider, rendered_body,
     recipient_phone, scheduled_at, status, idempotency_key)
  select p_organization_id, campaign, s.person_id, m.purpose, 'evolution', r.rendered,
    s.phone, now(), 'pendente',
    encode(extensions.digest(campaign::text || ':' || s.person_id::text, 'sha256'), 'hex')
  from pg_temp.whatsapp_evolution_selected s
  cross join lateral koinon_private.whatsapp_render(
    m.body, m.variables, m.texts, s.name, church, s.congregation) r
  where s.reason is null;
  drop table pg_temp.whatsapp_evolution_selected;
  return campaign;
end$$;

create function koinon_private.set_evolution_whatsapp_campaign_paused(
  p_organization_id uuid, p_campaign_id uuid, p_paused boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  update public.whatsapp_campaigns set paused_at = case when p_paused then now() else null end
  where id = p_campaign_id and organization_id = p_organization_id and channel_id is not null
    and cancelled_at is null;
  return found;
end$$;

-- The outbox claim is serialized per tenant and channel, rate limited, and revalidates
-- consent, opt-out, archive state and the current phone after every queue delay.
create function koinon_whatsapp.evolution_campaign_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c record; o public.communication_outbox%rowtype; n integer; reason text;
  identity_key text;
begin
  update public.communication_outbox x set status = 'resultado_incerto',
    error_code = 'worker_interrupted', locked_at = null, updated_at = now()
  where x.provider = 'evolution' and x.status = 'processando'
    and x.locked_at < now() - interval '15 minutes';
  for c in
    select campaign.channel_id, campaign.organization_id
    from public.whatsapp_campaigns campaign
    join public.whatsapp_channels channel
      on channel.id = campaign.channel_id and channel.organization_id = campaign.organization_id
    join public.organizations org on org.id = campaign.organization_id and org.status = 'active'
    where campaign.channel_id is not null and campaign.cancelled_at is null
      and campaign.paused_at is null and channel.provider = 'evolution'
      and channel.state = 'connected' and not channel.sending_paused
      and exists (select 1 from public.communication_outbox x
        where x.campaign_id = campaign.id and x.organization_id = campaign.organization_id
          and x.provider = 'evolution' and x.status = 'pendente'
          and coalesce(x.next_attempt_at, x.scheduled_at) <= now())
    order by campaign.created_at, campaign.id
  loop
    identity_key := 'evolution:' || c.organization_id::text || ':' || c.channel_id::text;
    if not pg_try_advisory_xact_lock(hashtextextended(identity_key, 0)) then continue; end if;
    if (select count(*) from public.communication_delivery_attempts a
        join public.communication_outbox x on x.id = a.outbox_id
        where x.organization_id = c.organization_id and x.provider = 'evolution'
          and a.outcome = 'claimed' and a.created_at > now() - interval '1 minute') >= 5
       or (select count(*) from public.communication_delivery_attempts a
        join public.communication_outbox x on x.id = a.outbox_id
        where x.organization_id = c.organization_id and x.provider = 'evolution'
          and a.outcome = 'claimed' and a.created_at > now() - interval '24 hours') >= 100 then
      continue;
    end if;
    select x.* into o from public.communication_outbox x
      join public.whatsapp_campaigns campaign
        on campaign.id = x.campaign_id and campaign.organization_id = x.organization_id
      join public.whatsapp_channels channel
        on channel.id = campaign.channel_id and channel.organization_id = campaign.organization_id
      join public.organizations org on org.id = x.organization_id and org.status = 'active'
      where campaign.channel_id = c.channel_id and x.organization_id = c.organization_id
        and x.provider = 'evolution' and x.status = 'pendente'
        and campaign.cancelled_at is null and campaign.paused_at is null
        and channel.state = 'connected' and not channel.sending_paused
        and coalesce(x.next_attempt_at, x.scheduled_at) <= now()
      order by x.scheduled_at, x.id limit 1 for update of x skip locked;
    if not found then continue; end if;
    reason := koinon_whatsapp.ineligibility(o.organization_id, o.person_id, o.purpose, 'canal');
    if reason is null and not exists (select 1 from public.people p
        where p.id = o.person_id and p.organization_id = o.organization_id
          and p.phone = o.recipient_phone) then reason := 'telefone_alterado'; end if;
    if reason is not null then
      update public.communication_outbox set status =
        case when reason in ('sem_consentimento','descadastrado','arquivado')
          then 'bloqueada_por_consentimento' else 'falhou' end,
        error_code = reason, processed_at = now(), updated_at = now() where id = o.id;
      insert into public.communication_delivery_attempts
        (organization_id, outbox_id, attempt, outcome, details)
        values (o.organization_id, o.id, o.attempts, 'blocked', jsonb_build_object('reason', reason));
      continue;
    end if;
    n := o.attempts + 1;
    identity_key := encode(extensions.digest(o.idempotency_key || ':' || n::text, 'sha256'), 'hex');
    update public.communication_outbox set status = 'processando', attempts = n,
      active_attempt_key = identity_key, locked_at = now(), updated_at = now()
      where id = o.id returning * into o;
    insert into public.communication_delivery_attempts
      (organization_id, outbox_id, attempt, outcome)
      values (o.organization_id, o.id, o.attempts, 'claimed');
    return jsonb_build_object('id', o.id, 'organizationId', o.organization_id,
      'channelId', c.channel_id, 'personId', o.person_id, 'purpose', o.purpose,
      'text', o.rendered_body, 'idempotencyKey', identity_key);
  end loop;
  return null;
end$$;

create function koinon_whatsapp.evolution_campaign_release(
  p_outbox_id uuid, p_error text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare o public.communication_outbox%rowtype; next_status text;
begin
  if p_error is null or p_error not in ('recipient_not_authorized', 'channel_not_connected',
      'sending_paused', 'provider_mismatch', 'invalid_text', 'idempotency_unavailable',
      'recipient_policy_unavailable') then raise exception 'invalid campaign release'; end if;
  select * into o from public.communication_outbox
    where id = p_outbox_id and provider = 'evolution' and status = 'processando' for update;
  if not found then return false; end if;
  next_status := case when p_error = 'recipient_not_authorized'
    then 'bloqueada_por_consentimento'
    when p_error in ('channel_not_connected', 'sending_paused') then 'pendente'
    else 'falhou' end;
  update public.communication_outbox set status = next_status, error_code = p_error,
    next_attempt_at = case when next_status = 'pendente' then now() + interval '1 minute' end,
    processed_at = case when next_status = 'pendente' then null else now() end,
    active_attempt_key = null, locked_at = null, updated_at = now() where id = o.id;
  insert into public.communication_delivery_attempts
    (organization_id, outbox_id, attempt, outcome, details)
  values (o.organization_id, o.id, o.attempts,
    case when p_error = 'recipient_not_authorized' then 'blocked' else 'failed' end,
    jsonb_build_object('error', p_error));
  return true;
end$$;

create function koinon_private.sync_evolution_campaign_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare next_status text; retryable boolean;
begin
  if new.idempotency_key is null then return new; end if;
  retryable := new.state = 'failed'
    and new.failure_code in ('provider_unavailable', 'provider_rate_limited');
  next_status := case new.state
    when 'accepted' then 'aceita' when 'sent' then 'enviada'
    when 'delivered' then 'entregue' when 'read' then 'lida'
    when 'delivery_unknown' then 'resultado_incerto' when 'cancelled' then 'cancelada'
    when 'failed' then case when retryable then 'pendente' else 'falhou' end
    else null end;
  if next_status is null then return new; end if;
  update public.communication_outbox x set status =
      case when retryable and x.attempts < 5 then 'pendente' else next_status end,
    provider_message_id = coalesce(new.external_message_id, x.provider_message_id),
    sent_at = case when new.state in ('sent','delivered','read') then coalesce(x.sent_at, now()) else x.sent_at end,
    delivered_at = case when new.state in ('delivered','read') then coalesce(x.delivered_at, now()) else x.delivered_at end,
    read_at = case when new.state = 'read' then coalesce(x.read_at, now()) else x.read_at end,
    error_code = case when new.failure_code is not null then left(new.failure_code, 40) else x.error_code end,
    next_attempt_at = case when retryable and x.attempts < 5
      then now() + make_interval(secs => least(3600, 30 * (2 ^ greatest(x.attempts - 1, 0))::integer)) end,
    processed_at = case when retryable and x.attempts < 5 then null else now() end,
    locked_at = null, updated_at = now()
  where x.provider = 'evolution' and x.active_attempt_key = new.idempotency_key
    and x.status in ('processando', 'resultado_incerto', 'aceita', 'enviada', 'entregue');
  if found and new.state in ('accepted','sent','failed','delivery_unknown','cancelled') then
    insert into public.communication_delivery_attempts
      (organization_id, outbox_id, attempt, outcome, details)
    select x.organization_id, x.id, x.attempts,
      case new.state when 'accepted' then 'sent' when 'sent' then 'sent'
        when 'failed' then case when retryable then 'failed' else 'failed' end
        when 'delivery_unknown' then 'unknown' else 'cancelled' end,
      jsonb_strip_nulls(jsonb_build_object('error', left(new.failure_code, 40)))
    from public.communication_outbox x
    where x.provider = 'evolution' and x.active_attempt_key = new.idempotency_key;
  end if;
  return new;
end$$;

create trigger evolution_campaign_message_status
  after update of state, external_message_id, failure_code on koinon_whatsapp.channel_messages
  for each row execute function koinon_private.sync_evolution_campaign_message();

create function public.preview_evolution_whatsapp_campaign(
  p_organization_id uuid, p_channel_id uuid, p_message jsonb, p_audience jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select koinon_private.preview_evolution_whatsapp_campaign(
    p_organization_id, p_channel_id, p_message, p_audience)$$;
create function public.create_evolution_whatsapp_campaign(
  p_organization_id uuid, p_channel_id uuid, p_request_key uuid, p_name text,
  p_message jsonb, p_audience jsonb, p_expected_eligible integer)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.create_evolution_whatsapp_campaign(
    p_organization_id, p_channel_id, p_request_key, p_name, p_message, p_audience,
    p_expected_eligible)$$;
create function public.set_evolution_whatsapp_campaign_paused(
  p_organization_id uuid, p_campaign_id uuid, p_paused boolean)
returns boolean language sql security invoker set search_path = '' as $$
  select koinon_private.set_evolution_whatsapp_campaign_paused(
    p_organization_id, p_campaign_id, p_paused)$$;

revoke all on function koinon_private.preview_evolution_whatsapp_campaign(uuid,uuid,jsonb,jsonb),
  koinon_private.create_evolution_whatsapp_campaign(uuid,uuid,uuid,text,jsonb,jsonb,integer),
  koinon_private.set_evolution_whatsapp_campaign_paused(uuid,uuid,boolean),
  koinon_whatsapp.evolution_campaign_claim(),
  koinon_whatsapp.evolution_campaign_release(uuid,text),
  koinon_private.sync_evolution_campaign_message()
  from public, anon, authenticated;
grant execute on function
  koinon_private.preview_evolution_whatsapp_campaign(uuid,uuid,jsonb,jsonb),
  koinon_private.create_evolution_whatsapp_campaign(uuid,uuid,uuid,text,jsonb,jsonb,integer),
  koinon_private.set_evolution_whatsapp_campaign_paused(uuid,uuid,boolean)
  to authenticated;
grant execute on function koinon_whatsapp.evolution_campaign_claim()
  to koinon_whatsapp_gateway;
grant execute on function koinon_whatsapp.evolution_campaign_release(uuid,text)
  to koinon_whatsapp_gateway;
revoke all on function public.preview_evolution_whatsapp_campaign(uuid,uuid,jsonb,jsonb),
  public.create_evolution_whatsapp_campaign(uuid,uuid,uuid,text,jsonb,jsonb,integer),
  public.set_evolution_whatsapp_campaign_paused(uuid,uuid,boolean) from public, anon;
grant execute on function public.preview_evolution_whatsapp_campaign(uuid,uuid,jsonb,jsonb),
  public.create_evolution_whatsapp_campaign(uuid,uuid,uuid,text,jsonb,jsonb,integer),
  public.set_evolution_whatsapp_campaign_paused(uuid,uuid,boolean) to authenticated;
