-- WA 02 Meta Cloud channel checks in one rolled-back transaction over the synthetic
-- E2E seed. Run after whatsapp_channels.sql in the same CI job.
begin;
grant koinon_whatsapp_gateway, koinon_whatsapp_operator to current_user;

insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('11111111-1111-4111-8111-111111111111', true, 'isolated CI fixture',
        'Synthetic tenant authorization for provider channel checks.', now() + interval '1 hour');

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

-- Not executed locally (no Docker here): the CI isolated SQL job is the first run.

create temp table cc (name text primary key, value text);
grant all on cc to koinon_whatsapp_gateway, authenticated;

-- Synthetic people (tenant one: a1 window open, a2 window closed, a3 never wrote, a4 opted out;
-- tenant two: b1).
insert into public.people (id, organization_id, congregation_id, name, status, phone)
values
  ('e7000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Ca Um', 'membro', '+5511960000201'),
  ('e7000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Ca Dois', 'membro', '+5511960000202'),
  ('e7000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Ca Tres', 'membro', '+5511960000203'),
  ('e7000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Ca Quatro', 'membro', '+5511960000204');
insert into public.people (id, organization_id, congregation_id, name, status, phone)
select 'e8000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222',
       c.id, 'Cb Um', 'membro', '+5511960000211'
from public.congregations c where c.organization_id = '22222222-2222-4222-8222-222222222222'
limit 1;
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
select '11111111-1111-4111-8111-111111111111', ('e7000000-0000-4000-8000-00000000000' || n)::uuid,
       'whatsapp', p, true, now()
from generate_series(1, 4) n, unnest(array['acolhimento', 'comunicados']) p;
insert into koinon_whatsapp.contacts (organization_id, phone_key, last_inbound_at, opted_out_at)
values
  ('11111111-1111-4111-8111-111111111111', koinon_whatsapp.phone_key('+5511960000201'),
   now() - interval '1 hour', null),
  ('11111111-1111-4111-8111-111111111111', koinon_whatsapp.phone_key('+5511960000202'),
   now() - interval '30 hours', null),
  ('11111111-1111-4111-8111-111111111111', koinon_whatsapp.phone_key('+5511960000204'),
   now() - interval '1 hour', now());

-- Operator-configured numbers (the existing Sprint 03 path) and approved templates.
select koinon_whatsapp.operator_connect('11111111-1111-4111-8111-111111111111',
  '123456789012345', '555000111222333', repeat('c', 64), 20, 250);
select koinon_whatsapp.operator_connect('22222222-2222-4222-8222-222222222222',
  '123456789012399', '555000111222399', repeat('d', 64), 20, 250);
select koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
  'boas_vindas', 'pt_BR', 'utility', 'acolhimento', 'Ola, {{1}}! Bem-vindo a {{2}}.',
  array['primeiro_nome', 'igreja'], 'approved');
select koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
  'aviso_texto', 'pt_BR', 'utility', 'comunicados', 'Aviso: {{1}}', array['texto'], 'approved');
select koinon_whatsapp.operator_save_template('11111111-1111-4111-8111-111111111111',
  'modelo_pausado', 'pt_BR', 'utility', 'comunicados', 'Pausado {{1}}', array['texto'], 'paused');
select koinon_whatsapp.operator_save_template('22222222-2222-4222-8222-222222222222',
  'modelo_b', 'pt_BR', 'utility', 'comunicados', 'Outra {{1}}', array['texto'], 'approved');
insert into cc
select 'tpl_welcome', id::text from public.whatsapp_templates
where organization_id = '11111111-1111-4111-8111-111111111111' and name = 'boas_vindas';
insert into cc
select 'tpl_text', id::text from public.whatsapp_templates
where organization_id = '11111111-1111-4111-8111-111111111111' and name = 'aviso_texto';
insert into cc
select 'tpl_paused', id::text from public.whatsapp_templates
where organization_id = '11111111-1111-4111-8111-111111111111' and name = 'modelo_pausado';
insert into cc
select 'tpl_b', id::text from public.whatsapp_templates
where organization_id = '22222222-2222-4222-8222-222222222222' and name = 'modelo_b';

insert into cc values ('ch_a', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'cloud', '555000111222333')::text);
insert into cc values ('ch_b', koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'cloud', '555000111222399')::text);
insert into cc values ('ch_mock', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'mock', 's23-cloud-mock-one')::text);
insert into cc values ('ch_ev', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', 's23-cloud-evo-one')::text);

insert into cc select 'church_a', name from public.organizations
where id = '11111111-1111-4111-8111-111111111111';

set local role koinon_whatsapp_gateway;

-- 1. The channel external id comes from the organization's own configured number.
select pg_temp.ensure((koinon_whatsapp.channel_cloud_connection(
  '11111111-1111-4111-8111-111111111111') ->> 'phoneNumberId') = '555000111222333',
  'tenant one number');
select pg_temp.ensure((koinon_whatsapp.channel_cloud_connection(
  '22222222-2222-4222-8222-222222222222') ->> 'phoneNumberId') = '555000111222399',
  'tenant two number');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_connection(
  '33333333-3333-4333-8333-333333333333') is null, 'unknown organization has none');

