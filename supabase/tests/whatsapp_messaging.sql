-- WhatsApp messaging checks in one rolled-back transaction over the synthetic
-- E2E seed (manager A manages both tenants; manager B only the second one).
begin;
grant koinon_whatsapp_gateway, koinon_whatsapp_operator to current_user;
select set_config('wa.manager_a', :'manager_a', false);
select set_config('wa.manager_b', :'manager_b', false);
select set_config('wa.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('wa.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then
      raise exception 'unexpected error for %: %', p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;
create function pg_temp.ensure(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'check failed: %', p_label; end if;
end$$;
grant execute on all functions in schema pg_temp
  to authenticated, anon, koinon_whatsapp_gateway, koinon_whatsapp_operator;
create temp table wa (name text primary key, value text);
grant all on wa to authenticated, koinon_whatsapp_gateway, koinon_whatsapp_operator;
select pg_temp.ensure(not has_function_privilege(
  'koinon_whatsapp_gateway', 'koinon_whatsapp.evolution_campaign_claim()', 'execute')
  and has_function_privilege('koinon_whatsapp_gateway',
  'koinon_whatsapp.evolution_campaign_claim_serialized()', 'execute'),
  'campaign claim role only receives serialized claim function');
select pg_temp.ensure(not has_table_privilege('koinon_whatsapp_gateway',
  'koinon_whatsapp.evolution_campaign_pilots', 'select'),
  'gateway cannot read pilot allowlist table');

-- Synthetic people of tenant one: p1/p2 authorized, p3 welcome consent only,
-- p4 without consent, p5 archived, p6 invalid phone, p7 repeats the phone of p1.
insert into public.people (id, organization_id, congregation_id, name, status, phone)
select ('d1000000-0000-4000-8000-00000000000' || n)::uuid,
       '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111',
       'Wa Sintética ' || n, case when n = 5 then 'arquivado' else 'visitante' end,
       case n when 6 then '+55111234567' when 7 then '+5511970000001'
         else '+551197000000' || n end
from generate_series(1, 7) n;
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
select '11111111-1111-4111-8111-111111111111',
       ('d1000000-0000-4000-8000-00000000000' || n)::uuid, 'whatsapp', p, true, now()
from generate_series(1, 7) n, unnest(array['acolhimento', 'eventos']) p
where n <> 4 and not (n = 3 and p = 'eventos');

-- 1. Operator setup.
set local role koinon_whatsapp_operator;
select koinon_whatsapp.operator_connect('11111111-1111-4111-8111-111111111111',
  '200000000000001', '100000000000001', repeat('a', 64), 100, 1000);
select pg_temp.expect_error($q$select koinon_whatsapp.operator_connect(
  '22222222-2222-4222-8222-222222222222', '200000000000002', '100000000000001',
  repeat('b', 64))$q$, 'whatsapp_connection_number_unique');
select koinon_whatsapp.operator_connect('22222222-2222-4222-8222-222222222222',
  '200000000000002', '100000000000002', repeat('b', 64));
insert into wa values
  ('invite', koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
    'convite', 'pt_BR', 'marketing', 'eventos', 'Olá, {{1}}! Venha {{2}}.',
    array['primeiro_nome', 'texto'])),
  ('beta', koinon_whatsapp.operator_save_template('22222222-2222-4222-8222-222222222222',
    'beta', 'pt_BR', 'utility', 'acolhimento', 'Olá', '{}')),
  ('welcome', koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
    'boas_vindas', 'pt_BR', 'utility', 'acolhimento', 'Olá', '{}')),
  ('paused', koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
    'pausado', 'pt_BR', 'utility', 'acolhimento', 'Olá', '{}', 'paused'));
select pg_temp.expect_error($q$select koinon_whatsapp.operator_save_template(
  '11111111-1111-4111-8111-111111111111', 'ruim', 'pt_BR', 'marketing', 'acolhimento', 'Olá',
  '{}')$q$, 'check constraint');
select pg_temp.expect_error($q$select koinon_whatsapp.claim_send(true)$q$, 'permission denied');
reset role;

-- 2. Roles without access.
set local role anon;
select pg_temp.expect_error('select * from public.whatsapp_connections', 'permission denied');
select pg_temp.expect_error('select koinon_whatsapp.claim_send(true)', 'permission denied');
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select pg_temp.expect_error('select * from koinon_whatsapp.credentials', 'permission denied');
select pg_temp.expect_error('select koinon_whatsapp.claim_send(true)', 'permission denied');
reset role;

