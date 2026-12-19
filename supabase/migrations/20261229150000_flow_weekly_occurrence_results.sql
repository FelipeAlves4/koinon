-- Weekly Flow: every due occurrence gets a result the manager can read, and an
-- occurrence more than one hour late is never sent.
-- Additive only. flow_prepare_weekly_due keeps its signature, its pg_cron job, the
-- idempotency keys, the consent/audience revalidation and the serialized Evolution claim.
-- No flag, provider or hosted database is touched by this file.
create table public.communication_automation_occurrences(
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null,
  automation_id uuid not null,
  occurrence_at timestamptz not null,
  outcome text not null check (outcome in ('aguardando','preparada','perdida','sem_destinatarios','sem_elegiveis','cancelada')),
  reason text check (reason is null or reason in ('canal_indisponivel','piloto_indisponivel','organizacao_inativa','modelo_inativo','atrasada','rotina_alterada','nao_processada')),
  queued_count integer check (queued_count is null or queued_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, automation_id) references public.communication_automations(organization_id,id) on delete cascade,
  unique (automation_id, occurrence_at)
);
create index communication_automation_occurrences_recent
  on public.communication_automation_occurrences (organization_id, occurrence_at desc);
create index communication_automation_occurrences_waiting
  on public.communication_automation_occurrences (automation_id) where outcome='aguardando';
alter table public.communication_automation_occurrences enable row level security;
revoke all on public.communication_automation_occurrences from public, anon, authenticated;
grant select on public.communication_automation_occurrences to authenticated;
create policy flow_weekly_occurrences_manager_read on public.communication_automation_occurrences
  for select to authenticated using (koinon_private.has_active_membership(organization_id,'gestor'));

-- MVP rule: a weekly occurrence may be prepared up to one hour after its scheduled time.
-- After that it is recorded as lost and the routine moves on to next week.
create or replace function koinon_private.flow_weekly_late_after()
returns interval language sql immutable set search_path='' as $$select interval '1 hour'$$;

-- A final result is never overwritten; only a waiting row can change, and only when something changed.
create or replace function koinon_private.flow_weekly_record_occurrence(
  p_organization_id uuid,p_automation_id uuid,p_occurrence timestamptz,p_outcome text,p_reason text,p_queued integer)
returns void language sql security definer set search_path='' as $$
  insert into public.communication_automation_occurrences
    (organization_id,automation_id,occurrence_at,outcome,reason,queued_count)
  values (p_organization_id,p_automation_id,p_occurrence,p_outcome,p_reason,p_queued)
  on conflict (automation_id,occurrence_at) do update
    set outcome=excluded.outcome,reason=excluded.reason,queued_count=excluded.queued_count,updated_at=now()
    where communication_automation_occurrences.outcome='aguardando'
      and (communication_automation_occurrences.outcome,communication_automation_occurrences.reason,
           communication_automation_occurrences.queued_count)
          is distinct from (excluded.outcome,excluded.reason,excluded.queued_count);
$$;
revoke all on function koinon_private.flow_weekly_late_after(),
  koinon_private.flow_weekly_record_occurrence(uuid,uuid,timestamptz,text,text,integer)
  from public,anon,authenticated;

