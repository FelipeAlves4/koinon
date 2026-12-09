-- Signup link checks in one rolled-back transaction over the synthetic E2E seed
-- (manager A manages both tenants; manager B only the second one).
begin;
grant koinon_forms_gateway to current_user;
select set_config('sl.manager_a', :'manager_a', false);
select set_config('sl.manager_b', :'manager_b', false);
select set_config('sl.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('sl.' || p_user), 'role', 'authenticated',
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
grant execute on all functions in schema pg_temp to authenticated, anon, koinon_forms_gateway;

create temp table sl (name text primary key, value text);
grant all on sl to authenticated, koinon_forms_gateway;

-- 1. Manager setup: definition, link, publication, authorization.
set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  org_two constant uuid := '22222222-2222-4222-8222-222222222222';
  steps jsonb := '[{"id":"bbbbbbbb-0000-4000-8000-000000000001","title":"Ligar para visitante","dueDays":2,"createTask":true}]';
  def uuid; other uuid; def_two uuid; link uuid; copy uuid; config jsonb; me uuid;
begin
  perform pg_temp.become('manager_a');
  select user_id into me from public.list_signup_assignees(org_one) where role = 'gestor' limit 1;
  def := public.save_care_journey_definition(org_one, null, 'Acolhimento formulário', '', steps);
  perform public.publish_care_journey(org_one, def, 1);
  other := public.save_care_journey_definition(org_one, null, 'Outra formulário', '', steps);
  perform public.publish_care_journey(org_one, other, 1);
  def_two := public.save_care_journey_definition(org_two, null, 'Beta', '', steps);
  config := jsonb_build_object(
    'title', 'Seja bem-vindo', 'icon', '👋', 'color', 'verde', 'welcome', 'Olá', 'thanks', 'Obrigado',
    'congregationId', '31111111-1111-4111-8111-111111111111', 'assigneeId', me, 'origin', 'culto',
    'defaultMode', 'quick', 'allowModeSwitch', true,
    'fields', jsonb_build_object('whatsapp', 'required', 'phone', 'optional', 'email', 'optional',
      'firstVisit', 'optional', 'wantsContact', 'optional'),
    'journeyMode', 'auto', 'journeys', jsonb_build_array(jsonb_build_object(
      'key', 'cccccccc-0000-4000-8000-000000000001', 'definitionId', def, 'title', 'Quero ser acompanhado')));

  -- Tampered identifiers from another tenant are refused.
  perform pg_temp.expect_error(format('select public.save_signup_link(%L, null, %L::jsonb)',
    org_one, jsonb_set(config, '{congregationId}', '"32222222-2222-4222-8222-222222222222"')),
    'active congregation required');
  perform pg_temp.expect_error(format('select public.save_signup_link(%L, null, %L::jsonb)',
    org_one, jsonb_set(config, '{journeys,0,definitionId}', to_jsonb(def_two))),
    'journey definition not found');
  perform pg_temp.expect_error(format('select public.save_signup_link(%L, null, %L::jsonb)',
    org_one, config || '{"organizationId":"x"}'), 'invalid signup link');

  link := public.save_signup_link(org_one, null, config);
  perform pg_temp.expect_error(format('select public.publish_signup_link(%L, %L, 9)', org_one, link),
    'signup link changed');
  perform pg_temp.ensure(public.publish_signup_link(org_one, link, 1) = 1, 'first publication');
  perform pg_temp.ensure(public.publish_signup_link(org_one, link, 1) = 1, 'republication is stable');
  copy := public.duplicate_signup_link(org_one, link);
  perform pg_temp.ensure((select a.slug <> b.slug and not b.active from public.signup_links a,
    public.signup_links b where a.id = link and b.id = copy), 'copy is an inactive new address');
  perform public.set_signup_link_state(org_one, copy, 'archive');

  insert into sl values ('link', link::text), ('def', def::text), ('other', other::text),
    ('config', config::text), ('me', me::text),
    ('slug', (select slug from public.signup_links where id = link));

  perform pg_temp.expect_error(format(
    'update public.signup_links set submission_count = 9 where id = %L', link), 'permission denied');
  perform pg_temp.expect_error(
    'select koinon_forms.get_public_link(''x'')', 'permission denied');

  perform pg_temp.become('manager_b');
  perform pg_temp.ensure((select count(*) from public.signup_links) = 0, 'tenant isolation');
  perform pg_temp.expect_error(format('select public.set_signup_link_state(%L, %L, %L)',
    org_one, link, 'unpublish'), 'active organization manager required');
  perform pg_temp.expect_error(format('select public.set_signup_link_state(%L, %L, %L)',
    org_two, link, 'unpublish'), 'signup link not found');
  perform pg_temp.become('collaborator');
  perform pg_temp.ensure((select count(*) from public.signup_links) = 0, 'collaborator reads nothing');
  perform pg_temp.expect_error(format('select public.list_signup_assignees(%L)', org_one),
    'active organization manager required');
end$$;

reset role;
set local role anon;
select pg_temp.expect_error('select * from public.signup_links', 'permission denied');
select pg_temp.expect_error('select koinon_forms.get_public_link(''x'')', 'permission denied');
reset role;

-- 2. Public gateway: two functions, no tables.
set local role koinon_forms_gateway;
do $$
declare
  slug text := (select value from sl where name = 'slug');
  page jsonb;
  key uuid := gen_random_uuid();
  ok jsonb := '{"name":"Maria Sintética","whatsapp":"+5511900000001","wantsContact":true}';
begin
  perform pg_temp.expect_error('select * from public.signup_links', 'permission denied');
  perform pg_temp.expect_error('select * from public.people', 'permission denied');
  page := koinon_forms.get_public_link(slug);
  perform pg_temp.ensure(page ->> 'churchName' = 'Comunidade Alfa Sintética', 'public identity');
  perform pg_temp.ensure(page::text !~ 'definitionId|assigneeId|congregationId|11111111-1111',
    'no internal identifier on the public page');
  perform pg_temp.ensure(koinon_forms.get_public_link('AAAAAAAAAAAAAAAAAAAAAA') is null, 'unknown slug');

  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    '{"name":"M","whatsapp":"+5511900000001"}') = 'invalid', 'short name');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    ok || '{"email":"a@b.invalid"}') = 'invalid', 'field outside the mode');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    ok || '{"organization_id":"22222222-2222-4222-8222-222222222222"}') = 'invalid', 'tenant injection');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    ok || '{"journey":"cccccccc-0000-4000-8000-000000000001"}') = 'invalid', 'journey not selectable');
  perform pg_temp.ensure(koinon_forms.submit(slug, 7, gen_random_uuid(), 'quick', ok) = 'outdated',
    'stale version');

  perform pg_temp.ensure(koinon_forms.submit(slug, 1, key, 'quick', ok) = 'accepted', 'valid');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, key, 'quick', ok) = 'accepted', 'replay');
  -- Same person again, without consent; then another name on the same phone.
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    ok - 'wantsContact') = 'accepted', 'identified person');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    '{"name":"Outra Pessoa","whatsapp":"+5511900000001","wantsContact":true}') = 'accepted',
    'ambiguous answers like a success');
  perform pg_temp.ensure(koinon_forms.submit(slug, 1, gen_random_uuid(), 'quick',
    '{"name":"Sem Consentimento","whatsapp":"+5511900000002"}') = 'accepted', 'no consent');
