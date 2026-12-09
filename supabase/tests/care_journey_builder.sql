-- Journey Builder checks in one rolled-back transaction over the synthetic E2E
-- seed (manager A manages both tenants; manager B only the second one).
begin;
select set_config('jb.manager_a', :'manager_a', false);
select set_config('jb.manager_b', :'manager_b', false);
select set_config('jb.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('jb.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
-- Passes only when the statement fails with a message containing p_message.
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
grant execute on function pg_temp.become(text), pg_temp.expect_error(text, text) to authenticated;

set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  org_two constant uuid := '22222222-2222-4222-8222-222222222222';
  person_one constant uuid := '41111111-1111-4111-8111-111111111111';
  person_two constant uuid := '42222222-2222-4222-8222-222222222222';
  step_a constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  step_b constant uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  steps jsonb := jsonb_build_array(
    jsonb_build_object('id', step_a, 'title', 'Primeiro contato', 'dueDays', 2, 'createTask', true),
    jsonb_build_object('id', step_b, 'title', 'Convite', 'dueDays', null, 'createTask', false));
  def uuid; def_two uuid; copy uuid; v1 uuid; v2 uuid; journey uuid; legacy uuid;
begin
  perform pg_temp.become('manager_a');
  def := public.save_care_journey_definition(org_one, null, 'Visitantes', 'Acolhimento', steps);
  perform pg_temp.expect_error(format(
    'select public.save_care_journey_definition(%L, null, %L, %L, %L::jsonb)', org_one, 'X', '',
    '[{"id":"aaaaaaaa-0000-4000-8000-000000000001","title":"T","sql":"drop"}]'),
    'invalid journey step');
  perform pg_temp.expect_error(format(
    'select public.save_care_journey_definition(%L, %L, %L, %L, %L::jsonb, 9)', org_one, def,
    'Outra', '', steps), 'journey draft changed');
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_one, person_one, def),
    'published journey not found');

  v1 := public.publish_care_journey(org_one, def, 1);
  if public.publish_care_journey(org_one, def, 1) <> v1 then
    raise exception 'publishing the same draft created a second version';
  end if;
  perform pg_temp.expect_error(format(
    'update public.care_journey_versions set snapshot = %L where id = %L', '{}', v1),
    'permission denied');

  journey := public.enroll_care_journey(org_one, person_one, v1);
  if public.enroll_care_journey(org_one, person_one, v1) <> journey then
    raise exception 'repeated entry duplicated the journey';
  end if;
  if (select count(*) from public.care_tasks where journey_id = journey) <> 1
     or (select due_date from public.journeys where id = journey)
        <> (now() at time zone 'America/Sao_Paulo')::date + 2 then
    raise exception 'first step did not create exactly one task with its deadline';
  end if;
  -- The legacy journey of the same person is untouched and still unique.
  select id into strict legacy from public.journeys
  where person_id = person_one and definition_version_id is null and stage = 'contato-pendente';
  if public.start_care_journey(person_one, org_one) <> legacy then
    raise exception 'legacy start duplicated the journey';
  end if;
  perform pg_temp.expect_error(format(
    'select public.move_care_journey(%L, %L, %L)', journey, org_one, 'integracao'),
    'journey not found');

  -- A new version never changes a journey in progress.
  perform public.save_care_journey_definition(org_one, def, 'Visitantes 2', '', jsonb_build_array(
    jsonb_build_object('id', step_b, 'title', 'Somente convite')), 1);
  v2 := public.publish_care_journey(org_one, def, 2);
  if v2 = v1 or (select definition_version_id from public.journeys where id = journey) <> v1
     or (select snapshot ->> 'name' from public.care_journey_versions where id = v1) <> 'Visitantes' then
    raise exception 'publishing changed history';
  end if;
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_one,
    '41111111-1111-4111-8111-111111111112', v1), 'published journey not found');

  copy := public.duplicate_care_journey(org_one, def);
  if (select current_version_id from public.care_journey_definitions where id = copy) is not null then
    raise exception 'a copy must start as a draft';
  end if;
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_one, person_one,
    public.publish_care_journey(org_one, copy, 1)), 'person already has an open journey');

  perform public.complete_care_journey_step(org_one, journey, step_a);
  perform pg_temp.expect_error(format(
    'select public.complete_care_journey_step(%L, %L, %L)', org_one, journey, step_a),
    'journey step changed');
  perform public.complete_care_journey_step(org_one, journey, step_b);
  if (select completed_at from public.journeys where id = journey) is null then
    raise exception 'journey did not complete';
  end if;
  -- After completion the person can enter again.
  journey := public.enroll_care_journey(org_one, person_one, v2);
  perform public.cancel_care_journey_instance(org_one, journey);

  perform public.set_care_journey_archived(org_one, def, true);
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_one, person_one, v2),
    'published journey not found');
  if (select count(*) from public.care_journey_definition_audit_log where definition_id = def) < 5 then
    raise exception 'definition audit is incomplete';
  end if;

  -- Tenant isolation and ID manipulation.
  perform pg_temp.become('manager_b');
  if exists (select 1 from public.care_journey_definitions where organization_id = org_one)
     or exists (select 1 from public.care_journey_versions where organization_id = org_one)
     or exists (select 1 from public.care_journey_definition_audit_log where organization_id = org_one)
     or exists (select 1 from public.journeys where organization_id = org_one) then
    raise exception 'manager B can read tenant one';
  end if;
  perform pg_temp.expect_error(format(
    'select public.publish_care_journey(%L, %L, 2)', org_one, def), 'manager required');
  perform pg_temp.expect_error(format(
    'select public.publish_care_journey(%L, %L, 2)', org_two, def), 'definition not found');
  perform pg_temp.expect_error(format(
    'select public.duplicate_care_journey(%L, %L)', org_two, def), 'definition not found');
  perform pg_temp.expect_error(format(
    'select public.set_care_journey_archived(%L, %L, false)', org_two, def), 'definition not found');
  perform pg_temp.expect_error(format(
    'select public.save_care_journey_definition(%L, %L, %L, %L, %L::jsonb, 2)', org_two, def,
    'Tomada', '', '[]'), 'definition not found');
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_two, person_two, v2),
    'published journey not found');
  perform pg_temp.expect_error(format(
    'select public.cancel_care_journey_instance(%L, %L)', org_two, journey), 'open journey not found');
  def_two := public.save_care_journey_definition(org_two, null, 'Batismo', '', steps);
  v1 := public.publish_care_journey(org_two, def_two, 1);
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L)', org_two, person_one, v1), 'active person required');
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey(%L, %L, %L, %L)', org_two, person_two, v1,
    current_setting('jb.collaborator')), 'active organization assignee required');

  perform pg_temp.become('collaborator');
  if exists (select 1 from public.care_journey_definitions) then
    raise exception 'collaborator can read journey definitions';
  end if;
  perform pg_temp.expect_error(format(
    'select public.save_care_journey_definition(%L, null, %L, %L, %L::jsonb)', org_one, 'X', '', '[]'),
    'manager required');

  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  perform pg_temp.expect_error(format(
    'select public.duplicate_care_journey(%L, %L)', org_one, def), 'manager required');
end$$;

reset role;
do $$
begin
  if has_function_privilege('anon',
       'public.enroll_care_journey(uuid,uuid,uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated',
       'koinon_private.open_journey_step(uuid,jsonb)', 'EXECUTE') then
    raise exception 'journey functions are over-exposed';
  end if;
  -- Immutability holds even for the table owner.
  perform pg_temp.expect_error(
    'update public.care_journey_versions set content_hash = ''x''', 'immutable');
end$$;
rollback;
