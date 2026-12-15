\set ON_ERROR_STOP on
grant koinon_whatsapp_gateway to current_user;
begin;
insert into public.communication_preferences
  (organization_id,person_id,channel,purpose,allowed,recorded_at)
values
  ('11111111-1111-4111-8111-111111111111','e3000000-0000-4000-8000-000000000001','whatsapp','eventos',true,now()),
  ('11111111-1111-4111-8111-111111111111','e3000000-0000-4000-8000-000000000002','whatsapp','eventos',true,now())
on conflict (organization_id,person_id,channel,purpose)
do update set allowed=excluded.allowed,recorded_at=excluded.recorded_at;
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id,enabled,authorized_by,reason,valid_until)
values ('11111111-1111-4111-8111-111111111111',true,'CI synthetic operator',
  'Authenticated UI scheduling test only',now()+interval '1 day')
on conflict (organization_id) do update set enabled=true,valid_until=excluded.valid_until;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.channel_register(
  '11111111-1111-4111-8111-111111111111','evolution','ci-ui-scheduled-campaign') as channel_id \gset
select koinon_whatsapp.channel_set_state(:'channel_id',
  '11111111-1111-4111-8111-111111111111','connected',null);
select koinon_whatsapp.channel_set_phone(:'channel_id',
  '11111111-1111-4111-8111-111111111111','5511970000092');
reset role;
commit;