-- 3. The worker validates both numbers with the mock provider.
set local role koinon_whatsapp_gateway;
select pg_temp.expect_error('select * from public.people', 'permission denied');
do $$
declare
  item jsonb;
begin
  for i in 1..2 loop
    item := koinon_whatsapp.claim_check(true);
    perform koinon_whatsapp.record_check((item ->> 'organizationId')::uuid, true, true,
      'Número sintético', 'Sintético', 'GREEN', null);
  end loop;
  perform pg_temp.ensure(koinon_whatsapp.claim_check(true) is null, 'checks done');
end$$;
reset role;

-- 4. Preview, authorization and tenant isolation.
set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  org_two constant uuid := '22222222-2222-4222-8222-222222222222';
  message jsonb := jsonb_build_object('kind', 'template',
    'templateId', (select value from wa where name = 'invite'), 'texts', '{"2":"domingo"}'::jsonb);
  audience jsonb;
  preview jsonb;
  campaign uuid;
  key constant uuid := 'e1000000-0000-4000-8000-000000000001';
begin
  select jsonb_build_object('personIds', jsonb_agg('d1000000-0000-4000-8000-00000000000' || n))
  into audience from generate_series(1, 7) n;

  perform pg_temp.become('collaborator');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_one, message, audience), 'manager required');
  perform pg_temp.become('manager_b');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_one, message, audience), 'manager required');
  perform pg_temp.ensure((select count(*) = 1 from public.whatsapp_connections),
    'manager sees only the own connection');

  perform pg_temp.become('manager_a');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_two, jsonb_build_object('kind', 'template',
      'templateId', (select value from wa where name = 'beta')), audience), 'person not found');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_one, jsonb_build_object('kind', 'template',
      'templateId', (select value from wa where name = 'beta')), audience), 'approved template');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_one, jsonb_build_object('kind', 'template',
      'templateId', (select value from wa where name = 'paused')), audience), 'approved template');
  perform pg_temp.expect_error(format('select public.preview_whatsapp_campaign(%L, %L, %L)',
    org_one, message, '{"status":"todos","congregationIds":["32222222-2222-4222-8222-222222222222"]}'),
    'active congregation required');

  preview := public.preview_whatsapp_campaign(org_one, message, audience);
  perform pg_temp.ensure((preview ->> 'eligible')::int = 2, 'two eligible: ' || preview::text);
  perform pg_temp.ensure(preview -> 'excluded' = '{"sem_consentimento":2,"arquivado":1,
    "telefone_invalido":1,"telefone_repetido":1}'::jsonb, 'exclusions: ' || preview::text);
  perform pg_temp.ensure(preview ->> 'sample' = 'Olá, Wa! Venha domingo.', 'sample');

  -- A free message is refused outside the 24 hour window.
  preview := public.preview_whatsapp_campaign(org_one,
    '{"kind":"livre","purpose":"acolhimento","body":"Olá {primeiro_nome}"}', audience);
  perform pg_temp.ensure((preview ->> 'eligible')::int = 0
    and (preview -> 'excluded' ->> 'fora_da_janela')::int >= 2, 'window closed');

  perform pg_temp.expect_error(format(
    'select public.create_whatsapp_campaign(%L, %L, %L, %L, %L, 5)',
    org_one, key, 'Convite', message, audience), 'audience changed');
  campaign := public.create_whatsapp_campaign(org_one, key, 'Convite', message, audience, 2);
  perform pg_temp.ensure(public.create_whatsapp_campaign(
    org_one, key, 'Convite', message, audience, 2) = campaign, 'confirmation is idempotent');
  perform pg_temp.ensure((select count(*) = 2 from public.communication_outbox
    where campaign_id = campaign and status = 'pendente'), 'one row per recipient');
  insert into wa values ('campaign', campaign);

  -- Consent revoked after the campaign was created.
  perform public.set_communication_consent('d1000000-0000-4000-8000-000000000002', org_one,
    'eventos', false);
end$$;
reset role;

-- 5. Send, retry, uncertainty, kill switches and webhook states.
set local role koinon_whatsapp_operator;
select koinon_whatsapp.operator_pause_all(true);
reset role;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'global kill switch');
reset role;
set local role koinon_whatsapp_operator;
select koinon_whatsapp.operator_pause_all(false);
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select public.set_whatsapp_connection('11111111-1111-4111-8111-111111111111', 'pause');
reset role;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'organization kill switch');
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select public.set_whatsapp_connection('11111111-1111-4111-8111-111111111111', 'resume');
reset role;

