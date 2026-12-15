-- Communication Center (Phase 02) checks in one rolled-back transaction over the synthetic
-- E2E seed. Run after whatsapp_channels.sql in the same CI job.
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

insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('11111111-1111-4111-8111-111111111111', true, 'isolated CI fixture',
        'Synthetic tenant authorization for provider channel checks.', now() + interval '1 hour');

-- WhatsApp Foundation 01 (provider channels). Not executed locally: no Docker here; the CI
-- job auth-stack-smoke / isolated SQL is the first run.

create temp table cc (name text primary key, value text);
grant all on cc to koinon_whatsapp_gateway, authenticated;

-- Synthetic people. Tenant one: q1 authorized, q2 without consent, q3 opted out,
-- q4 invalid phone, q5 archived. Tenant two: q6 (a foreign person).
insert into public.people (id, organization_id, congregation_id, name, status, phone)
values
  ('e1000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Autorizada', 'membro', '+5511960000101'),
  ('e1000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Sem Consentimento', 'membro', '+5511960000102'),
  ('e1000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Descadastrada', 'membro', '+5511960000103'),
  ('e1000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Telefone Invalido', 'membro', '+55111234'),
  ('e1000000-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Arquivada', 'arquivado', '+5511960000105'),
  ('e1000000-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111', 'Cc Outro Consentido', 'membro', '+5511960000107');
insert into public.people (id, organization_id, congregation_id, name, status, phone)
select 'e2000000-0000-4000-8000-000000000006', '22222222-2222-4222-8222-222222222222',
       c.id, 'Cc Outra Igreja', 'membro', '+5511960000106'
from public.congregations c where c.organization_id = '22222222-2222-4222-8222-222222222222'
limit 1;
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
select '11111111-1111-4111-8111-111111111111', ('e1000000-0000-4000-8000-00000000000' || n)::uuid,
       'whatsapp', 'comunicados', true, now()
from generate_series(1, 5) n where n <> 2;
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
values ('11111111-1111-4111-8111-111111111111',
        'e1000000-0000-4000-8000-000000000007', 'whatsapp', 'comunicados', true, now());
insert into koinon_whatsapp.contacts (organization_id, phone_key, opted_out_at)
values ('11111111-1111-4111-8111-111111111111',
        koinon_whatsapp.phone_key('+5511960000103'), now());
insert into koinon_whatsapp.evolution_campaign_pilot_recipients
  (organization_id, person_id, authorized_by, reason, valid_until)
values ('11111111-1111-4111-8111-111111111111',
        'e1000000-0000-4000-8000-000000000001', 'isolated CI fixture',
        'Synthetic explicit recipient authorization for the test.', now() + interval '1 hour');

set local role koinon_whatsapp_gateway;

-- 1. Recipient eligibility reuses the single consent rule and never leaks the number in options.
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000001', 'comunicados') ->> 'phone') = '5511960000101',
  'authorized person yields a number');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000002', 'comunicados') ->> 'reason') = 'sem_consentimento',
  'missing consent blocks');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000003', 'comunicados') ->> 'reason') = 'descadastrado',
  'opt-out blocks');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000004', 'comunicados') ->> 'reason') = 'telefone_invalido',
  'invalid phone blocks');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000005', 'comunicados') ->> 'reason') = 'arquivado',
  'archived blocks');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e2000000-0000-4000-8000-000000000006', 'comunicados') ->> 'reason') = 'nao_encontrado',
  'foreign tenant person is not found');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000001', 'eventos') ->> 'reason') = 'sem_consentimento',
  'consent is per purpose');
select pg_temp.ensure((koinon_whatsapp.channel_recipient('11111111-1111-4111-8111-111111111111',
  'e1000000-0000-4000-8000-000000000001', 'qualquer') ->> 'reason') = 'nao_permitido',
  'unknown purpose blocks');
