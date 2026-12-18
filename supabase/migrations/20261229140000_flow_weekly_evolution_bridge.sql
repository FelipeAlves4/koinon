-- Weekly Flow occurrences enter the existing Evolution campaign outbox.
-- The existing serialized claim, pilot gate and channel_message_begin remain the send boundary.
create or replace function koinon_private.flow_prepare_weekly_due(p_limit integer,p_organization_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare a public.communication_automations%rowtype; c public.whatsapp_channels%rowtype;
  v_occurrence timestamptz; v_request uuid; v_campaign uuid; v_count integer;
  v_body text; v_total integer:=0;
begin
 if p_limit not between 1 and 20 then raise exception 'invalid weekly flow limit'; end if;
 for a in select * from public.communication_automations
   where active and trigger_type='semanal' and next_run_at<=now()
     and (p_organization_id is null or organization_id=p_organization_id)
   order by next_run_at,id for update skip locked loop
   select * into c from public.whatsapp_channels
     where id=a.weekly_channel_id and organization_id=a.organization_id
       and provider='evolution' and state='connected' and not sending_paused
       and connected_phone is not null for update;
   if not found or not koinon_private.evolution_campaign_pilot_enabled(a.organization_id)
     or not exists(select 1 from public.organizations o where o.id=a.organization_id and o.status='active')
     then continue; end if;
   select t.body into v_body from public.communication_templates t
     where t.id=a.template_id and t.organization_id=a.organization_id and t.active;
   if v_body is null then continue; end if;
   v_occurrence:=a.next_run_at;
   v_request:=md5(a.id::text||':'||v_occurrence::text)::uuid;
   if not exists(select 1 from public.communication_automation_recipients r
      where r.organization_id=a.organization_id and r.automation_id=a.id) then
     update public.communication_automations set
       next_run_at=koinon_private.flow_next_weekly_run(a.weekly_day,a.send_time,now()),updated_at=now()
       where id=a.id;
     continue;
   end if;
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
       v_total:=v_total+v_count;
     end if;
   end if;
   update public.communication_automations set
     next_run_at=koinon_private.flow_next_weekly_run(a.weekly_day,a.send_time,now()),updated_at=now()
     where id=a.id;
 end loop;
 return v_total;
end$$;

revoke all on function koinon_private.flow_prepare_weekly_due(integer,uuid) from public,anon,authenticated;
create extension if not exists pg_cron with schema extensions;
select cron.schedule('koinon-flow-weekly-evolution','* * * * *',
  $job$select koinon_private.flow_prepare_weekly_due(20,null);$job$);