-- 2. The credential belongs to the stored channel's own organization; others get nothing.
select pg_temp.ensure((koinon_whatsapp.channel_cloud_credential('555000111222333') ->> 'organizationId')
  = '11111111-1111-4111-8111-111111111111'
  and (koinon_whatsapp.channel_cloud_credential('555000111222333') ->> 'ciphertext') = repeat('c', 64),
  'tenant one credential');
select pg_temp.ensure((koinon_whatsapp.channel_cloud_credential('555000111222399') ->> 'organizationId')
  = '22222222-2222-4222-8222-222222222222'
  and (koinon_whatsapp.channel_cloud_credential('555000111222399') ->> 'ciphertext') = repeat('d', 64),
  'tenant two credential is its own');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('555000111222000') is null,
  'unregistered number has no credential');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('s23-cloud-mock-one') is null
  and koinon_whatsapp.channel_cloud_credential('s23-cloud-evo-one') is null,
  'mock and evolution channels never yield a Cloud credential');
select koinon_whatsapp.channel_set_state((select value::uuid from cc where name = 'ch_a'),
  '11111111-1111-4111-8111-111111111111', 'failed', 'x');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('555000111222333') is null,
  'failed channel yields no credential');
select koinon_whatsapp.channel_set_state((select value::uuid from cc where name = 'ch_a'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);

-- 3. Recipient rules: consent, opt-out, tenant and the 24 h window.
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000001', 'comunicados', 'livre') ->> 'phone') = '5511960000201',
  'free text inside the window');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000002', 'comunicados', 'livre') ->> 'reason') = 'fora_da_janela',
  'free text outside 24 h is refused');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000003', 'comunicados', 'livre') ->> 'reason') = 'fora_da_janela',
  'free text without any inbound is refused');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000002', 'comunicados', 'modelo') ->> 'phone') = '5511960000202',
  'template needs no window');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000004', 'comunicados', 'modelo') ->> 'reason') = 'descadastrado'
  and (koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000004', 'comunicados', 'livre') ->> 'reason') = 'descadastrado',
  'opt-out blocks both kinds');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000001', 'eventos', 'modelo') ->> 'reason') = 'sem_consentimento',
  'consent is per purpose');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e8000000-0000-4000-8000-000000000001', 'comunicados', 'modelo') ->> 'reason') = 'nao_encontrado',
  'a person of another tenant is not found');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000001', 'comunicados', 'canal') ->> 'reason') = 'nao_permitido',
  'unknown kind is refused');

-- 4. Approved templates only, tenant-scoped; parameters validated by the campaign rules.
select pg_temp.ensure(koinon_whatsapp.channel_templates_list(
  '11111111-1111-4111-8111-111111111111')::text like '%boas_vindas%'
  and koinon_whatsapp.channel_templates_list(
  '11111111-1111-4111-8111-111111111111')::text like '%aviso_texto%'
  and koinon_whatsapp.channel_templates_list(
  '11111111-1111-4111-8111-111111111111')::text not like '%modelo_pausado%'
  and koinon_whatsapp.channel_templates_list(
  '11111111-1111-4111-8111-111111111111')::text not like '%modelo_b%',
  'list has only approved templates of the tenant');
select pg_temp.ensure((select (e ->> 'textPositions')::jsonb = '[1]'::jsonb
  from jsonb_array_elements(koinon_whatsapp.channel_templates_list(
    '11111111-1111-4111-8111-111111111111')) e where e ->> 'name' = 'aviso_texto'),
  'free-text positions are exposed');
select pg_temp.ensure((koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_welcome'), null) -> 'parameters' ->> 0) = 'Ca',
  'first name parameter');
select pg_temp.ensure((koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_welcome'), null) -> 'parameters' ->> 1)
  = (select value from cc where name = 'church_a'),
  'church parameter');
select pg_temp.ensure((koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_text'), '{"1": "Culto as 19h"}')
  -> 'parameters' ->> 0) = 'Culto as 19h', 'typed text parameter');
select pg_temp.ensure(koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_text'), null) is null, 'missing typed text');
select pg_temp.ensure(koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_paused'), '{"1": "x"}') is null,
  'paused template is refused');
select pg_temp.ensure(koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_b'), '{"1": "x"}') is null,
  'another tenant template is refused');
select pg_temp.ensure(koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e8000000-0000-4000-8000-000000000001',
  (select value::uuid from cc where name = 'tpl_welcome'), null) is null,
  'another tenant person is refused');

-- 5. Receipts: dedup, ordering, and never across tenants.
insert into cc values ('m1', koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'ch_a'), '11111111-1111-4111-8111-111111111111',
  'wa02-key-00001', 'e7000000-0000-4000-8000-000000000001', 'comunicados', 10,
  repeat('f', 64), 1::smallint, array[]::text[]) ->> 'id');
