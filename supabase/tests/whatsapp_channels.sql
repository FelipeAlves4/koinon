-- WhatsApp provider foundation checks in one rolled-back transaction over the synthetic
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

-- The runtime pilot is explicit and tenant scoped in CI just as it is in production.
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('22222222-2222-4222-8222-222222222222', true, 'isolated CI fixture',
        'Synthetic tenant authorization for provider isolation checks.', now() + interval '1 hour');

-- WhatsApp Foundation 01 (provider channels). Not executed locally: no Docker here; the CI
-- job auth-stack-smoke / isolated SQL is the first run.
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'mock', 's23-mock-one') is not null, 'register A');
select koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'evolution', 's23-evo-two');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', 's23-evo-not-pilot')$q$,
  'Evolution pilot is not authorized');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'mock', 's23-mock-one')$q$,
  'whatsapp_channels_provider_external_instance_id_key');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'mock', 's23-mock-dup')$q$,
  'whatsapp_channel_live_unique');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', '../bad')$q$, 'external_instance_id');
reset role;

-- Isolation: a manager reads only the tenants they manage; direct writes are denied.
set local role authenticated;
select pg_temp.become('manager_b');
select pg_temp.ensure((select count(*) from public.whatsapp_channels) = 1
  and (select provider from public.whatsapp_channels) = 'evolution', 'B sees only tenant two');
select pg_temp.expect_error($q$insert into public.whatsapp_channels
  (organization_id, provider, external_instance_id, simulated)
  values ('22222222-2222-4222-8222-222222222222', 'mock', 's23-hack-x', true)$q$,
  'permission denied');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'mock', 's23-hack-y')$q$, 'permission denied');
select pg_temp.become('collaborator');
select pg_temp.ensure((select count(*) from public.whatsapp_channels) = 0, 'collaborator none');
reset role;

-- Tenant is taken from the stored channel; foreign organization ids resolve to nothing.
create temp table ch as select external_instance_id as e, id from public.whatsapp_channels;
create temp table fc (name text primary key, value text);
grant select on ch to koinon_whatsapp_gateway;
grant all on fc to koinon_whatsapp_gateway;
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_get(
  (select id from ch where e = 's23-mock-one'),
  '22222222-2222-4222-8222-222222222222') is null, 'cross-tenant get is empty');
select pg_temp.ensure(not koinon_whatsapp.channel_set_state(
  (select id from ch where e = 's23-mock-one'),
  '22222222-2222-4222-8222-222222222222', 'connected', null), 'cross-tenant state denied');
select koinon_whatsapp.channel_set_state(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);

-- Idempotent begin, then result.
insert into fc values ('one', koinon_whatsapp.channel_message_begin(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'idem-key-0001', null)::text);
select pg_temp.ensure((select (value::jsonb ->> 'created')::boolean from fc where name = 'one'),
  'first begin creates');
select pg_temp.ensure(not (koinon_whatsapp.channel_message_begin(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'idem-key-0001', null) ->> 'created')::boolean,
  'same key creates nothing');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_message_begin(
  (select id from ch where e = 's23-mock-one'),
  '22222222-2222-4222-8222-222222222222', 'idem-key-0002', null)$q$, 'channel not found');
select koinon_whatsapp.channel_message_result(
  ((select value::jsonb ->> 'id' from fc where name = 'one'))::uuid,
  '11111111-1111-4111-8111-111111111111', 'accepted', 'mock.msg.1', null);

-- Events: dedup, order, tenant derived from the instance, unknown instance ignored.
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-mock-one', 'k-read',
  'message_status', now(), null, 'mock.msg.1', 'read', null) = 'processed', 'read applied');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-mock-one', 'k-read',
  'message_status', now(), null, 'mock.msg.1', 'read', null) = 'duplicate', 'duplicate event');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-mock-one', 'k-del',
  'message_status', now(), null, 'mock.msg.1', 'delivered', null) = 'stale', 'out of order');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-mock-one', 'k-fail',
  'message_status', now(), null, 'mock.msg.1', 'failed', 'x') = 'stale', 'late error ignored');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-nope', 'k-x',
  'connection_update', now(), 'connected', null, null, null) = 'unknown_instance', 'unknown');
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('evolution', 's23-mock-one', 'k-y',
  'connection_update', now(), 'failed', null, null, null) = 'unknown_instance',
  'provider mismatch cannot reach another tenant');
reset role;
select pg_temp.ensure((select state from koinon_whatsapp.channel_messages
  where external_message_id = 'mock.msg.1') = 'read', 'state stays read');
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_ingest_event('mock', 's23-mock-one', 'k-old',
  'connection_update', now() - interval '1 day', 'failed', null, null, null) = 'stale',
  'stale connection update');
reset role;

-- A suspended organization can no longer start messages.
update public.organizations set status = 'suspended'
  where id = '11111111-1111-4111-8111-111111111111';
set local role koinon_whatsapp_gateway;
select pg_temp.expect_error($q$select koinon_whatsapp.channel_message_begin(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'idem-key-0003', null)$q$, 'not active');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'evolution', 's23-susp-one')$q$, 'not active');
select pg_temp.ensure(koinon_whatsapp.channel_get(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111') is null, 'suspended tenant channel hidden');
reset role;

-- A failed channel frees the slot; stuck messages are reconciled, never resent.
update public.organizations set status = 'active' where id = '11111111-1111-4111-8111-111111111111';
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.channel_set_state((select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'failed', 'provider_unavailable');
insert into fc values ('replacement', koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111', 'mock', 's23-mock-three')::text);
select pg_temp.ensure((select value from fc where name = 'replacement') is not null,
  'failed channel can be replaced');
select pg_temp.expect_error($q$select koinon_whatsapp.channel_message_reconcile(5)$q$, 'window');
select pg_temp.ensure(koinon_whatsapp.channel_message_begin(
  (select id from ch where e = 's23-mock-one'),
  '11111111-1111-4111-8111-111111111111', 'idem-key-0009', null) ->> 'error' =
  'channel_not_connected', 'disconnected channel cannot begin send');
select koinon_whatsapp.channel_set_state(
  (select value::uuid from fc where name = 'replacement'),
  '11111111-1111-4111-8111-111111111111', 'connected', null);
select koinon_whatsapp.channel_message_begin(
  (select value::uuid from fc where name = 'replacement'),
  '11111111-1111-4111-8111-111111111111', 'idem-key-0009', null);
reset role;
update koinon_whatsapp.channel_messages set updated_at = now() - interval '1 hour'
  where idempotency_key = 'idem-key-0009';
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_message_reconcile(900) >= 1, 'reconciled');
reset role;
select pg_temp.ensure((select state from koinon_whatsapp.channel_messages
  where idempotency_key = 'idem-key-0009') = 'delivery_unknown', 'stuck becomes unknown');
rollback;