end$$;
reset role;

do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  system constant uuid := 'f0000000-0000-4000-8000-0000000000f1';
  maria uuid;
begin
  select id into strict maria from public.people
  where organization_id = org_one and phone = '+5511900000001';
  perform pg_temp.ensure((select name = 'Maria Sintética' and status = 'visitante'
    from public.people where id = maria), 'not overwritten');
  perform pg_temp.ensure((select count(*) = 1 from public.journeys where person_id = maria
    and created_by = system), 'one journey');
  perform pg_temp.ensure((select count(*) = 1 from public.care_tasks where person_id = maria
    and created_by = system and assigned_user_id = (select value from sl where name = 'me')::uuid),
    'one task for the responsible');
  perform pg_temp.ensure((select allowed from public.communication_preferences
    where person_id = maria and purpose = 'acolhimento'), 'explicit consent');
  perform pg_temp.ensure(not exists (select 1 from public.communication_preferences c
    join public.people p on p.id = c.person_id where p.phone = '+5511900000002'), 'no presumed consent');
  perform pg_temp.ensure((select submission_count = 4 from public.signup_links
    where id = (select value from sl where name = 'link')::uuid), 'counter ignores replays');
  perform pg_temp.ensure((select count(*) = 1 from public.signup_submissions
    where review_reason = 'ambiguous_match' and person_id is null and contact is not null), 'review');
  perform pg_temp.ensure((select count(*) = 3 from public.signup_submissions
    where organization_id = org_one and status = 'accepted' and contact is null), 'no copy of PII');
  perform pg_temp.ensure(not exists (select 1 from public.people
    where organization_id = '22222222-2222-4222-8222-222222222222' and phone like '+55119000000%'),
    'nothing in the other tenant');
  perform pg_temp.ensure(not exists (select 1 from koinon_private.identity_links
    where identity_id = system), 'system actor cannot sign in');
end$$;

-- 2b. Name and contact of an existing record never start a journey.
insert into public.people (organization_id, congregation_id, name, status, phone)
values ('11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111',
  'Já Cadastrada', 'membro', '+5511900000009');