set local role koinon_whatsapp_gateway;
do $$
declare
  item jsonb;
begin
  perform pg_temp.ensure(koinon_whatsapp.claim_send(false) is null,
    'a mock validation never authorizes real sending');
  item := koinon_whatsapp.claim_send(true);
  perform pg_temp.ensure(item ->> 'to' = '+5511970000001'
    and item -> 'template' ->> 'name' = 'convite'
    and item ->> 'phoneNumberId' = '100000000000001', 'claim: ' || (item - 'token')::text);
  perform pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'claimed only once');
  perform koinon_whatsapp.record_send((item ->> 'id')::uuid, 'retry', null, '130429');
  perform pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'backoff');
  insert into wa values ('message', item ->> 'id');
end$$;
reset role;
select pg_temp.ensure((select status = 'bloqueada_por_consentimento' from public.communication_outbox
  where campaign_id = (select value from wa where name = 'campaign')::uuid
    and person_id = 'd1000000-0000-4000-8000-000000000002'), 'revoked consent is not sent');
select pg_temp.ensure((select status = 'pendente' and next_attempt_at > now()
  from public.communication_outbox where id = (select value from wa where name = 'message')::uuid),
  'retry scheduled');
update public.communication_outbox set next_attempt_at = now()
where id = (select value from wa where name = 'message')::uuid;

set local role koinon_whatsapp_gateway;
do $$
declare
  item jsonb := koinon_whatsapp.claim_send(true);
  number constant text := '100000000000001';
begin
  perform pg_temp.ensure((item ->> 'attempt')::int = 2, 'second attempt');
  -- A status can arrive before the accepted answer was recorded.
  perform pg_temp.ensure(koinon_whatsapp.ingest_status(number, 'wamid.1', 'delivered', null, now()),
    'event of a registered number');
  perform koinon_whatsapp.record_send((item ->> 'id')::uuid, 'accepted', 'wamid.1', null);
  perform pg_temp.expect_error(format(
    'select koinon_whatsapp.record_send(%L, %L, null, null)', item ->> 'id', 'retry'),
    'send claim not found');
  perform pg_temp.ensure(not koinon_whatsapp.ingest_status('999999999', 'wamid.1', 'read', null,
    now()), 'unknown number');
  -- Another tenant's number cannot move this message.
  perform koinon_whatsapp.ingest_status('100000000000002', 'wamid.1', 'read', null, now());
end$$;
reset role;
select pg_temp.ensure((select status = 'entregue' from public.communication_outbox
  where provider_message_id = 'wamid.1'), 'isolated, early event applied');
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.ingest_status('100000000000001', 'wamid.1', 'sent', null, now());
select koinon_whatsapp.ingest_status('100000000000001', 'wamid.1', 'failed', '131000', now());
select koinon_whatsapp.ingest_status('100000000000001', 'wamid.1', 'read', null, now());
select koinon_whatsapp.ingest_status('100000000000001', 'wamid.1', 'read', null, now());
reset role;
select pg_temp.ensure((select status = 'lida' and delivered_at is not null and read_at is not null
  from public.communication_outbox where provider_message_id = 'wamid.1'),
  'states only move forward');

-- 6. Service window, opt-out, cancellation and interrupted work.
set local role koinon_whatsapp_gateway;
-- Meta may omit the ninth digit of a Brazilian number.
select koinon_whatsapp.ingest_inbound('100000000000001', 'wamid.old', '551170000001', 'oi',
  now() - interval '25 hours');
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select pg_temp.ensure((public.preview_whatsapp_campaign('11111111-1111-4111-8111-111111111111',
  '{"kind":"livre","purpose":"acolhimento","body":"Olá"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000001"]}') ->> 'eligible')::int = 0,
  'expired window');
