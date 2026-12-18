-- One pg_cron job feeds the existing Flow outbox and simulated processor.
-- No WhatsApp Cloud claim, credential or real outbound call is enabled.
create or replace function koinon_private.flow_process_simulated_due(p_limit integer,p_organization_id uuid,p_weekly_only boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare o public.communication_outbox%rowtype; total integer:=0; v_allowed boolean; v_valid boolean;
begin
 if p_limit not between 1 and 100 then raise exception 'invalid simulated processing limit'; end if;
 for o in select message.* from public.communication_outbox message
   left join public.communication_automations automation on automation.id=message.automation_id and automation.organization_id=message.organization_id
   where (p_organization_id is null or message.organization_id=p_organization_id)
     and (not p_weekly_only or automation.trigger_type='semanal')
     and message.status in ('agendada','pendente') and message.scheduled_at<=now() and message.provider='simulado'
   order by message.scheduled_at,message.id limit p_limit for update of message skip locked loop
  select coalesce(pref.allowed,false),p.status<>'arquivado' and org.status='active'
    and (automation.trigger_type is distinct from 'semanal' or
      (automation.active and p.phone ~ '^\+[1-9][0-9]{7,14}$' and exists(
        select 1 from public.connect_integrations channel where channel.organization_id=o.organization_id
          and channel.provider='simulator' and channel.enabled)))
    into v_allowed,v_valid from public.people p
    join public.organizations org on org.id=p.organization_id
    left join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id and pref.channel='whatsapp' and pref.purpose=o.purpose
    left join public.communication_automations automation on automation.id=o.automation_id and automation.organization_id=o.organization_id
    where p.id=o.person_id and p.organization_id=o.organization_id;
  if not coalesce(v_allowed,false) or not coalesce(v_valid,false) then
    update public.communication_outbox set status='bloqueada_por_consentimento',last_error='eligibility_revalidated_before_processing',updated_at=now() where id=o.id;
    insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details) values(o.organization_id,o.id,o.attempts,'blocked','{}');
    continue;
  end if;
  update public.communication_outbox set status='processando',attempts=attempts+1,locked_at=now(),updated_at=now() where id=o.id returning * into o;
  insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome) values(o.organization_id,o.id,o.attempts,'claimed');
  update public.communication_outbox set status='simulada',provider_message_id='sim_'||o.id::text,processed_at=now(),locked_at=null,updated_at=now() where id=o.id;
  insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details) values(o.organization_id,o.id,o.attempts,'simulated',jsonb_build_object('provider','simulado'));
  total:=total+1;
 end loop;
 return total;
end$$;

create or replace function koinon_private.flow_simulate(p_organization_id uuid,p_limit integer default 20)
returns integer language plpgsql security definer set search_path='' as $$
declare v_total integer;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_limit not between 1 and 100 then raise exception 'invalid simulation limit'; end if;
 perform koinon_private.flow_prepare_due(p_limit,p_organization_id);
 v_total:=koinon_private.flow_process_simulated_due(p_limit,p_organization_id,false);
 insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details)
   select p_organization_id,a.id,auth.uid(),'processor_ran',jsonb_build_object('simulated',v_total)
   from public.communication_automations a where a.organization_id=p_organization_id limit 1;
 return v_total;
end$$;

revoke all on function koinon_private.flow_process_simulated_due(integer,uuid,boolean) from public,anon,authenticated;
