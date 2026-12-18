-- Weekly verse routines extend Flow's existing automation and message outbox.
-- Scheduler registration and provider delivery remain disabled.
alter table public.communication_automations
  drop constraint communication_automations_trigger_type_check;
alter table public.communication_automations
  add constraint communication_automations_trigger_type_check
  check (trigger_type in ('novo_visitante','novo_membro','programado','tarefa_proxima','semanal'));
alter table public.communication_automations
  add column weekly_day smallint check (weekly_day between 0 and 6),
  add column weekly_channel_id uuid,
  add column weekly_creator_identity_id uuid;
alter table public.communication_automations add constraint weekly_flow_channel_tenant_fk
  foreign key (weekly_channel_id,organization_id) references public.whatsapp_channels(id,organization_id);
alter table public.communication_automations add constraint weekly_flow_schedule_complete
  check (trigger_type<>'semanal' or (weekly_day is not null and send_time is not null and (not active or next_run_at is not null)));

create table public.communication_automation_recipients (
  organization_id uuid not null,
  automation_id uuid not null,
  person_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, automation_id, person_id),
  foreign key (organization_id, automation_id) references public.communication_automations(organization_id,id) on delete cascade,
  foreign key (organization_id, person_id) references public.people(organization_id,id)
);
alter table public.communication_automation_recipients enable row level security;
revoke all on public.communication_automation_recipients from public, anon, authenticated;
grant select on public.communication_automation_recipients to authenticated;
create policy flow_weekly_recipients_manager_read on public.communication_automation_recipients
  for select to authenticated using (koinon_private.has_active_membership(organization_id,'gestor'));

create or replace function koinon_private.flow_next_weekly_run(p_day smallint,p_time time,p_after timestamptz)
returns timestamptz language plpgsql immutable set search_path='' as $$
declare v_local timestamp; v_candidate timestamp; v_offset integer;
begin
 if p_day not between 0 and 6 or p_time is null then raise exception 'invalid weekly schedule'; end if;
 v_local:=p_after at time zone 'America/Sao_Paulo';
 v_offset:=(p_day-extract(dow from v_local)::integer+7)%7;
 v_candidate:=v_local::date+p_time+(v_offset*interval '1 day');
 if v_candidate<=v_local then v_candidate:=v_candidate+interval '7 days'; end if;
 return v_candidate at time zone 'America/Sao_Paulo';
end$$;

create or replace function public.list_flow_weekly_recipients(p_organization_id uuid,p_purpose text)
returns table(person_id uuid,display_name text) language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_purpose not in ('acolhimento','eventos','comunicados') then raise exception 'invalid consent purpose'; end if;
 return query select p.id,p.name from public.people p
   join public.organizations o on o.id=p.organization_id and o.status='active'
   join public.whatsapp_channels channel on channel.organization_id=p.organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused
     and koinon_private.evolution_campaign_pilot_enabled(p.organization_id)
   join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id
     and pref.channel='whatsapp' and pref.purpose=p_purpose and pref.allowed
   where p.organization_id=p_organization_id and p.status<>'arquivado'
     and koinon_whatsapp.ineligibility(p_organization_id,p.id,p_purpose,'canal') is null
   order by p.name,p.id;
end$$;