reset role;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.ingest_inbound('100000000000001', 'wamid.new', '551170000001', 'oi', now());
reset role;
set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  campaign uuid;
begin
  perform pg_temp.become('manager_a');
  campaign := public.create_whatsapp_campaign(org_one, gen_random_uuid(), 'Resposta',
    '{"kind":"livre","purpose":"acolhimento","body":"Olá {primeiro_nome}"}',
    '{"personIds":["d1000000-0000-4000-8000-000000000001"]}', 1);
  insert into wa values ('free', campaign);
  campaign := public.create_whatsapp_campaign(org_one, gen_random_uuid(), 'Cancelar',
    jsonb_build_object('kind', 'template',
      'templateId', (select value from wa where name = 'invite'), 'texts', '{"2":"hoje"}'::jsonb),
    '{"personIds":["d1000000-0000-4000-8000-000000000001"]}', 1);
  perform pg_temp.ensure(public.cancel_whatsapp_campaign(org_one, campaign) = 1, 'cancelled');
  perform pg_temp.become('manager_b');
  perform pg_temp.expect_error(format('select public.cancel_whatsapp_campaign(%L, %L)',
    '22222222-2222-4222-8222-222222222222', campaign), 'campaign not found');
end$$;
reset role;

set local role koinon_whatsapp_gateway;
insert into wa values ('inflight', koinon_whatsapp.claim_send(true) ->> 'id');
reset role;
update public.communication_outbox set locked_at = now() - interval '10 minutes'
where id = (select value from wa where name = 'inflight')::uuid;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'interrupted send is not repeated');
reset role;
select pg_temp.ensure((select status = 'resultado_incerto' and error_code = 'worker_interrupted'
  from public.communication_outbox where id = (select value from wa where name = 'inflight')::uuid),
  'uncertain after interruption');

-- The rule runs again right before sending, even with no trigger involved.
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('revalidate', public.create_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111', gen_random_uuid(), 'Revalidar',
  '{"kind":"livre","purpose":"acolhimento","body":"Olá"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000001"]}', 1));
reset role;
delete from public.communication_preferences
where person_id = 'd1000000-0000-4000-8000-000000000001' and purpose = 'acolhimento';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'revalidated before sending');
reset role;
select pg_temp.ensure((select status = 'bloqueada_por_consentimento'
  and error_code = 'sem_consentimento' from public.communication_outbox
  where campaign_id = (select value from wa where name = 'revalidate')::uuid), 'blocked at send');
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
values ('11111111-1111-4111-8111-111111111111', 'd1000000-0000-4000-8000-000000000001',
  'whatsapp', 'acolhimento', true, now());

set local role authenticated;
do $$
begin
  perform pg_temp.become('manager_a');
  perform public.create_whatsapp_campaign('11111111-1111-4111-8111-111111111111',
    gen_random_uuid(), 'Antes do descadastro',
    '{"kind":"livre","purpose":"acolhimento","body":"Olá"}',
    '{"personIds":["d1000000-0000-4000-8000-000000000001"]}', 1);
end$$;
reset role;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.ingest_inbound('100000000000001', 'wamid.stop', '551170000001', 'Parar.',
  now());
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'nothing left after opt-out');
reset role;
select pg_temp.ensure(not exists (select 1 from public.communication_preferences
  where person_id = 'd1000000-0000-4000-8000-000000000001' and allowed), 'consents revoked');
select pg_temp.ensure(exists (select 1 from public.people_audit_log
  where person_id = 'd1000000-0000-4000-8000-000000000001'
    and actor_user_id = 'f0000000-0000-4000-8000-0000000000f2'
    and details ->> 'source' = 'whatsapp_opt_out'), 'opt-out audited');
set local role authenticated;
select pg_temp.become('manager_a');
-- Recording consent again does not lift the person's own request.
select public.set_communication_consent('d1000000-0000-4000-8000-000000000001',
  '11111111-1111-4111-8111-111111111111', 'eventos', true);
select pg_temp.ensure(public.preview_whatsapp_campaign('11111111-1111-4111-8111-111111111111',
  jsonb_build_object('kind', 'template',
    'templateId', (select value from wa where name = 'invite'), 'texts', '{"2":"hoje"}'::jsonb),
  '{"personIds":["d1000000-0000-4000-8000-000000000001"]}')
  -> 'excluded' ->> 'descadastrado' = '1', 'opted out stays excluded');
select pg_temp.ensure((select count(*) = 5 from public.list_whatsapp_campaigns(
  '11111111-1111-4111-8111-111111111111')), 'history');

-- 7. A template re-registered for another purpose, and Meta's marketing opt-out.
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  message jsonb := jsonb_build_object('kind', 'template',
    'templateId', (select value from wa where name = 'invite'), 'texts', '{"2":"hoje"}'::jsonb);
  audience constant jsonb := '{"personIds":["d1000000-0000-4000-8000-000000000003"]}';