select pg_temp.ensure(
  koinon_whatsapp.channel_recipient_options('11111111-1111-4111-8111-111111111111',
    'comunicados', null, 50)::text like '%Cc Autorizada%'
  and koinon_whatsapp.channel_recipient_options('11111111-1111-4111-8111-111111111111',
    'comunicados', null, 50)::text not like '%Cc Sem Consentimento%'
  and koinon_whatsapp.channel_recipient_options('11111111-1111-4111-8111-111111111111',
    'comunicados', null, 50)::text not like '%5511960000101%',
  'options list only eligible people and no phone');

-- 2. Persistent mock state, only for simulated channels.
insert into cc values ('mock', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'mock', 's23-cc-mock-one')::text);
insert into cc values ('real', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', 's23-cc-real-one')::text);
select pg_temp.ensure(koinon_private.evolution_campaign_pilot_enabled(
  '11111111-1111-4111-8111-111111111111'), 'pilot is visible to gateway role');
select pg_temp.ensure(not koinon_private.evolution_campaign_pilot_enabled(
  '22222222-2222-4222-8222-222222222222'), 'another organization has no pilot');
select pg_temp.expect_error($q$select * from koinon_whatsapp.evolution_campaign_pilot_recipients$q$,
  'permission denied');
select koinon_whatsapp.channel_set_state((select value::uuid from cc where name = 'real'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);
select pg_temp.ensure((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'real'), '11111111-1111-4111-8111-111111111111',
  'evolution-authorized-1', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('e', 64), 1::smallint, array[]::text[]) ->> 'created')::boolean,
  'Evolution allows only the explicitly listed consented recipient');
select pg_temp.ensure((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'real'), '11111111-1111-4111-8111-111111111111',
  'evolution-unauthorized-2', 'e1000000-0000-4000-8000-000000000007', 'comunicados', 12,
  repeat('f', 64), 1::smallint, array[]::text[]) ->> 'error') = 'recipient_not_authorized',
  'another consented recipient is blocked by the pilot allowlist');
reset role;
update koinon_whatsapp.evolution_campaign_pilot_recipients set enabled = false
where organization_id = '11111111-1111-4111-8111-111111111111'
  and person_id = 'e1000000-0000-4000-8000-000000000001';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'real'), '11111111-1111-4111-8111-111111111111',
  'evolution-expired-3', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('a', 64), 1::smallint, array[]::text[]) ->> 'error') = 'recipient_not_authorized',
  'revoked test recipient is blocked');
select pg_temp.ensure(koinon_whatsapp.mock_create('s23-cc-mock-one') = 'awaiting_pairing',
  'mock instance created');
select pg_temp.ensure(koinon_whatsapp.mock_create('s23-cc-mock-one') = 'awaiting_pairing',
  'mock create is idempotent');
select pg_temp.expect_error($q$select koinon_whatsapp.mock_create('s23-cc-real-one')$q$,
  'not a simulated channel');
select pg_temp.expect_error($q$select koinon_whatsapp.mock_set_state('s23-cc-real-one',
  'connected')$q$, 'not a simulated channel');
select pg_temp.expect_error($q$select koinon_whatsapp.mock_state('s23-unknown')$q$,
  'not a simulated channel');
select pg_temp.ensure((koinon_whatsapp.mock_pairing('s23-cc-mock-one') ->> 'code')
  like 'SALMO23-SIMULATED-QR-DEMO-%', 'simulated pairing code');
select pg_temp.ensure(koinon_whatsapp.mock_next_message('s23-cc-mock-one') is null,
  'no message id while not connected');
select pg_temp.ensure(koinon_whatsapp.mock_set_state('s23-cc-mock-one', 'connected')
  = 'connected', 'mock connected');
select pg_temp.ensure(koinon_whatsapp.mock_state('s23-cc-mock-one') = 'connected',
  'state persisted');
select pg_temp.ensure(koinon_whatsapp.mock_next_message('s23-cc-mock-one')
  = 'mock.s23-cc-mock-one.000001', 'first message id');
