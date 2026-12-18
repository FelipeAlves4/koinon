-- Disposable CI only: commit an overdue weekly routine so pg_cron, not this script,
-- creates its campaign and outbox row. The provider is the local Evolution stub.
\set ON_ERROR_STOP on
begin;
select channel_id from public.whatsapp_campaigns where id=:'campaign_id'::uuid \gset
select set_config('request.jwt.claims', json_build_object(
  'sub', :'manager_a', 'role', 'authenticated', 'iss',
  'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
set local role authenticated;
select public.save_communication_template(null,
  '11111111-1111-4111-8111-111111111111'::uuid,
  'Versículo semanal sintético CI', 'boas-vindas',
  'SALMO23-WEEKLY-CI-PROOF Salmo 23:1', true) as template_id \gset
select public.save_weekly_flow_automation(null,
  '11111111-1111-4111-8111-111111111111'::uuid,
  'Versículo semanal sintético CI', :'template_id'::uuid, 'eventos',
  0::smallint, '09:00'::time,
  array['d3000000-0000-4000-8000-000000000091'::uuid], :'channel_id'::uuid, true)
  as automation_id \gset
reset role;
update public.communication_automations set next_run_at=now()-interval '1 minute'
  where id=:'automation_id'::uuid;
commit;
\echo :automation_id