begin
  perform pg_temp.become('manager_a');
  perform public.set_communication_consent('d1000000-0000-4000-8000-000000000003', org_one,
    'eventos', true);
  insert into wa values ('changed', public.create_whatsapp_campaign(
    org_one, gen_random_uuid(), 'Modelo alterado', message, audience, 1));
end$$;
reset role;
set local role koinon_whatsapp_operator;
select koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
  'convite', 'pt_BR', 'marketing', 'comunicados', 'Olá, {{1}}! Venha {{2}}.',
  array['primeiro_nome', 'texto']);
reset role;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.claim_send(true) is null, 'changed template is not sent');
reset role;
select pg_temp.ensure((select error_code = 'template_indisponivel'
  from public.communication_outbox
  where campaign_id = (select value from wa where name = 'changed')::uuid), 'template changed');
set local role koinon_whatsapp_operator;
select koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
  'convite', 'pt_BR', 'marketing', 'eventos', 'Olá, {{1}}! Venha {{2}}.',
  array['primeiro_nome', 'texto']);
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('marketing', public.create_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111', gen_random_uuid(), 'Recusado pela Meta',
  jsonb_build_object('kind', 'template',
    'templateId', (select value from wa where name = 'invite'), 'texts', '{"2":"hoje"}'::jsonb),
  '{"personIds":["d1000000-0000-4000-8000-000000000003"]}', 1));
reset role;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.record_send(
  (koinon_whatsapp.claim_send(true) ->> 'id')::uuid, 'accepted', 'wamid.marketing', null);
select koinon_whatsapp.ingest_status('100000000000001', 'wamid.marketing', 'failed', '131050',
  now());
reset role;
select pg_temp.ensure(not exists (select 1 from public.communication_preferences
  where person_id = 'd1000000-0000-4000-8000-000000000003'
    and purpose in ('eventos', 'comunicados') and allowed)
  and exists (select 1 from public.communication_preferences
  where person_id = 'd1000000-0000-4000-8000-000000000003'
    and purpose = 'acolhimento' and allowed), 'webhook marketing opt-out by purpose');

-- 8. Disconnection erases the credential and stops a retry still in flight.
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('last', public.create_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111', gen_random_uuid(), 'Em voo',
  jsonb_build_object('kind', 'template',
    'templateId', (select value from wa where name = 'welcome')),
  '{"personIds":["d1000000-0000-4000-8000-000000000003"]}', 1));
reset role;
set local role koinon_whatsapp_gateway;
insert into wa values ('lastmessage', koinon_whatsapp.claim_send(true) ->> 'id');
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select public.set_whatsapp_connection('11111111-1111-4111-8111-111111111111', 'disconnect');
reset role;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.record_send(
  (select value from wa where name = 'lastmessage')::uuid, 'retry', null, '130429');
reset role;
select pg_temp.ensure((select status = 'cancelada' from public.communication_outbox
  where id = (select value from wa where name = 'lastmessage')::uuid),
  'no retry after disconnection');
select pg_temp.ensure(not exists (select 1 from koinon_whatsapp.credentials
  where organization_id = '11111111-1111-4111-8111-111111111111'), 'credential erased');

-- 9. Evolution campaigns use the same outbox and the provider-neutral channel ledger.
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('11111111-1111-4111-8111-111111111111', true, 'CI synthetic operator',
  'Synthetic campaign runtime authorization', now() + interval '1 day');