create or replace function public.flow_weekly_channel_authorized(p_organization_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 return exists(select 1 from public.organizations o join public.whatsapp_channels channel
   on channel.organization_id=o.id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused and channel.connected_phone is not null
   and koinon_private.evolution_campaign_pilot_enabled(o.id)
   where o.id=p_organization_id and o.status='active');
end$$;

create or replace function public.save_weekly_flow_automation(
 p_automation_id uuid,p_organization_id uuid,p_name text,p_template_id uuid,p_consent_purpose text,
 p_weekly_day smallint,p_send_time time,p_person_ids uuid[],p_channel_id uuid,p_active boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_next timestamptz; v_ids uuid[];
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if char_length(trim(coalesce(p_name,''))) not between 3 and 120
   or p_consent_purpose not in ('acolhimento','eventos','comunicados')
   or p_weekly_day not between 0 and 6 or p_send_time is null then raise exception 'invalid weekly automation'; end if;
 select array_agg(distinct id) into v_ids from unnest(coalesce(p_person_ids,'{}'::uuid[])) id;
 if coalesce(cardinality(v_ids),0)>20 or (coalesce(p_active,false) and coalesce(cardinality(v_ids),0)<1) then raise exception 'select up to 20 eligible recipients'; end if;
 if coalesce(p_active,false) and not exists(select 1 from public.whatsapp_channels channel where channel.id=p_channel_id and channel.organization_id=p_organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused and channel.connected_phone is not null and koinon_private.evolution_campaign_pilot_enabled(p_organization_id)) then raise exception 'Evolution channel or pilot is not authorized'; end if;
 if not exists(select 1 from public.communication_templates t where t.id=p_template_id and t.organization_id=p_organization_id and t.active) then raise exception 'active template required'; end if;
 if exists(select 1 from unnest(v_ids) requested(id) where not exists(
   select 1 from public.people p join public.organizations o on o.id=p.organization_id and o.status='active'
   join public.whatsapp_channels channel on channel.organization_id=p.organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused
     and koinon_private.evolution_campaign_pilot_enabled(p.organization_id)
   join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id
     and pref.channel='whatsapp' and pref.purpose=p_consent_purpose and pref.allowed
   where p.id=requested.id and p.organization_id=p_organization_id and p.status<>'arquivado'
     and koinon_whatsapp.ineligibility(p_organization_id,p.id,p_consent_purpose,'canal') is null)) then raise exception 'recipient is not eligible'; end if;
 v_next:=case when coalesce(p_active,false) then koinon_private.flow_next_weekly_run(p_weekly_day,p_send_time,now()) else null end;
 if p_automation_id is null then
   insert into public.communication_automations(organization_id,name,trigger_type,recipient_status,template_id,consent_purpose,delay_minutes,send_time,timezone,provider,active,created_by,updated_by,weekly_day,next_run_at,weekly_channel_id,weekly_creator_identity_id)
   values(p_organization_id,trim(p_name),'semanal','todos',p_template_id,p_consent_purpose,0,p_send_time,'America/Sao_Paulo','simulado',coalesce(p_active,false),auth.uid(),auth.uid(),p_weekly_day,v_next,p_channel_id,koinon_private.current_identity_id()) returning id into v_id;
 else
   update public.communication_automations set name=trim(p_name),trigger_type='semanal',recipient_status='todos',template_id=p_template_id,
     consent_purpose=p_consent_purpose,delay_minutes=0,send_time=p_send_time,timezone='America/Sao_Paulo',provider='simulado',
     active=coalesce(p_active,false),weekly_day=p_weekly_day,next_run_at=v_next,weekly_channel_id=p_channel_id,weekly_creator_identity_id=koinon_private.current_identity_id(),scheduled_at=null,updated_by=auth.uid(),updated_at=now()
   where id=p_automation_id and organization_id=p_organization_id returning id into v_id;
   if v_id is null then raise exception 'automation not found'; end if;
   update public.whatsapp_campaigns campaign set cancelled_at=coalesce(cancelled_at,now())
     where campaign.organization_id=p_organization_id and campaign.id in
       (select distinct x.campaign_id from public.communication_outbox x
        where x.organization_id=p_organization_id and x.automation_id=v_id and x.campaign_id is not null
          and x.status in ('agendada','pendente'));
   with cancelled as (update public.communication_outbox set status='cancelada',last_error='weekly_routine_reconfigured',updated_at=now()
     where organization_id=p_organization_id and automation_id=v_id and status in ('agendada','pendente') returning id,attempts)
   insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details)
     select p_organization_id,id,attempts,'cancelled','{"reason":"weekly_routine_reconfigured"}'::jsonb from cancelled;
   delete from public.communication_automation_recipients where organization_id=p_organization_id and automation_id=v_id;
 end if;
 insert into public.communication_automation_recipients(organization_id,automation_id,person_id)
   select p_organization_id,v_id,requested.id from unnest(v_ids) requested(id);
 insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details)
   values(p_organization_id,v_id,auth.uid(),case when p_automation_id is null then 'automation_created' else 'automation_updated' end,
     jsonb_build_object('trigger','semanal','active',coalesce(p_active,false),'recipient_count',cardinality(v_ids),'weekly_day',p_weekly_day));
 return v_id;
