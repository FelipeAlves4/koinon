-- Disposable local Supabase only. Inputs are synthetic IDs from a local fixture.
-- psql -v org_a=... -v manager_a_user_id=... -v congregation_a=... -f this_file
-- The fixture contains an active synthetic organization and manager identity.
-- Only the database claim is called; no worker or outbound provider is started.
\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claims', json_build_object(
  'sub', :'manager_a_user_id', 'role', 'authenticated',
  'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', :'manager_a_user_id', true);
select set_config('flow.weekly_test_org_a', :'org_a', true);
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id,enabled,authorized_by,reason,valid_until)
values (:'org_a',true,'synthetic-local-test','Disposable local Flow integration test',now()+interval '1 day')
on conflict (organization_id) do update set enabled=true,valid_until=excluded.valid_until;
insert into public.whatsapp_channels
  (organization_id,provider,external_instance_id,state,simulated,connected_phone)
values (:'org_a','evolution','ci-weekly-flow','connected',false,'5511990000099')
returning id as channel_id \gset
select public.save_communication_template(null, :'org_a', 'Versículo fictício Salmo 23', 'boas-vindas',
  'Olá, {primeiro_nome}! O Senhor é meu pastor. Salmo 23:1', true) as template_id \gset
select public.save_person(null, :'org_a', 'Pessoa Fictícia Flow', 'membro', :'congregation_a', '+5511999999999', null, null) as person_id \gset
select public.set_communication_consent(:'person_id', :'org_a', 'comunicados', true);
-- The CI fixture has a second synthetic organization. A recipient from it must
-- never be accepted into a routine scoped to org_a, even for a paused draft.
do $$
declare
  v_org_a uuid := current_setting('flow.weekly_test_org_a')::uuid;
  v_other_person uuid;
  v_template uuid;
  v_rejected boolean := false;
begin
  select id into v_other_person from public.people
    where organization_id <> v_org_a order by id limit 1;
  if v_other_person is null then
    raise notice 'cross-organization check skipped: fixture has one organization';
    return;
  end if;
  select id into v_template from public.communication_templates
    where organization_id=v_org_a and name='Versículo fictício Salmo 23';
  begin
    perform public.save_weekly_flow_automation(null::uuid,v_org_a,'Rotina cross-tenant inválida',
      v_template,'comunicados',0::smallint,'09:00'::time,array[v_other_person],null::uuid,false);
  exception when others then
    if sqlerrm <> 'recipient is not eligible' then raise; end if;
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'cross-organization recipient unexpectedly accepted'; end if;
end $$;
select public.save_weekly_flow_automation(null::uuid, :'org_a'::uuid, 'Salmo 23 semanal fictício',
  :'template_id'::uuid, 'comunicados', 0::smallint, '09:00'::time,
  array[:'person_id'::uuid], :'channel_id'::uuid, false) as automation_id \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=0 then 1 else 0 end) as paused_does_not_queue
  from public.communication_outbox where automation_id=:'automation_id';
select public.set_flow_automation_active(:'automation_id', :'org_a', true);
-- Occurrences are due inside the one-hour tolerance; older ones are covered further down.
update public.communication_automations set next_run_at=now()-interval '10 minutes' where id=:'automation_id'
  returning next_run_at as occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
update public.communication_automations set next_run_at=:'occurrence' where id=:'automation_id';
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=1 and bool_and(provider='evolution' and status='pendente'
  and campaign_id is not null) then 1 else 0 end) as one_existing_outbox_message
  from public.communication_outbox where automation_id=:'automation_id';
-- Repeating the same occurrence keeps one result row and does not overwrite the final outcome.
select 1/(case when count(*)=1 and bool_and(outcome='preparada' and queued_count=1) then 1 else 0 end)
  as prepared_result_recorded_once
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'occurrence';
select 1/(case when count(*)=1 then 1 else 0 end) as scheduler_job_registered
  from cron.job where jobname='koinon-flow-weekly-evolution';