set local role koinon_whatsapp_gateway;
insert into wa values ('evolution_channel', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', 'evolution-campaign-01')::text);
reset role;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.channel_set_state(
  (select value::uuid from wa where name = 'evolution_channel'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);
select koinon_whatsapp.channel_set_phone(
  (select value::uuid from wa where name = 'evolution_channel'),
  '11111111-1111-4111-8111-111111111111', '5511970000001');
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select public.set_communication_consent('d1000000-0000-4000-8000-000000000002',
  '11111111-1111-4111-8111-111111111111', 'eventos', true);
reset role;
update koinon_whatsapp.evolution_campaign_pilots set enabled = false
  where organization_id = '11111111-1111-4111-8111-111111111111';
set local role authenticated;
select pg_temp.become('manager_a');
select pg_temp.expect_error(format(
  'select public.create_evolution_whatsapp_campaign(%L,%L,%L,%L,%L,%L,%s)',
  '11111111-1111-4111-8111-111111111111',
  (select value from wa where name = 'evolution_channel'),
  'e1000000-0000-4000-8000-000000000019', 'Piloto não autorizado',
  '{"kind":"livre","purpose":"eventos","body":"Olá"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}', 1),
  'Evolution campaign pilot is not authorized');
reset role;
update koinon_whatsapp.evolution_campaign_pilots set enabled = true
  where organization_id = '11111111-1111-4111-8111-111111111111';
set local role authenticated;
select pg_temp.become('manager_a');
select pg_temp.ensure((public.preview_evolution_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111', (select value::uuid from wa where name = 'evolution_channel'),
  '{"kind":"livre","purpose":"eventos","body":"Olá {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}') ->> 'eligible')::int = 1,
  'Evolution campaign eligibility does not inherit Meta 24-hour window: ' ||
    public.preview_evolution_whatsapp_campaign(
      '11111111-1111-4111-8111-111111111111', (select value::uuid from wa where name = 'evolution_channel'),
      '{"kind":"livre","purpose":"eventos","body":"Olá {primeiro_nome}"}',
      '{"personIds":["d1000000-0000-4000-8000-000000000002"]}')::text);
select pg_temp.expect_error(format(
  'select public.preview_evolution_whatsapp_campaign(%L, %L, %L, %L)',
  '22222222-2222-4222-8222-222222222222',
  (select value from wa where name = 'evolution_channel'),
  '{"kind":"livre","purpose":"eventos","body":"Olá"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000001"]}'), 'Evolution channel unavailable');
insert into wa values ('evolution_campaign_1', public.create_evolution_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name = 'evolution_channel'),
  'e1000000-0000-4000-8000-000000000010', 'Campanha Evolution',
  '{"kind":"livre","purpose":"eventos","body":"Olá {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}', 1)::text);
reset role;
set local role koinon_whatsapp_gateway;
do $$
declare work jsonb; message_id uuid; first_key text;
begin
  work := koinon_whatsapp.evolution_campaign_claim_serialized();
  perform pg_temp.ensure(work ->> 'purpose' = 'eventos', 'claim returns authorized campaign fields');
  first_key := work ->> 'idempotencyKey';
  message_id := (koinon_whatsapp.channel_message_begin(
    (work ->> 'channelId')::uuid, (work ->> 'organizationId')::uuid,
    first_key, (work ->> 'personId')::uuid, 'eventos', 20, repeat('a', 64), 1::smallint,
    array[]::text[]) ->> 'id')::uuid;
  perform pg_temp.ensure(koinon_whatsapp.channel_message_result(message_id,
    (work ->> 'organizationId')::uuid, 'accepted', 'evo.synthetic.accepted', null),
    'provider acceptance is recorded in the channel ledger');
end$$;
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('evolution_campaign_pause_cancel', public.create_evolution_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name = 'evolution_channel'),
  'e1000000-0000-4000-8000-000000000013', 'Pause and cancel in flight',
  '{"kind":"livre","purpose":"eventos","body":"Olá {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}', 1)::text);
reset role;
set local role koinon_whatsapp_gateway;
do $$ declare work jsonb; begin
  work := koinon_whatsapp.evolution_campaign_claim_serialized();
  perform pg_temp.ensure(work is not null, 'worker claims synthetic outbox');
  insert into wa values ('pause_claim_id', work ->> 'id');
  insert into wa values ('pause_claim', work::text);
end$$;
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select pg_temp.ensure(public.set_evolution_whatsapp_campaign_paused(
  '11111111-1111-4111-8111-111111111111',
  (select campaign_id from public.communication_outbox
   where id = (select value::uuid from wa where name = 'pause_claim_id')), true),
  'pause reaches already claimed campaign');
reset role;
set local role koinon_whatsapp_gateway;
do $$ declare outbox_id uuid; result jsonb;
begin
  outbox_id := (select value::uuid from wa where name = 'pause_claim_id');
  result := koinon_whatsapp.channel_message_begin(
    ((select value::jsonb from wa where name = 'pause_claim') ->> 'channelId')::uuid,
    '11111111-1111-4111-8111-111111111111',
    (select value::jsonb from wa where name = 'pause_claim') ->> 'idempotencyKey',
    'd1000000-0000-4000-8000-000000000002', 'eventos', 20, repeat('c', 64), 1::smallint,
    array[]::text[]);
  perform pg_temp.ensure(result ->> 'error' = 'campaign_paused',
    'pause after claim blocks provider reservation');
  perform koinon_whatsapp.evolution_campaign_release(outbox_id, result ->> 'error');