select pg_temp.ensure(koinon_whatsapp.mock_next_message('s23-cc-mock-one')
  = 'mock.s23-cc-mock-one.000002', 'sequence advances');

-- 3. Idempotency by request fingerprint.
select koinon_whatsapp.channel_set_state((select value::uuid from cc where name = 'mock'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);
insert into cc values ('m1', koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00001', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('a', 64), 1::smallint, array[]::text[])::text);
select pg_temp.ensure((select (value::jsonb ->> 'created')::boolean from cc
  where name = 'm1'), 'created');
select pg_temp.ensure(not ((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00001', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('a', 64), 1::smallint, array[]::text[]) ->> 'conflict')::boolean),
  'same request is not a conflict');
select pg_temp.ensure((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00001', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('b', 64), 1::smallint, array[]::text[]) ->> 'conflict')::boolean,
  'different fingerprint with the same key conflicts');
select pg_temp.ensure(not ((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00001', 'e1000000-0000-4000-8000-000000000001', 'comunicados', 12,
  repeat('b', 64), 1::smallint, array[repeat('a', 64)]) ->> 'conflict')::boolean),
  'a rotated secret still recognises the old fingerprint');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00002', null, 'comunicados', 12, 'short', 1::smallint, array[]::text[])$q$,
  'check constraint');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-00003', 'e2000000-0000-4000-8000-000000000006', 'comunicados', 12,
  repeat('c', 64), 1::smallint, array[]::text[])$q$, 'recipient not found');
-- A legacy row (no fingerprint) cannot be compared: returned as is, never a conflict.
select koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-legacy', null);
select pg_temp.ensure(not ((koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-legacy', null, 'comunicados', 3, repeat('d', 64), 1::smallint,
  array[]::text[]) ->> 'conflict')::boolean), 'legacy rows never conflict');

-- 4. Result, receipts, activity, listings, summary, tenant isolation.
select koinon_whatsapp.channel_message_result(
  (select (value::jsonb ->> 'id')::uuid from cc where name = 'm1'),
  '11111111-1111-4111-8111-111111111111', 'accepted', 'mock.s23-cc-mock-one.000001', null);
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-cc-mock-one', 'cc-d-1',
  'message_status', now(), null, 'mock.s23-cc-mock-one.000001', 'delivered', null)
  = 'processed', 'delivery receipt');