select public.set_communication_consent(:'person_id', :'org_a', 'comunicados', false);
select 1/(case when koinon_whatsapp.evolution_campaign_claim_serialized() is null then 1 else 0 end)
  as revoked_consent_blocks_claim;
select 1/(case when count(*)=1 and bool_and(status='bloqueada_por_consentimento') then 1 else 0 end)
  as revoked_message_blocked from public.communication_outbox where automation_id=:'automation_id';
select public.set_communication_consent(:'person_id', :'org_a', 'comunicados', true);
update public.communication_automations set next_run_at=now()-interval '30 minutes' where id=:'automation_id';
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=2 and count(*) filter (where status='pendente')=1 then 1 else 0 end)
  as later_occurrence_eligible_for_claim
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when (koinon_whatsapp.evolution_campaign_claim_serialized()->>'id') is not null
  then 1 else 0 end) as serialized_claim_found;
-- New due occurrences must not queue after consent, channel or pilot is revoked, and
-- each one leaves a result the manager can read.
select public.set_communication_consent(:'person_id', :'org_a', 'comunicados', false);
update public.communication_automations set next_run_at=now()-interval '40 minutes' where id=:'automation_id'
  returning next_run_at as consent_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=2 then 1 else 0 end) as revoked_consent_queues_nothing
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='sem_elegiveis' and queued_count=0) then 1 else 0 end)
  as revoked_consent_result_recorded
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'consent_occurrence';
select public.set_communication_consent(:'person_id', :'org_a', 'comunicados', true);
-- Channel unavailable inside the window: nothing queued, a waiting result with the reason,
-- retried every minute without creating more rows.
update public.whatsapp_channels set state='disconnected' where id=:'channel_id';
update public.communication_automations set next_run_at=now()-interval '20 minutes' where id=:'automation_id'
  returning next_run_at as waiting_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=2 then 1 else 0 end) as disconnected_channel_queues_nothing
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='aguardando' and reason='canal_indisponivel') then 1 else 0 end)
  as disconnected_channel_waiting_result
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'waiting_occurrence';
select 1/(case when next_run_at=:'waiting_occurrence' then 1 else 0 end) as waiting_keeps_occurrence_due
  from public.communication_automations where id=:'automation_id';
-- The channel returns inside the window: the same occurrence is prepared once.
update public.whatsapp_channels set state='connected' where id=:'channel_id';
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=3 then 1 else 0 end) as recovered_occurrence_queued_once
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='preparada' and reason is null and queued_count=1) then 1 else 0 end)
  as waiting_result_became_prepared
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'waiting_occurrence';
select 1/(case when next_run_at>now() then 1 else 0 end) as prepared_occurrence_advances
  from public.communication_automations where id=:'automation_id';
-- A message that was already prepared but never processed (worker stopped, send flags off) expires
-- too: the worker's claim must not return it and it is recorded as not processed.
update public.communication_outbox set scheduled_at=now()-interval '190 minutes'
  where automation_id=:'automation_id' and status='pendente';
update public.communication_automation_occurrences set occurrence_at=now()-interval '190 minutes'
  where automation_id=:'automation_id' and occurrence_at=:'waiting_occurrence';
select 1/(case when koinon_whatsapp.evolution_campaign_claim_serialized() is null then 1 else 0 end)
  as stale_prepared_message_is_not_claimed;
select 1/(case when count(*)=1 and bool_and(error_code='weekly_occurrence_expired') then 1 else 0 end)
  as stale_prepared_message_cancelled
  from public.communication_outbox where automation_id=:'automation_id' and status='cancelada' and last_error='weekly_occurrence_expired';
select 1/(case when count(*)=1 then 1 else 0 end) as stale_prepared_attempt_recorded
  from public.communication_delivery_attempts a join public.communication_outbox x on x.id=a.outbox_id
  where x.automation_id=:'automation_id' and a.outcome='cancelled' and a.details->>'reason'='weekly_occurrence_expired';