end$$;
reset role;
select pg_temp.ensure((select status = 'pendente' from public.communication_outbox
  where id = (select value::uuid from wa where name = 'pause_claim_id')),
  'paused processing row returns to pending without delivery attempt');
set local role authenticated;
select pg_temp.become('manager_a');
select public.set_evolution_whatsapp_campaign_paused(
  '11111111-1111-4111-8111-111111111111',
  (select campaign_id from public.communication_outbox
   where id = (select value::uuid from wa where name = 'pause_claim_id')), false);
reset role;
update public.communication_outbox set next_attempt_at = now()
where id = (select value::uuid from wa where name = 'pause_claim_id');
set local role koinon_whatsapp_gateway;
do $$ declare work jsonb; result jsonb;
begin
  work := koinon_whatsapp.evolution_campaign_claim_serialized();
  perform pg_temp.ensure(work ->> 'id' = (select value from wa where name = 'pause_claim_id'),
    'resumed campaign is reclaimed');
  insert into wa values ('cancel_claim_id', work ->> 'id');
  insert into wa values ('cancel_claim', work::text);
end$$;
reset role;
set local role authenticated;
select pg_temp.become('manager_a');
select public.cancel_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111',
  (select campaign_id from public.communication_outbox
   where id = (select value::uuid from wa where name = 'cancel_claim_id')));
reset role;
set local role koinon_whatsapp_gateway;
do $$ declare outbox_id uuid; result jsonb;
begin
  outbox_id := (select value::uuid from wa where name = 'cancel_claim_id');
  result := koinon_whatsapp.channel_message_begin(
    ((select value::jsonb from wa where name = 'cancel_claim') ->> 'channelId')::uuid,
    '11111111-1111-4111-8111-111111111111',
    (select value::jsonb from wa where name = 'cancel_claim') ->> 'idempotencyKey',
    'd1000000-0000-4000-8000-000000000002', 'eventos', 20, repeat('d', 64), 1::smallint,
    array[]::text[]);
  perform pg_temp.ensure(result ->> 'error' = 'campaign_cancelled',
    'cancel after claim blocks provider reservation');
  perform koinon_whatsapp.evolution_campaign_release(outbox_id, result ->> 'error');
end$$;
reset role;
select pg_temp.ensure((select status = 'cancelada' from public.communication_outbox
  where id = (select value::uuid from wa where name = 'cancel_claim_id')),
  'cancelled processing row remains cancelled');
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('evolution_campaign_uncertain', public.create_evolution_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name = 'evolution_channel'),
  'e1000000-0000-4000-8000-000000000011', 'Resultado incerto',
  '{"kind":"livre","purpose":"acolhimento","body":"Olá {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000003"]}', 1)::text);
reset role;
set local role koinon_whatsapp_gateway;
do $$
declare work jsonb; message_id uuid; first_key text; second_work jsonb;
begin
  work := koinon_whatsapp.evolution_campaign_claim_serialized();
  first_key := work ->> 'idempotencyKey';
  insert into wa values ('evolution_first_key', first_key);
  message_id := (koinon_whatsapp.channel_message_begin(
    (work ->> 'channelId')::uuid, (work ->> 'organizationId')::uuid,
    first_key, (work ->> 'personId')::uuid, 'acolhimento', 20, repeat('b', 64), 1::smallint,
    array[]::text[]) ->> 'id')::uuid;
  perform koinon_whatsapp.channel_message_result(message_id,
    (work ->> 'organizationId')::uuid, 'failed', null, 'provider_rate_limited');
  insert into wa values ('evolution_retry_id', work ->> 'id');
end$$;
reset role;
update public.communication_outbox set next_attempt_at = now()
  where id = (select value::uuid from wa where name = 'evolution_retry_id');
set local role koinon_whatsapp_gateway;
do $$
declare second_work jsonb; message_id uuid;
begin
  second_work := koinon_whatsapp.evolution_campaign_claim_serialized();
  perform pg_temp.ensure(second_work ->> 'idempotencyKey' <> (select value from wa where name = 'evolution_first_key'),
    'safe transient retry has a new attempt key');
  message_id := (koinon_whatsapp.channel_message_begin(
    (second_work ->> 'channelId')::uuid, (second_work ->> 'organizationId')::uuid,
    second_work ->> 'idempotencyKey', (second_work ->> 'personId')::uuid,
    'acolhimento', 20, repeat('b', 64), 1::smallint, array[]::text[]) ->> 'id')::uuid;
  perform pg_temp.ensure(koinon_whatsapp.channel_message_result(message_id,
    (second_work ->> 'organizationId')::uuid, 'delivery_unknown', null, 'provider_timeout'),
    'uncertain provider result is recorded');
  perform pg_temp.ensure(koinon_whatsapp.evolution_campaign_claim_serialized() is null,
    'uncertain campaign is not claimed again');
  insert into wa values ('evolution_second_id', second_work ->> 'id');