set local role koinon_forms_gateway;
select pg_temp.ensure(koinon_forms.submit((select value from sl where name = 'slug'), 1,
  gen_random_uuid(), 'quick', '{"name":"Já Cadastrada","whatsapp":"+5511900000009"}') = 'accepted',
  'existing person');
reset role;
select pg_temp.ensure(not exists (select 1 from public.journeys j join public.people p
  on p.id = j.person_id where p.phone = '+5511900000009'), 'no journey for an existing record');
select pg_temp.ensure((select count(*) = 1 from public.signup_submissions
  where review_reason = 'journey_confirmation' and contact is not null), 'sent to review');

-- 3. Open journey kept; archived journey; inactive responsible; unpublished; abuse.
set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  link uuid := (select value from sl where name = 'link')::uuid;
  config jsonb := (select value from sl where name = 'config')::jsonb;
begin
  perform pg_temp.become('manager_a');
  config := jsonb_set(config, '{journeys,0,definitionId}',
    to_jsonb((select value from sl where name = 'other')));
  perform public.save_signup_link(org_one, link, config, 1);
  perform pg_temp.ensure(public.publish_signup_link(org_one, link, 2) = 2, 'second version');
end$$;
reset role;
set local role koinon_forms_gateway;
select pg_temp.ensure(koinon_forms.submit((select value from sl where name = 'slug'), 2,
  gen_random_uuid(), 'quick', '{"name":"Maria Sintética","whatsapp":"+5511900000001"}') = 'accepted',
  'person with open journey');
reset role;
select pg_temp.ensure((select count(*) = 1 from public.signup_submissions where review_reason = 'open_journey'),
  'open journey is kept');

set local role authenticated;
select pg_temp.become('manager_a');
select public.set_care_journey_archived('11111111-1111-4111-8111-111111111111',
  (select value from sl where name = 'other')::uuid, true);
reset role;
set local role koinon_forms_gateway;
select pg_temp.ensure(koinon_forms.submit((select value from sl where name = 'slug'), 2,
  gen_random_uuid(), 'quick', '{"name":"Jornada Arquivada","whatsapp":"+5511900000003"}') = 'accepted',
  'archived journey');
reset role;
select pg_temp.ensure((select count(*) = 1 from public.signup_submissions
  where review_reason = 'journey_unavailable' and journey_id is null and person_id is not null),
  'archived journey goes to review');

set local role authenticated;
select pg_temp.become('manager_a');
select public.set_care_journey_archived('11111111-1111-4111-8111-111111111111',
  (select value from sl where name = 'other')::uuid, false);
reset role;
update public.organization_memberships set active = false
where organization_id = '11111111-1111-4111-8111-111111111111'
  and user_id = (select value from sl where name = 'me')::uuid;
set local role koinon_forms_gateway;
select pg_temp.ensure(koinon_forms.submit((select value from sl where name = 'slug'), 2,
  gen_random_uuid(), 'quick', '{"name":"Sem Responsável","whatsapp":"+5511900000004"}') = 'accepted',
  'inactive responsible');
reset role;
select pg_temp.ensure((select count(*) = 1 from public.signup_submissions
  where review_reason = 'assignee_inactive' and journey_id is null), 'no task for inactive member');
update public.organization_memberships set active = true
where organization_id = '11111111-1111-4111-8111-111111111111'
  and user_id = (select value from sl where name = 'me')::uuid;

set local role koinon_forms_gateway;
do $$
declare
  slug text := (select value from sl where name = 'slug');
  client constant text := repeat('a', 64);
  outcome text;
begin
  for i in 1..21 loop
    outcome := koinon_forms.submit(slug, 2, gen_random_uuid(), 'quick', '{"name":"x"}', client);
  end loop;
  perform pg_temp.ensure(outcome = 'rate_limited', 'per client limit');
end$$;
reset role;

set local role authenticated;
select pg_temp.become('manager_a');
select public.resolve_signup_review('11111111-1111-4111-8111-111111111111',
  (select id from public.signup_submissions where review_reason = 'ambiguous_match'));
select pg_temp.ensure((select contact is null from public.signup_submissions
  where review_reason = 'ambiguous_match'), 'contact erased on resolution');
select public.set_signup_link_state('11111111-1111-4111-8111-111111111111',
  (select value from sl where name = 'link')::uuid, 'unpublish');
reset role;
set local role koinon_forms_gateway;
select pg_temp.ensure(koinon_forms.get_public_link((select value from sl where name = 'slug')) is null,
  'unpublished page');
select pg_temp.ensure(koinon_forms.submit((select value from sl where name = 'slug'), 2,
  gen_random_uuid(), 'quick', '{"name":"Tarde Demais","whatsapp":"+5511900000009"}') = 'unavailable',
  'unpublished submission');
reset role;
rollback;