select 1/(case when count(*)=1 and bool_and(c.cancelled_at is not null) then 1 else 0 end) as stale_prepared_campaign_cancelled
  from public.whatsapp_campaigns c where c.id in (select campaign_id from public.communication_outbox
    where automation_id=:'automation_id' and last_error='weekly_occurrence_expired');
select 1/(case when count(*)=1 and bool_and(outcome='perdida' and reason='nao_processada') then 1 else 0 end)
  as stale_prepared_occurrence_recorded
  from public.communication_automation_occurrences where automation_id=:'automation_id'
    and occurrence_at=now()-interval '190 minutes';
-- More than one hour late and the channel still down: lost, never sent later.
update public.whatsapp_channels set state='disconnected' where id=:'channel_id';
update public.communication_automations set next_run_at=now()-interval '2 hours' where id=:'automation_id'
  returning next_run_at as lost_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
update public.whatsapp_channels set state='connected' where id=:'channel_id';
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=3 then 1 else 0 end) as lost_occurrence_never_sent
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='perdida' and reason='canal_indisponivel' and queued_count=0) then 1 else 0 end)
  as lost_occurrence_recorded_with_reason
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'lost_occurrence';
select 1/(case when next_run_at>now() then 1 else 0 end) as lost_occurrence_moves_to_next_week
  from public.communication_automations where id=:'automation_id';
-- Late with everything healthy (for example the scheduler was down): still not sent.
update public.communication_automations set next_run_at=now()-interval '3 hours' where id=:'automation_id'
  returning next_run_at as late_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=3 then 1 else 0 end) as late_healthy_occurrence_never_sent
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='perdida' and reason='atrasada') then 1 else 0 end)
  as late_occurrence_recorded
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'late_occurrence';
-- No selected recipients: nothing is prepared and the result says so.
delete from public.communication_automation_recipients where automation_id=:'automation_id';
update public.communication_automations set next_run_at=now()-interval '15 minutes' where id=:'automation_id'
  returning next_run_at as empty_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=3 then 1 else 0 end) as no_recipients_queues_nothing
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='sem_destinatarios' and queued_count=0) then 1 else 0 end)
  as no_recipients_result_recorded
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'empty_occurrence';
select 1/(case when next_run_at>now() then 1 else 0 end) as no_recipients_moves_to_next_week
  from public.communication_automations where id=:'automation_id';
update koinon_whatsapp.evolution_campaign_pilots set enabled=false where organization_id=:'org_a';
update public.communication_automations set next_run_at=now()-interval '1 minute' where id=:'automation_id'
  returning next_run_at as pilot_occurrence \gset
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=3 then 1 else 0 end) as disabled_pilot_queues_nothing
  from public.communication_outbox where automation_id=:'automation_id';
select 1/(case when count(*)=1 and bool_and(outcome='aguardando' and reason='piloto_indisponivel') then 1 else 0 end)
  as disabled_pilot_waiting_result
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'pilot_occurrence';
-- Pausing cancels pending messages and retires the waiting result on the next tick.
select public.set_flow_automation_active(:'automation_id', :'org_a', false);
select 1/(case when koinon_whatsapp.evolution_campaign_claim_serialized() is null then 1 else 0 end)
  as paused_and_disabled_pilot_claim_nothing;
select koinon_private.flow_prepare_weekly_due(20, :'org_a'::uuid);
select 1/(case when count(*)=1 and bool_and(outcome='cancelada' and reason='rotina_alterada') then 1 else 0 end)
  as paused_routine_retires_waiting_result
  from public.communication_automation_occurrences where automation_id=:'automation_id' and occurrence_at=:'pilot_occurrence';
select 1/(case when count(*)=0 then 1 else 0 end) as no_waiting_results_left
  from public.communication_automation_occurrences where automation_id=:'automation_id' and outcome='aguardando';
rollback;