end$$;

create or replace function public.set_flow_automation_active(p_automation_id uuid,p_organization_id uuid,p_active boolean)
returns void language plpgsql security definer set search_path='' as $$
declare a public.communication_automations%rowtype; v_id uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 select * into a from public.communication_automations where id=p_automation_id and organization_id=p_organization_id for update;
 if not found or (p_active and not exists(select 1 from public.communication_templates t where t.id=a.template_id and t.organization_id=a.organization_id and t.active)) then raise exception 'automation not found or template inactive'; end if;
 if p_active and a.trigger_type='semanal' and (
   not exists(select 1 from public.whatsapp_channels channel where channel.id=a.weekly_channel_id and channel.organization_id=p_organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused and channel.connected_phone is not null and koinon_private.evolution_campaign_pilot_enabled(p_organization_id))
   or (select count(*) from public.communication_automation_recipients selected
     join public.people person on person.id=selected.person_id and person.organization_id=selected.organization_id
     join public.organizations org on org.id=person.organization_id and org.status='active'
     join public.whatsapp_channels channel on channel.id=a.weekly_channel_id and channel.organization_id=person.organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused
     join public.communication_preferences pref on pref.organization_id=person.organization_id and pref.person_id=person.id and pref.channel='whatsapp' and pref.purpose=a.consent_purpose and pref.allowed
     where selected.organization_id=a.organization_id and selected.automation_id=a.id and person.status<>'arquivado'
       and koinon_whatsapp.ineligibility(a.organization_id,person.id,a.consent_purpose,'canal') is null) not between 1 and 20
 ) then raise exception 'weekly recipients or WhatsApp channel are not eligible'; end if;
 update public.communication_automations set active=p_active,updated_by=auth.uid(),updated_at=now(),
   next_run_at=case when trigger_type='semanal' and p_active then koinon_private.flow_next_weekly_run(weekly_day,send_time,now()) when trigger_type='semanal' then null else next_run_at end
   where id=p_automation_id and organization_id=p_organization_id returning id into v_id;
 if not p_active and a.trigger_type='semanal' then
   update public.whatsapp_campaigns campaign set paused_at=coalesce(paused_at,now())
     where campaign.organization_id=p_organization_id and campaign.id in
       (select distinct x.campaign_id from public.communication_outbox x
        where x.organization_id=p_organization_id and x.automation_id=v_id and x.campaign_id is not null
          and x.status in ('agendada','pendente','processando'));
   with cancelled as (update public.communication_outbox set status='cancelada',last_error='weekly_routine_paused',updated_at=now()
     where organization_id=p_organization_id and automation_id=v_id and status in ('agendada','pendente') returning id,attempts)
   insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details)
     select p_organization_id,id,attempts,'cancelled','{"reason":"weekly_routine_paused"}'::jsonb from cancelled;
 end if;
 insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action)
   values(p_organization_id,v_id,auth.uid(),case when p_active then 'automation_activated' else 'automation_paused' end);
end$$;