end$$;
reset role;
select pg_temp.ensure((select status = 'resultado_incerto' from public.communication_outbox
  where id = (select value::uuid from wa where name = 'evolution_second_id')),
  'uncertain outcome is not auto retried');
set local role authenticated;
select pg_temp.become('manager_a');
insert into wa values ('evolution_campaign_revoked', public.create_evolution_whatsapp_campaign(
  '11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name = 'evolution_channel'),
  'e1000000-0000-4000-8000-000000000012', 'Consentimento revogado',
  '{"kind":"livre","purpose":"eventos","body":"Olá {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}', 1)::text);
select public.set_communication_consent('d1000000-0000-4000-8000-000000000002',
  '11111111-1111-4111-8111-111111111111', 'eventos', false);
reset role;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.evolution_campaign_claim_serialized() is null,
  'opt-out after enqueue blocks provider claim');
reset role;
select pg_temp.ensure((select status = 'bloqueada_por_consentimento'
  from public.communication_outbox where campaign_id =
    (select value::uuid from wa where name = 'evolution_campaign_revoked')),
  'revoked consent appears in campaign history');

-- 10. Drafts are manager-scoped, do not enqueue, and require review plus explicit authorization.
select pg_temp.ensure(not has_table_privilege('authenticated',
  'koinon_whatsapp.campaign_drafts','select'),
  'authenticated cannot read draft message content directly');
select public.set_communication_consent('d1000000-0000-4000-8000-000000000002',
  '11111111-1111-4111-8111-111111111111', 'comunicados', true);
insert into wa values ('campaign_draft', public.save_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111', null, 'Rascunho sem envio', 'evolution',
  (select value::uuid from wa where name='evolution_channel'),
  '{"kind":"livre","purpose":"comunicados","body":"Aviso sintético {primeiro_nome}"}',
  '{"personIds":["d1000000-0000-4000-8000-000000000002"]}',
  now()+interval '10 minutes', 'America/Sao_Paulo')::text);
select pg_temp.ensure(not exists (select 1 from public.communication_outbox
  where organization_id='11111111-1111-4111-8111-111111111111'
    and rendered_body='Aviso sintético Wa'), 'saving a draft creates no outbox rows');
select pg_temp.ensure((select count(*)=1 from public.list_whatsapp_campaign_drafts(
  '11111111-1111-4111-8111-111111111111')), 'manager sees own organization draft');
select pg_temp.become('manager_b');
select pg_temp.expect_error($q$select * from public.list_whatsapp_campaign_drafts(
  '11111111-1111-4111-8111-111111111111')$q$, 'active organization manager required');
select pg_temp.become('manager_a');
select pg_temp.expect_error(format($q$select public.authorize_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111',%L,1,false)$q$,
  (select value from wa where name='campaign_draft')), 'explicit campaign confirmation required');
select (public.review_whatsapp_campaign_draft('11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name='campaign_draft')) ->> 'eligible')::integer as draft_eligible \gset
select pg_temp.ensure(:'draft_eligible'::integer=1, 'draft review recomputes authorized recipient');
insert into wa values ('draft_authorized', public.authorize_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111',
  (select value::uuid from wa where name='campaign_draft'),
  1, true)::text);
select pg_temp.ensure(not exists (select 1 from public.list_whatsapp_campaign_drafts(
  '11111111-1111-4111-8111-111111111111')), 'authorized draft is consumed atomically');
select pg_temp.ensure((select c.lifecycle_state='scheduled' and c.scheduled_at>now()
  from public.whatsapp_campaigns c where c.id=
    ((select value::jsonb from wa where name='draft_authorized')->>'campaignId')::uuid),
  'authorized future campaign retains scheduled state and timezone-aware instant');
select pg_temp.ensure((select count(*)=1 from public.communication_outbox x
  where x.campaign_id=((select value::jsonb from wa where name='draft_authorized')->>'campaignId')::uuid
    and x.status='pendente' and x.scheduled_at>now()),
  'only explicit authorization materializes future outbox rows');
rollback;