-- A message already prepared must not leave days later either (worker stopped, send flags off,
-- pilot expired). Any weekly Evolution message still waiting more than the tolerance after its
-- occurrence is cancelled and recorded. It runs on every scheduler tick and on every worker claim,
-- so it also holds when pg_cron or the worker is the only part that is running.
create or replace function koinon_private.flow_weekly_expire_stale(p_organization_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare r record; v_total integer:=0; v_campaigns uuid[]:='{}'; v_automations uuid[]:='{}'; v_times timestamptz[]:='{}';
begin
 for r in
   update public.communication_outbox x set status='cancelada',error_code='weekly_occurrence_expired',
     last_error='weekly_occurrence_expired',next_attempt_at=null,processed_at=now(),updated_at=now()
   where x.provider='evolution' and x.status in ('agendada','pendente')
     and x.scheduled_at < now()-koinon_private.flow_weekly_late_after()
     and (p_organization_id is null or x.organization_id=p_organization_id)
     and exists(select 1 from public.communication_automations a
       where a.id=x.automation_id and a.organization_id=x.organization_id and a.trigger_type='semanal')
   returning x.id,x.organization_id,x.automation_id,x.campaign_id,x.attempts,x.scheduled_at
 loop
   insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details)
     values(r.organization_id,r.id,r.attempts,'cancelled',jsonb_build_object('reason','weekly_occurrence_expired'));
   v_total:=v_total+1;
   if r.campaign_id is not null then v_campaigns:=array_append(v_campaigns,r.campaign_id); end if;
   v_automations:=array_append(v_automations,r.automation_id);
   v_times:=array_append(v_times,r.scheduled_at);
 end loop;
 if v_total>0 then
   update public.whatsapp_campaigns c set cancelled_at=now()
     where c.id=any(v_campaigns) and c.cancelled_at is null
       and not exists(select 1 from public.communication_outbox y where y.campaign_id=c.id
         and y.organization_id=c.organization_id and y.status in ('agendada','pendente','processando'));
   update public.communication_automation_occurrences o set outcome='perdida',reason='nao_processada',updated_at=now()
     from unnest(v_automations,v_times) as t(automation_id,occurrence_at)
     where o.automation_id=t.automation_id and o.occurrence_at=t.occurrence_at and o.outcome='preparada'
       and not exists(select 1 from public.communication_outbox y where y.automation_id=o.automation_id
         and y.scheduled_at=o.occurrence_at and y.status<>'cancelada');
 end if;
 return v_total;
end$$;
revoke all on function koinon_private.flow_weekly_expire_stale(uuid) from public,anon,authenticated;