-- Both manual simulation and the scheduler call this weekly preparation routine.
create or replace function koinon_private.flow_prepare_weekly_due(p_limit integer,p_organization_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare a record; p record; total integer:=0; v_occurrence timestamptz;
begin
 if p_limit not between 1 and 20 then raise exception 'invalid weekly flow limit'; end if;
 for a in select * from public.communication_automations where active and trigger_type='semanal' and next_run_at is not null and next_run_at<=now() and (p_organization_id is null or organization_id=p_organization_id) order by next_run_at,id for update skip locked loop
  v_occurrence:=a.next_run_at;
  for p in select person.id from public.communication_automation_recipients selected
    join public.people person on person.id=selected.person_id and person.organization_id=selected.organization_id
    join public.organizations org on org.id=person.organization_id and org.status='active'
    join public.whatsapp_channels channel on channel.id=a.weekly_channel_id and channel.organization_id=person.organization_id and channel.provider='evolution' and channel.state='connected' and not channel.sending_paused
    join public.communication_preferences pref on pref.organization_id=person.organization_id and pref.person_id=person.id
      and pref.channel='whatsapp' and pref.purpose=a.consent_purpose and pref.allowed
    where selected.organization_id=a.organization_id and selected.automation_id=a.id
      and person.status<>'arquivado' and person.phone ~ '^\+[1-9][0-9]{7,14}$'
    order by selected.created_at,selected.person_id limit least(p_limit,20) loop
    if koinon_private.flow_enqueue(a.id,p.id,'weekly:'||a.id::text||':'||v_occurrence::text,v_occurrence) is not null then total:=total+1; end if;
  end loop;
  update public.communication_automations set next_run_at=koinon_private.flow_next_weekly_run(a.weekly_day,a.send_time,now()),updated_at=now() where id=a.id;
 end loop;
 return total;
end$$;

-- Keep the existing due processor and outbox.
create or replace function koinon_private.flow_prepare_due(p_limit integer default 100,p_organization_id uuid default null)
returns integer language plpgsql security definer set search_path='' as $$
declare a record; p record; total integer:=0;
begin
 if p_limit not between 1 and 500 then raise exception 'invalid flow limit'; end if;
 for a in select * from public.communication_automations where active and trigger_type='tarefa_proxima' and (p_organization_id is null or organization_id=p_organization_id) loop
  for p in select distinct t.person_id,t.id,t.due_date from public.care_tasks t join public.people person on person.id=t.person_id and person.organization_id=t.organization_id where t.organization_id=a.organization_id and t.status='pendente' and t.due_date between current_date and current_date+1 and (a.recipient_status='todos' or person.status=a.recipient_status) order by t.due_date,t.id limit p_limit loop perform koinon_private.flow_enqueue(a.id,p.person_id,'task:'||p.id::text||':'||p.due_date::text,(p.due_date::timestamp+coalesce(a.send_time,'09:00'::time)) at time zone a.timezone); total:=total+1; end loop;
 end loop;
 for a in select * from public.communication_automations where active and trigger_type='programado' and next_run_at is not null and next_run_at<=now() and (p_organization_id is null or organization_id=p_organization_id) loop
  for p in select p.id from public.people p join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id and pref.channel='whatsapp' and pref.purpose=a.consent_purpose and pref.allowed where p.organization_id=a.organization_id and p.status<>'arquivado' and p.phone ~ '^\+[1-9][0-9]{7,14}$' and (a.recipient_status='todos' or p.status=a.recipient_status) limit p_limit loop perform koinon_private.flow_enqueue(a.id,p.id,'scheduled:'||a.id::text||':'||a.next_run_at::text,a.next_run_at); total:=total+1; end loop;
  update public.communication_automations set next_run_at=null,updated_at=now() where id=a.id;
 end loop;
 return total;
end$$;

revoke all on function koinon_private.flow_prepare_weekly_due(integer,uuid) from public,anon,authenticated;
revoke all on function public.list_flow_weekly_recipients(uuid,text),public.flow_weekly_channel_authorized(uuid),public.save_weekly_flow_automation(uuid,uuid,text,uuid,text,smallint,time,uuid[],uuid,boolean),public.set_flow_automation_active(uuid,uuid,boolean) from public,anon;
grant execute on function public.list_flow_weekly_recipients(uuid,text),public.flow_weekly_channel_authorized(uuid),public.save_weekly_flow_automation(uuid,uuid,text,uuid,text,smallint,time,uuid[],uuid,boolean),public.set_flow_automation_active(uuid,uuid,boolean) to authenticated;
-- No cron job or provider is activated by this migration. The dispatcher will
-- remain operator-triggered and simulated until an explicit operational review.
