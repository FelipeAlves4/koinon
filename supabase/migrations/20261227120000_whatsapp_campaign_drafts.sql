-- Campaign drafts are private, manager-scoped records. They never create outbox rows.
-- A separate authorization RPC revalidates the audience and atomically materializes
-- the campaign/outbox only after an explicit user confirmation.
create table koinon_whatsapp.campaign_drafts (
  id uuid primary key default gen_random_uuid(),
  authorization_key uuid not null unique default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 3 and 100),
  provider text not null check (provider in ('cloud', 'evolution')),
  channel_id uuid,
  message jsonb not null check (jsonb_typeof(message) = 'object'),
  audience jsonb not null check (jsonb_typeof(audience) = 'object'),
  scheduled_at timestamptz,
  schedule_timezone text,
  reviewed_at timestamptz,
  reviewed_eligible integer,
  created_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  foreign key (channel_id, organization_id)
    references public.whatsapp_channels(id, organization_id),
  check ((scheduled_at is null) = (schedule_timezone is null)),
  check (reviewed_eligible is null or reviewed_eligible >= 0)
);
alter table koinon_whatsapp.campaign_drafts enable row level security;
revoke all on koinon_whatsapp.campaign_drafts from public, anon, authenticated,
  service_role, koinon_whatsapp_gateway;

alter table public.whatsapp_campaigns
  add column lifecycle_state text not null default 'processing'
    check (lifecycle_state in ('scheduled', 'processing', 'paused', 'cancelled', 'completed')),
  add column scheduled_at timestamptz,
  add column schedule_timezone text,
  add column authorized_at timestamptz,
  add column authorized_by uuid references koinon_private.identities(id),
  add column source_draft_id uuid;
create unique index whatsapp_campaigns_source_draft_id
  on public.whatsapp_campaigns (organization_id, source_draft_id)
  where source_draft_id is not null;
update public.whatsapp_campaigns c set
  lifecycle_state = case when c.cancelled_at is not null then 'cancelled'
    when c.paused_at is not null then 'paused'
    when exists (select 1 from public.communication_outbox x where x.campaign_id=c.id
      and x.organization_id=c.organization_id and x.status in ('agendada','pendente','processando'))
      then 'processing' else 'completed' end,
  authorized_at = c.created_at,
  authorized_by = c.created_by;
alter table public.whatsapp_campaigns add constraint whatsapp_campaign_schedule_pair
  check ((scheduled_at is null) = (schedule_timezone is null));

create function koinon_private.sync_campaign_lifecycle_from_controls()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cancelled_at is not null then new.lifecycle_state := 'cancelled';
  elsif new.paused_at is not null then new.lifecycle_state := 'paused';
  elsif exists (select 1 from public.communication_outbox x
    where x.campaign_id=new.id and x.organization_id=new.organization_id
      and x.status in ('agendada','pendente','processando')) then
    new.lifecycle_state := case when new.scheduled_at > now() then 'scheduled' else 'processing' end;
  else new.lifecycle_state := 'completed'; end if;
  return new;
end$$;
create trigger whatsapp_campaign_lifecycle_controls
  before update of paused_at,cancelled_at on public.whatsapp_campaigns
  for each row execute function koinon_private.sync_campaign_lifecycle_from_controls();

create function koinon_private.sync_campaign_lifecycle_from_outbox()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.campaign_id is null then return new; end if;
  update public.whatsapp_campaigns c set lifecycle_state=case
    when c.cancelled_at is not null then 'cancelled'
    when c.paused_at is not null then 'paused'
    when exists (select 1 from public.communication_outbox x
      where x.campaign_id=c.id and x.organization_id=c.organization_id
        and x.status in ('agendada','pendente','processando'))
      then case when c.scheduled_at > now() then 'scheduled' else 'processing' end
    else 'completed' end
  where c.id=new.campaign_id and c.organization_id=new.organization_id
    and c.lifecycle_state not in ('cancelled','paused');
  return new;
end$$;
create trigger communication_outbox_campaign_lifecycle
  after insert or update of status on public.communication_outbox
  for each row execute function koinon_private.sync_campaign_lifecycle_from_outbox();