select koinon_whatsapp.channel_message_result((select value::uuid from cc where name = 'm1'),
  '11111111-1111-4111-8111-111111111111', 'accepted', 'wamid.TEST000001', null);
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222399',
  'cloud:555000111222399:message_status:wamid.TEST000001:delivered', 'message_status', now(),
  null, 'wamid.TEST000001', 'delivered', null) = 'stale', 'a receipt through another tenant channel changes nothing (event)');
select pg_temp.ensure((koinon_whatsapp.channel_message_ref((select value::uuid from cc where name = 'm1'),
    (select value::uuid from cc where name = 'ch_a'), '11111111-1111-4111-8111-111111111111') ->> 'state') = 'accepted', 'a receipt through another tenant channel changes nothing (state)');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222333',
  'cloud:555000111222333:message_status:wamid.TEST000001:delivered', 'message_status', now(),
  null, 'wamid.TEST000001', 'delivered', null) = 'processed', 'delivered');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222333',
  'cloud:555000111222333:message_status:wamid.TEST000001:delivered', 'message_status', now(),
  null, 'wamid.TEST000001', 'delivered', null) = 'duplicate', 'duplicate receipt');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222333',
  'cloud:555000111222333:message_status:wamid.TEST000001:sent', 'message_status', now(),
  null, 'wamid.TEST000001', 'sent', null) = 'stale', 'late sent never moves delivered back (event)');
select pg_temp.ensure((koinon_whatsapp.channel_message_ref((select value::uuid from cc where name = 'm1'),
    (select value::uuid from cc where name = 'ch_a'), '11111111-1111-4111-8111-111111111111') ->> 'state') = 'delivered', 'late sent never moves delivered back (state)');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222333',
  'cloud:555000111222333:message_status:wamid.TEST000001:read', 'message_status', now(),
  null, 'wamid.TEST000001', 'read', null) = 'processed', 'read');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222333',
  'cloud:555000111222333:message_status:wamid.TEST000001:failed', 'message_status', now(),
  null, 'wamid.TEST000001', 'failed', '131026') = 'stale', 'a late failure never overwrites a read message (event)');
select pg_temp.ensure((koinon_whatsapp.channel_message_ref((select value::uuid from cc where name = 'm1'),
    (select value::uuid from cc where name = 'ch_a'), '11111111-1111-4111-8111-111111111111') ->> 'state') = 'read', 'a late failure never overwrites a read message (state)');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('cloud', '555000111222000',
  'cloud:555000111222000:message_status:wamid.X:read', 'message_status', now(),
  null, 'wamid.X', 'read', null) = 'unknown_instance', 'unknown number is ignored');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_inbound('555000111222333', 'wamid.IN000001',
  '5511960000203', 'Oi', now()) = 'processed', 'inbound recorded');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_inbound('555000111222333', 'wamid.IN000001',
  '5511960000203', 'Oi', now()) = 'duplicate', 'inbound deduplicated');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000003', 'comunicados', 'livre') ->> 'phone') = '5511960000203',
  'an inbound message opens the 24 h window');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_inbound('555000111222399', 'wamid.IN000009',
  '5511960000202', 'Oi', now()) = 'processed'
  and (koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000002', 'comunicados', 'livre') ->> 'reason') = 'fora_da_janela',
  'an inbound to another tenant number never opens this tenant window');
select pg_temp.ensure(koinon_whatsapp.channel_cloud_inbound('555000111222000', 'wamid.IN000008',
  '5511960000202', 'Oi', now()) = 'unknown_instance'
  and (koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000002', 'comunicados', 'livre') ->> 'reason') = 'fora_da_janela',
  'an unconfigured number changes nothing');
select koinon_whatsapp.channel_cloud_inbound('555000111222333', 'wamid.IN000002',
  '5511960000203', 'PARAR', now());
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e7000000-0000-4000-8000-000000000003', 'comunicados', 'modelo') ->> 'reason') = 'descadastrado',
  'an opt-out keyword blocks further sends');

-- 5b. The operator's global kill switch stops every Cloud send; a paused number too.
reset role;
select koinon_whatsapp.operator_pause_all(true);
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('555000111222333') is null,
  'global pause yields no credential');
reset role;
select koinon_whatsapp.operator_pause_all(false);
update public.whatsapp_connections set paused = true
where phone_number_id = '555000111222333';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('555000111222333') is null
  and koinon_whatsapp.channel_cloud_connection('11111111-1111-4111-8111-111111111111') is null,
  'paused number yields no credential');
reset role;
update public.whatsapp_connections set paused = false
where phone_number_id = '555000111222333';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_cloud_credential('555000111222333') is not null,
  'resumed number yields its credential again');

-- 6. A user role can never read the ciphertext or call the gateway functions.
reset role;
set local role authenticated;
select pg_temp.expect_error($q$select koinon_whatsapp.channel_cloud_credential('555000111222333')$q$,
  'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_cloud_connection(
  '11111111-1111-4111-8111-111111111111')$q$, 'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_template_render(
  '11111111-1111-4111-8111-111111111111', 'e7000000-0000-4000-8000-000000000001',
  '33333333-3333-4333-8333-333333333333', null)$q$, 'permission denied');
reset role;
rollback;
