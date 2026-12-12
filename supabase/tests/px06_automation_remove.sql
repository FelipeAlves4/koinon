-- PX 06 · bloco 4: excluir/arquivar automações preservando histórico e auditoria; mensagens pendentes são canceladas, nunca enviadas.
begin;
select set_config('px.manager_a', :'manager_a', false);
select set_config('px.manager_b', :'manager_b', false);
select set_config('px.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('px.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.assert(p_ok boolean, p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'assertion failed: %', p_message; end if; end$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then raise exception 'unexpected error for %: %', p_sql, sqlerrm; end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;
grant execute on function pg_temp.become(text), pg_temp.assert(boolean, text), pg_temp.expect_error(text, text) to authenticated;

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  centro constant uuid := '31111111-1111-4111-8111-111111111111';
  tpl uuid; a_empty uuid; a_hist uuid; a_pending uuid; pid uuid; r jsonb;
begin
  perform pg_temp.become('manager_a');
  tpl := public.save_communication_template(null, alpha, 'Modelo PX06 remoção', 'boas-vindas', 'Olá, {primeiro_nome}! Bem-vindo à {igreja}.', true);

  -- Sem histórico: excluída.
  a_empty := public.save_flow_automation(null, alpha, 'Sem histórico PX06', 'novo_visitante', 'visitante', tpl, 'acolhimento', 0, null, null, false);
  r := public.remove_flow_automation(a_empty, alpha);
  perform pg_temp.assert(r ->> 'outcome' = 'deleted', 'deleted without history: ' || r::text);
  perform pg_temp.assert((select archived_at is not null and removal_kind = 'deleted' and not active from public.communication_automations where id = a_empty), 'row kept, inactive, marked');
  perform pg_temp.assert(exists (select 1 from public.communication_automation_audit_log where automation_id = a_empty and action = 'automation_deleted'), 'audit kept');
  perform pg_temp.assert(exists (select 1 from public.communication_automation_audit_log where automation_id = a_empty and action = 'automation_created'), 'creation audit not erased');
  perform pg_temp.expect_error(format('select public.remove_flow_automation(%L, %L)', a_empty, alpha), 'automation not found');
  perform pg_temp.expect_error(format('select public.set_flow_automation_active(%L, %L, true)', a_empty, alpha), 'automation removed');

  -- Com mensagem pendente (sem envio): excluída, a mensagem é cancelada e nunca simulada/enviada.
  a_pending := public.save_flow_automation(null, alpha, 'Com pendente PX06', 'novo_visitante', 'visitante', tpl, 'acolhimento', 60, null, null, true);
  pid := public.save_person(null, alpha, 'Visitante Pendente PX06', 'visitante', centro, '+5511961112222', null, null);
  perform public.set_communication_consent(pid, alpha, 'acolhimento', true);
  perform pg_temp.assert((select count(*) from public.communication_outbox where automation_id = a_pending and status = 'agendada') = 1, 'one scheduled message');
  r := public.remove_flow_automation(a_pending, alpha);
  perform pg_temp.assert(r ->> 'outcome' = 'deleted' and (r ->> 'cancelledMessages')::int = 1, 'pending cancelled: ' || r::text);
  perform pg_temp.assert((select status from public.communication_outbox where automation_id = a_pending) = 'cancelada', 'message cancelled');
  perform pg_temp.assert(public.simulate_flow_messages(alpha, 50) >= 0, 'processor runs');
  perform pg_temp.assert((select status from public.communication_outbox where automation_id = a_pending) = 'cancelada', 'cancelled message never dispatched');
  perform pg_temp.assert(exists (select 1 from public.communication_delivery_attempts d join public.communication_outbox o on o.id = d.outbox_id where o.automation_id = a_pending and d.outcome = 'cancelled'), 'cancel attempt recorded');
  -- Novo visitante depois da remoção não agenda nada para a automação removida.
  perform public.save_person(null, alpha, 'Outro Visitante PX06', 'visitante', centro, '+5511961113333', null, null);
  perform pg_temp.assert((select count(*) from public.communication_outbox where automation_id = a_pending) = 1, 'removed automation schedules nothing');

  -- Com histórico: arquivada.
  a_hist := public.save_flow_automation(null, alpha, 'Com histórico PX06', 'novo_visitante', 'visitante', tpl, 'acolhimento', 0, null, null, true);
  pid := public.save_person(null, alpha, 'Visitante Histórico PX06', 'visitante', centro, '+5511961114444', null, null);
  perform public.set_communication_consent(pid, alpha, 'acolhimento', true);
  perform public.simulate_flow_messages(alpha, 50);
  perform pg_temp.assert((select status from public.communication_outbox where automation_id = a_hist) = 'simulada', 'history exists');
  r := public.remove_flow_automation(a_hist, alpha);
  perform pg_temp.assert(r ->> 'outcome' = 'archived', 'archived with history: ' || r::text);
  perform pg_temp.assert((select status from public.communication_outbox where automation_id = a_hist) = 'simulada', 'history untouched');
  perform pg_temp.assert(exists (select 1 from public.communication_automation_audit_log where automation_id = a_hist and action = 'automation_archived'), 'archive audited');
  perform pg_temp.expect_error(format('select public.save_flow_automation(%L, %L, ''Renomeada'', ''novo_visitante'', ''visitante'', %L, ''acolhimento'', 0, null, null, false)', a_hist, alpha, tpl), 'automation removed');

  -- Papéis e isolamento.
  perform pg_temp.become('manager_b');
  perform pg_temp.expect_error(format('select public.remove_flow_automation(%L, %L)', a_hist, alpha), '');
  perform pg_temp.become('collaborator');
  a_empty := null;
  perform pg_temp.expect_error(format('select public.remove_flow_automation(%L, %L)', a_hist, alpha), '');
end$$;
rollback;