create or replace function koinon_private.flow_prepare_weekly_due(p_limit integer,p_organization_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare a public.communication_automations%rowtype; c public.whatsapp_channels%rowtype;
  v_occurrence timestamptz; v_request uuid; v_campaign uuid; v_count integer;
  v_body text; v_total integer:=0; v_reason text; v_outcome text; v_queued integer; v_next timestamptz;
begin
 if p_limit not between 1 and 20 then raise exception 'invalid weekly flow limit'; end if;
 perform koinon_private.flow_weekly_expire_stale(p_organization_id);
 -- A waiting result whose routine was paused or edited no longer describes a pending occurrence.
 update public.communication_automation_occurrences o
   set outcome='cancelada',reason='rotina_alterada',updated_at=now()
   where o.outcome='aguardando' and (p_organization_id is null or o.organization_id=p_organization_id)
     and not exists(select 1 from public.communication_automations x
       where x.id=o.automation_id and x.active and x.next_run_at=o.occurrence_at);
 for a in select * from public.communication_automations
   where active and trigger_type='semanal' and next_run_at<=now()
     and (p_organization_id is null or organization_id=p_organization_id)
   order by next_run_at,id for update skip locked loop
   v_occurrence:=a.next_run_at;
   v_next:=koinon_private.flow_next_weekly_run(a.weekly_day,a.send_time,now());
   select * into c from public.whatsapp_channels
     where id=a.weekly_channel_id and organization_id=a.organization_id
       and provider='evolution' and state='connected' and not sending_paused
       and connected_phone is not null for update;
   select t.body into v_body from public.communication_templates t
     where t.id=a.template_id and t.organization_id=a.organization_id and t.active;
   v_reason:=case
     when not exists(select 1 from public.organizations o where o.id=a.organization_id and o.status='active') then 'organizacao_inativa'
     when c.id is null then 'canal_indisponivel'
     when not koinon_private.evolution_campaign_pilot_enabled(a.organization_id) then 'piloto_indisponivel'
     when v_body is null then 'modelo_inativo'
     else null end;
   -- Too late: never send it days afterwards. Record why and wait for the next week.
   if now()-v_occurrence > koinon_private.flow_weekly_late_after() then
     perform koinon_private.flow_weekly_record_occurrence(a.organization_id,a.id,v_occurrence,'perdida',coalesce(v_reason,'atrasada'),0);
     update public.communication_automations set next_run_at=v_next,updated_at=now() where id=a.id;
     continue;
   end if;
   -- Still inside the window: keep trying every minute and say what is blocking it.
   if v_reason is not null then
     perform koinon_private.flow_weekly_record_occurrence(a.organization_id,a.id,v_occurrence,'aguardando',v_reason,null);
     continue;
   end if;
   if not exists(select 1 from public.communication_automation_recipients r
      where r.organization_id=a.organization_id and r.automation_id=a.id) then
     perform koinon_private.flow_weekly_record_occurrence(a.organization_id,a.id,v_occurrence,'sem_destinatarios',null,0);
     update public.communication_automations set next_run_at=v_next,updated_at=now() where id=a.id;
     continue;
   end if;
   v_request:=md5(a.id::text||':'||v_occurrence::text)::uuid;
   v_outcome:='preparada'; v_queued:=0;
   select id into v_campaign from public.whatsapp_campaigns
     where organization_id=a.organization_id and request_key=v_request;
   if v_campaign is null then
     select count(*) into v_count from koinon_private.whatsapp_audience(
       a.organization_id,
       jsonb_build_object('personIds',(
         select coalesce(jsonb_agg(x.person_id),'[]'::jsonb) from (
           select r.person_id from public.communication_automation_recipients r
           where r.organization_id=a.organization_id and r.automation_id=a.id
           order by r.created_at,r.person_id limit least(p_limit,20)) x)),
       a.consent_purpose,'canal') audience where audience.reason is null;
     if v_count>0 then
       insert into public.whatsapp_campaigns
         (organization_id,name,kind,template_id,template_name,purpose,phone_number_id,
          body,request_key,eligible,excluded,created_by,channel_id)
       values(a.organization_id,left(a.name,100),'livre',null,null,a.consent_purpose,
         regexp_replace(c.connected_phone,'[^0-9]','','g'),v_body,v_request,v_count,
         '{}'::jsonb,a.weekly_creator_identity_id,c.id)
       on conflict (organization_id,request_key) do nothing returning id into v_campaign;
       if v_campaign is null then
         select id into v_campaign from public.whatsapp_campaigns
           where organization_id=a.organization_id and request_key=v_request;
       end if;
       with selected as (
         select r.person_id from public.communication_automation_recipients r
         where r.organization_id=a.organization_id and r.automation_id=a.id
         order by r.created_at,r.person_id limit least(p_limit,20)
       ), audience as (
         select e.* from koinon_private.whatsapp_audience(
           a.organization_id,
           jsonb_build_object('personIds',(select coalesce(jsonb_agg(person_id),'[]'::jsonb) from selected)),
           a.consent_purpose,'canal') e where e.reason is null
       ), queued as (
         insert into public.communication_outbox
           (organization_id,automation_id,template_id,campaign_id,person_id,purpose,provider,
            rendered_body,recipient_phone,scheduled_at,status,idempotency_key)
         select a.organization_id,a.id,a.template_id,v_campaign,e.person_id,a.consent_purpose,
           'evolution',koinon_private.flow_render(a.template_id,e.person_id,a.organization_id,v_occurrence),
           e.phone,v_occurrence,'pendente',
           encode(extensions.digest(a.id::text||':'||v_occurrence::text||':'||e.person_id::text,'sha256'),'hex')
         from audience e on conflict (organization_id,idempotency_key) do nothing
         returning id
       )
       insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details)
         select a.organization_id,id,0,'scheduled',jsonb_build_object('source','weekly_flow','occurrence',v_occurrence)
         from queued;
       get diagnostics v_count = row_count;
       v_queued:=v_count;
       v_total:=v_total+v_count;
     else
       v_outcome:='sem_elegiveis';
     end if;
   end if;
   perform koinon_private.flow_weekly_record_occurrence(a.organization_id,a.id,v_occurrence,v_outcome,null,v_queued);
   update public.communication_automations set next_run_at=v_next,updated_at=now() where id=a.id;
 end loop;
 return v_total;
end$$;
revoke all on function koinon_private.flow_prepare_weekly_due(integer,uuid) from public,anon,authenticated;

-- The worker's serialized claim first expires stale weekly messages, then behaves exactly as before.
create or replace function koinon_whatsapp.evolution_campaign_claim_serialized()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('salmo23:evolution_campaign_claim', 0));
  perform koinon_private.flow_weekly_expire_stale(null);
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