select pg_temp.ensure((koinon_whatsapp.channel_summary(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111')
  ->> 'delivered')::int = 1, 'summary counts delivered');
select pg_temp.ensure(koinon_whatsapp.channel_summary(
  (select value::uuid from cc where name = 'mock'), '22222222-2222-4222-8222-222222222222')
  is null, 'summary of another tenant is empty');
select pg_temp.ensure(koinon_whatsapp.channel_messages_list(
  (select value::uuid from cc where name = 'mock'), '22222222-2222-4222-8222-222222222222',
  20, null, null) is null, 'messages of another tenant are hidden');
select pg_temp.ensure(koinon_whatsapp.channel_activity_list(
  (select value::uuid from cc where name = 'mock'), '22222222-2222-4222-8222-222222222222',
  20, null, null, null) is null, 'activity of another tenant is hidden');
select pg_temp.ensure(koinon_whatsapp.channel_messages_list(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  1000, null, null)::text like '%"limit": 50%', 'page size is clamped');
select pg_temp.ensure(koinon_whatsapp.channel_messages_list(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  20, null, null)::text not like '%5511960000101%', 'no phone in the message listing');
select pg_temp.ensure(
  (select count(distinct a ->> 'kind') from jsonb_array_elements(
    koinon_whatsapp.channel_activity_list(
      (select value::uuid from cc where name = 'mock'),
      '11111111-1111-4111-8111-111111111111', 50, null, null, null) -> 'items') a)
  >= 4, 'timeline records created, state, submitted and delivered');
select pg_temp.ensure(jsonb_array_length(koinon_whatsapp.channel_activity_list(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  50, null, null, 'message_delivered') -> 'items') = 1, 'activity filter');
select pg_temp.ensure(koinon_whatsapp.channel_activity_record(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'pairing_requested', null), 'pairing request is recorded');
select pg_temp.ensure(not koinon_whatsapp.channel_activity_record(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'message_read', null), 'only the pairing event can be recorded from the app');
select pg_temp.ensure(jsonb_array_length(koinon_whatsapp.channel_list(
  '11111111-1111-4111-8111-111111111111')) >= 2 and jsonb_array_length(
  koinon_whatsapp.channel_list('22222222-2222-4222-8222-222222222222')) = 0,
  'channel list is tenant scoped');
select pg_temp.ensure(koinon_whatsapp.channel_message_ref(
  (select (value::jsonb ->> 'id')::uuid from cc where name = 'm1'),
  (select value::uuid from cc where name = 'mock'), '22222222-2222-4222-8222-222222222222')
  is null, 'message ref is tenant scoped');

-- 5. Reconciliation preserves advanced states and never touches fresh messages.
reset role;
insert into cc values ('stuck', (select (koinon_whatsapp.channel_message_begin(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111',
  'cc-key-stuck1', null, 'comunicados', 3, repeat('e', 64), 1::smallint,
  array[]::text[]) ->> 'id')));
update koinon_whatsapp.channel_messages set updated_at = now() - interval '1 hour'
  where idempotency_key in ('cc-key-stuck1', 'cc-key-00001');
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_message_reconcile(900) >= 1, 'reconciled');
reset role;
select pg_temp.ensure((select state from koinon_whatsapp.channel_messages
  where idempotency_key = 'cc-key-stuck1') = 'delivery_unknown', 'stuck becomes unknown');
select pg_temp.ensure((select state from koinon_whatsapp.channel_messages
  where idempotency_key = 'cc-key-00001') = 'delivered', 'delivered is preserved');
select pg_temp.ensure(exists (select 1 from koinon_whatsapp.channel_activity
  where kind = 'reconciled'), 'reconciliation is on the timeline');

-- 6. Least privilege.
set local role koinon_whatsapp_gateway;
select pg_temp.expect_error($q$select * from koinon_whatsapp.mock_instances$q$,
  'permission denied');
select pg_temp.expect_error($q$select * from koinon_whatsapp.channel_activity$q$,
  'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.mock_assert('s23-cc-mock-one')$q$,
  'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.activity_add(
  '11111111-1111-4111-8111-111111111111', gen_random_uuid(), 'channel_created', null, null)$q$,
  'permission denied');
reset role;
set local role authenticated;
select pg_temp.expect_error($q$select koinon_whatsapp.channel_list(
  '11111111-1111-4111-8111-111111111111')$q$, 'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.mock_create('s23-cc-mock-one')$q$,
  'permission denied');
reset role;

-- 7. A suspended organization sees and changes nothing.
update public.organizations set status = 'suspended'
  where id = '11111111-1111-4111-8111-111111111111';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(jsonb_array_length(koinon_whatsapp.channel_list(
  '11111111-1111-4111-8111-111111111111')) = 0, 'suspended tenant lists nothing');
select pg_temp.ensure(koinon_whatsapp.channel_summary(
  (select value::uuid from cc where name = 'mock'), '11111111-1111-4111-8111-111111111111')
  is null, 'suspended tenant has no summary');
select pg_temp.ensure(koinon_whatsapp.channel_recipient_options(
  '11111111-1111-4111-8111-111111111111', 'comunicados', null, 50) = '[]'::jsonb,
  'suspended tenant has no recipients');
select pg_temp.ensure((koinon_whatsapp.channel_recipient(
  '11111111-1111-4111-8111-111111111111', 'e1000000-0000-4000-8000-000000000001',
  'comunicados') ->> 'reason') = 'nao_permitido', 'suspended tenant cannot send');
reset role;
rollback;
