\set ON_ERROR_STOP on
begin;
insert into public.people
  (id, organization_id, congregation_id, name, status, phone)
values
  ('d3000000-0000-4000-8000-000000000091',
   '11111111-1111-4111-8111-111111111111',
   '31111111-1111-4111-8111-111111111111',
   'Async campanha sintética CI', 'membro', '+5511970000091');
insert into public.communication_preferences
  (organization_id, person_id, channel, purpose, allowed, recorded_at)
values ('11111111-1111-4111-8111-111111111111',
        'd3000000-0000-4000-8000-000000000091', 'whatsapp', 'eventos', true, now());
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('11111111-1111-4111-8111-111111111111', true,
        'CI synthetic operator', 'Integrated async runtime proof', now() + interval '1 day')
on conflict (organization_id) do update
set enabled = excluded.enabled,
    authorized_by = excluded.authorized_by,
    reason = excluded.reason,
    valid_until = excluded.valid_until;
select coalesce(
  (select id from public.whatsapp_channels
   where organization_id = '11111111-1111-4111-8111-111111111111'
     and provider = 'evolution'
   limit 1),
  koinon_whatsapp.channel_register(
    '11111111-1111-4111-8111-111111111111', 'evolution', 'ci-async-campaign')
) as channel_id \gset
select koinon_whatsapp.channel_set_state(:'channel_id',
  '11111111-1111-4111-8111-111111111111', 'connected', null);
select koinon_whatsapp.channel_set_phone(:'channel_id',
  '11111111-1111-4111-8111-111111111111', '5511970000091');
select set_config('request.jwt.claims', json_build_object(
  'sub', :'manager_a', 'role', 'authenticated', 'iss',
  'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, false);
set local role authenticated;
select public.save_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111', null, 'CI runtime async synthetic', 'evolution',
  :'channel_id'::uuid,
  '{"kind":"livre","purpose":"eventos","body":"Mensagem sintética do teste assíncrono"}'::jsonb,
  '{"personIds":["d3000000-0000-4000-8000-000000000091"]}'::jsonb,
  now()+interval '6 minutes', 'UTC') as draft_id \gset
do $$ begin
  if exists (select 1 from public.communication_outbox where
    organization_id='11111111-1111-4111-8111-111111111111' and provider='evolution'
    and recipient_phone='5511970000091') then
    raise exception 'draft created an eligible outbox row';
  end if;
end $$;
select public.review_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111', :'draft_id'::uuid) as review \gset
select public.authorize_whatsapp_campaign_draft(
  '11111111-1111-4111-8111-111111111111', :'draft_id'::uuid,
  'e3000000-0000-4000-8000-000000000091', 1, true) as result \gset
select (:'result'::jsonb ->> 'campaignId') as campaign_id \gset
reset role;
commit;
\echo :campaign_id