create function koinon_private.save_whatsapp_campaign_draft(
  p_organization_id uuid, p_draft_id uuid, p_name text, p_provider text, p_channel_id uuid,
  p_message jsonb, p_audience jsonb, p_scheduled_at timestamptz, p_schedule_timezone text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m record; draft_id uuid;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  delete from koinon_whatsapp.campaign_drafts
    where organization_id=p_organization_id and expires_at <= now();
  if p_provider not in ('cloud','evolution')
     or char_length(trim(coalesce(p_name,''))) not between 3 and 100
     or (p_provider='cloud' and p_channel_id is not null)
     or ((p_scheduled_at is null) <> (p_schedule_timezone is null))
     or (p_schedule_timezone is not null and not exists (
       select 1 from pg_catalog.pg_timezone_names where name=p_schedule_timezone)) then
    raise exception 'invalid campaign draft';
  end if;
  select * into m from koinon_private.whatsapp_message(p_organization_id,p_message);
  if p_provider='evolution' and m.kind <> 'livre' then
    raise exception 'Evolution supports free text campaigns only';
  end if;
  -- This validates organization scope and audience bounds without persisting contact data.
  perform 1 from koinon_private.whatsapp_audience(p_organization_id,p_audience,m.purpose,m.kind);
  if not found then raise exception 'no eligible recipient'; end if;
  if p_channel_id is not null and not exists (
    select 1 from public.whatsapp_channels ch where ch.id=p_channel_id
      and ch.organization_id=p_organization_id and ch.provider='evolution') then
    raise exception 'Evolution channel unavailable';
  end if;
  if p_draft_id is null then
    insert into koinon_whatsapp.campaign_drafts
      (organization_id,name,provider,channel_id,message,audience,scheduled_at,
       schedule_timezone,created_by)
    values (p_organization_id,trim(p_name),p_provider,p_channel_id,p_message,p_audience,
      p_scheduled_at,p_schedule_timezone,koinon_private.current_identity_id())
    returning id into draft_id;
  else
    update koinon_whatsapp.campaign_drafts set name=trim(p_name),provider=p_provider,
      channel_id=p_channel_id,message=p_message,audience=p_audience,
      scheduled_at=p_scheduled_at,schedule_timezone=p_schedule_timezone,
      reviewed_at=null,reviewed_eligible=null,updated_at=now(),
      expires_at=now()+interval '90 days'
    where id=p_draft_id and organization_id=p_organization_id
      and created_by=koinon_private.current_identity_id() and expires_at>now()
    returning id into draft_id;
    if draft_id is null then raise exception 'campaign draft not found'; end if;
  end if;
  return draft_id;
end$$;

create function koinon_private.list_whatsapp_campaign_drafts(p_organization_id uuid)
returns table (id uuid,name text,provider text,channel_id uuid,message jsonb,audience jsonb,
  scheduled_at timestamptz,schedule_timezone text,updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  delete from koinon_whatsapp.campaign_drafts
    where organization_id=p_organization_id and expires_at <= now();
  return query select d.id,d.name,d.provider,d.channel_id,d.message,d.audience,
    d.scheduled_at,d.schedule_timezone,d.updated_at from koinon_whatsapp.campaign_drafts d
    where d.organization_id=p_organization_id
      and d.created_by=koinon_private.current_identity_id()
    order by d.updated_at desc limit 100;
end$$;

create function koinon_private.review_whatsapp_campaign_draft(
  p_organization_id uuid,p_draft_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d koinon_whatsapp.campaign_drafts%rowtype; result jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into d from koinon_whatsapp.campaign_drafts where id=p_draft_id
    and organization_id=p_organization_id and created_by=koinon_private.current_identity_id()
    and expires_at>now()
    for update;
  if not found then raise exception 'campaign draft not found'; end if;
  if d.provider='evolution' then
    result := koinon_private.preview_evolution_whatsapp_campaign(
      p_organization_id,d.channel_id,d.message,d.audience);
  else
    result := koinon_private.preview_whatsapp_campaign(p_organization_id,d.message,d.audience);
  end if;
  update koinon_whatsapp.campaign_drafts set reviewed_at=now(),
    reviewed_eligible=(result->>'eligible')::integer,updated_at=now() where id=d.id;
  return result || jsonb_build_object('draftId',d.id);
end$$;

create function koinon_private.delete_whatsapp_campaign_draft(
  p_organization_id uuid,p_draft_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  delete from koinon_whatsapp.campaign_drafts where id=p_draft_id
    and organization_id=p_organization_id and created_by=koinon_private.current_identity_id();
  return found;
end$$;

create function koinon_private.authorize_whatsapp_campaign_draft(
  p_organization_id uuid,p_draft_id uuid,p_expected_eligible integer,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d koinon_whatsapp.campaign_drafts%rowtype; preview jsonb; v_campaign_id uuid;
  effective_at timestamptz; now_at timestamptz := now(); v_campaign_state text;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_confirm is distinct from true then
    raise exception 'explicit campaign confirmation required';
  end if;
  select c.id,c.lifecycle_state into v_campaign_id,v_campaign_state from public.whatsapp_campaigns c
    where c.organization_id=p_organization_id and c.source_draft_id=p_draft_id;
  if v_campaign_id is not null then
    return jsonb_build_object('campaignId',v_campaign_id,'state',v_campaign_state);
  end if;
  select * into d from koinon_whatsapp.campaign_drafts where id=p_draft_id
    and organization_id=p_organization_id and created_by=koinon_private.current_identity_id()
    and expires_at>now()
    for update;
  if not found then
    -- A concurrent retry may have waited for the first authorization to commit,
    -- which consumes the draft. Recover from the campaign bound to that draft.
    select c.id,c.lifecycle_state into v_campaign_id,v_campaign_state
      from public.whatsapp_campaigns c
      where c.organization_id=p_organization_id and c.source_draft_id=p_draft_id;
    if v_campaign_id is not null then
      return jsonb_build_object('campaignId',v_campaign_id,'state',v_campaign_state);
    end if;
    raise exception 'campaign draft not found';
  end if;
  if d.reviewed_at is null or d.reviewed_eligible is distinct from p_expected_eligible then
    raise exception 'campaign review required';
  end if;
  effective_at := coalesce(d.scheduled_at,now_at);
  if effective_at < now_at + interval '5 minutes'
     and d.scheduled_at is not null then raise exception 'schedule must be at least five minutes ahead'; end if;
  if effective_at > now_at + interval '90 days' then raise exception 'schedule exceeds 90 days'; end if;
  if d.provider='evolution' then
    preview := koinon_private.preview_evolution_whatsapp_campaign(
      p_organization_id,d.channel_id,d.message,d.audience);
    if d.reviewed_eligible is distinct from (preview->>'eligible')::integer
       or p_expected_eligible is distinct from (preview->>'eligible')::integer then
      raise exception 'audience changed';
    end if;
    v_campaign_id := koinon_private.create_evolution_whatsapp_campaign(
      p_organization_id,d.channel_id,d.authorization_key,d.name,d.message,d.audience,p_expected_eligible);
  else
    preview := koinon_private.preview_whatsapp_campaign(p_organization_id,d.message,d.audience);
    if d.reviewed_eligible is distinct from (preview->>'eligible')::integer
       or p_expected_eligible is distinct from (preview->>'eligible')::integer then
      raise exception 'audience changed';
    end if;
    v_campaign_id := koinon_private.create_whatsapp_campaign(
      p_organization_id,d.authorization_key,d.name,d.message,d.audience,p_expected_eligible);
  end if;
  update public.whatsapp_campaigns set
    scheduled_at=d.scheduled_at,schedule_timezone=d.schedule_timezone,
    authorized_at=now_at,authorized_by=koinon_private.current_identity_id(),
    source_draft_id=d.id,
    lifecycle_state=case when d.scheduled_at is not null then 'scheduled' else 'processing' end
  where id=v_campaign_id and organization_id=p_organization_id;
  update public.communication_outbox set scheduled_at=effective_at,updated_at=now_at
    where communication_outbox.campaign_id=v_campaign_id
      and communication_outbox.organization_id=p_organization_id
      and communication_outbox.status='pendente';
  delete from koinon_whatsapp.campaign_drafts where id=d.id and organization_id=p_organization_id;
  return jsonb_build_object('campaignId',v_campaign_id,'state',
    case when d.scheduled_at is not null then 'scheduled' else 'processing' end);
end$$;

create function public.save_whatsapp_campaign_draft(
  p_organization_id uuid,p_draft_id uuid,p_name text,p_provider text,p_channel_id uuid,
  p_message jsonb,p_audience jsonb,p_scheduled_at timestamptz,p_schedule_timezone text)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.save_whatsapp_campaign_draft(p_organization_id,p_draft_id,p_name,
    p_provider,p_channel_id,p_message,p_audience,p_scheduled_at,p_schedule_timezone)$$;
create function public.list_whatsapp_campaign_drafts(p_organization_id uuid)
returns table (id uuid,name text,provider text,channel_id uuid,message jsonb,audience jsonb,
  scheduled_at timestamptz,schedule_timezone text,updated_at timestamptz)
language sql security invoker set search_path = '' as $$
  select * from koinon_private.list_whatsapp_campaign_drafts(p_organization_id)$$;
create function public.review_whatsapp_campaign_draft(p_organization_id uuid,p_draft_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select koinon_private.review_whatsapp_campaign_draft(p_organization_id,p_draft_id)$$;
create function public.delete_whatsapp_campaign_draft(p_organization_id uuid,p_draft_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  select koinon_private.delete_whatsapp_campaign_draft(p_organization_id,p_draft_id)$$;
create function public.authorize_whatsapp_campaign_draft(
  p_organization_id uuid,p_draft_id uuid,p_expected_eligible integer,p_confirm boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select koinon_private.authorize_whatsapp_campaign_draft(
    p_organization_id,p_draft_id,p_expected_eligible,p_confirm)$$;

revoke all on function koinon_private.save_whatsapp_campaign_draft(uuid,uuid,text,text,uuid,jsonb,jsonb,timestamptz,text),
  koinon_private.list_whatsapp_campaign_drafts(uuid),
  koinon_private.review_whatsapp_campaign_draft(uuid,uuid),
  koinon_private.delete_whatsapp_campaign_draft(uuid,uuid),
  koinon_private.authorize_whatsapp_campaign_draft(uuid,uuid,integer,boolean)
  , koinon_private.sync_campaign_lifecycle_from_controls(),
  koinon_private.sync_campaign_lifecycle_from_outbox()
  from public,anon,authenticated,service_role,koinon_whatsapp_gateway;
revoke all on function public.save_whatsapp_campaign_draft(uuid,uuid,text,text,uuid,jsonb,jsonb,timestamptz,text),
  public.list_whatsapp_campaign_drafts(uuid),public.review_whatsapp_campaign_draft(uuid,uuid),
  public.delete_whatsapp_campaign_draft(uuid,uuid),
  public.authorize_whatsapp_campaign_draft(uuid,uuid,integer,boolean) from public,anon;
grant execute on function koinon_private.save_whatsapp_campaign_draft(uuid,uuid,text,text,uuid,jsonb,jsonb,timestamptz,text),
  koinon_private.list_whatsapp_campaign_drafts(uuid),
  koinon_private.review_whatsapp_campaign_draft(uuid,uuid),
  koinon_private.delete_whatsapp_campaign_draft(uuid,uuid),
  koinon_private.authorize_whatsapp_campaign_draft(uuid,uuid,integer,boolean)
  to authenticated;
grant execute on function public.save_whatsapp_campaign_draft(uuid,uuid,text,text,uuid,jsonb,jsonb,timestamptz,text),
  public.list_whatsapp_campaign_drafts(uuid),public.review_whatsapp_campaign_draft(uuid,uuid),
  public.delete_whatsapp_campaign_draft(uuid,uuid),
  public.authorize_whatsapp_campaign_draft(uuid,uuid,integer,boolean) to authenticated;
