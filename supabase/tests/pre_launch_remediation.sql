-- Transactional behavior and authorization, over the disposable synthetic seed.
begin;
select set_config('rem.manager_a', :'manager_a', false);
select set_config('rem.manager_b', :'manager_b', false);
select set_config('rem.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('rem.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void
language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then
      raise exception 'unexpected error for %: %', p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;
grant execute on function pg_temp.become(text), pg_temp.expect_error(text,text) to authenticated;

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  beta constant uuid := '22222222-2222-4222-8222-222222222222';
  congregation constant uuid := '31111111-1111-4111-8111-111111111111';
  person constant uuid := '41111111-1111-4111-8111-111111111111';
  person_beta constant uuid := '42222222-2222-4222-8222-222222222222';
  request_one constant uuid := 'd1000000-0000-4000-8000-000000000001';
  request_two constant uuid := 'd1000000-0000-4000-8000-000000000002';
  steps jsonb := '[{"id":"d1000000-0000-4000-8000-000000000003","title":"Acolher","createTask":true}]';
  definition uuid; version uuid; journey uuid; first_person uuid;
  result jsonb;
begin
  perform pg_temp.become('manager_a');
  definition := public.save_care_journey_definition(alpha, null, 'Remediação sintética', '', steps);
  version := public.publish_care_journey(alpha, definition, 1);
  result := public.enroll_care_journey_result(alpha, person, version, request_one);
  journey := (result ->> 'id')::uuid;
  if result ->> 'outcome' <> 'created' then raise exception 'first entry was not created'; end if;
  result := public.enroll_care_journey_result(alpha, person, version, request_one);
  if result ->> 'outcome' <> 'idempotent_retry' or (result ->> 'id')::uuid <> journey
    then raise exception 'same request did not return idempotently'; end if;
  result := public.enroll_care_journey_result(alpha, person, version, request_two);
  if result ->> 'outcome' <> 'already_enrolled' or (result ->> 'id')::uuid <> journey
    then raise exception 'second request did not report existing journey'; end if;
  if (select count(*) from public.journeys where id = journey) <> 1
     or (select count(*) from public.care_tasks where journey_id = journey) <> 1
     or (select count(*) from public.care_journey_history where journey_id = journey and action = 'journey_started') <> 1
    then raise exception 'repeated entry duplicated persisted records'; end if;
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey_result(%L,%L,%L,%L)', beta, person_beta,
    version, request_one), 'published journey not found');

  result := public.save_person_checked(null, alpha, 'Contato Sintético Um', 'visitante',
    congregation, '+5511987654321', '  Shared@Example.invalid  ', false);
  if result ->> 'kind' <> 'saved' then raise exception 'first manual record was not saved'; end if;
  first_person := (result ->> 'id')::uuid;
  result := public.save_person_checked(null, alpha, 'Contato Sintético Dois', 'visitante',
    congregation, null, 'shared@example.invalid', false);
  if result ->> 'kind' <> 'duplicate' or (result ->> 'id')::uuid <> first_person
    then raise exception 'normalized email did not find a candidate'; end if;
  result := public.save_person_checked(null, alpha, 'Contato Sintético Dois', 'visitante',
    congregation, '+5511987654321', null, false);
  if result ->> 'kind' <> 'duplicate' or (result ->> 'id')::uuid <> first_person
    then raise exception 'phone did not find a candidate'; end if;
  result := public.save_person_checked(null, alpha, 'Contato Compartilhado', 'visitante',
    congregation, '+5511987654321', null, true);
  if result ->> 'kind' <> 'saved' or (result ->> 'id')::uuid = first_person
    then raise exception 'explicit shared contact was not allowed'; end if;
  result := public.save_person_checked(null, alpha, 'Sem Contato Um', 'visitante',
    congregation, null, null, false);
  if result ->> 'kind' <> 'saved' then raise exception 'contactless record blocked'; end if;
  result := public.save_person_checked(null, alpha, 'Sem Contato Dois', 'visitante',
    congregation, null, null, false);
  if result ->> 'kind' <> 'saved' then raise exception 'second contactless record blocked'; end if;
  perform public.set_person_archived(first_person, alpha, true);
  result := public.save_person_checked(null, alpha, 'Contato Arquivado', 'visitante',
    congregation, null, 'SHARED@example.invalid', false);
  if result ->> 'kind' <> 'duplicate' then raise exception 'archived contact was ignored'; end if;

  perform pg_temp.become('manager_b');
  result := public.save_person_checked(null, beta, 'Contato em outra igreja',
    'visitante', '32222222-2222-4222-8222-222222222222', null,
    'shared@example.invalid', false);
  if result ->> 'kind' <> 'saved' then raise exception 'contact leaked across organizations'; end if;
  perform pg_temp.expect_error(format(
    'select public.save_person_checked(null,%L,%L,%L,%L,%L,%L,false)',
    alpha, 'Sem acesso', 'visitante', congregation, null, 'shared@example.invalid'),
    'active organization manager required');
  perform pg_temp.expect_error(format(
    'select public.enroll_care_journey_result(%L,%L,%L,%L)', alpha, person,
    version, request_two), 'active organization manager required');
  perform pg_temp.become('collaborator');
  perform pg_temp.expect_error(format(
    'select public.save_person_checked(null,%L,%L,%L,%L,%L,%L,false)',
    alpha, 'Sem papel', 'visitante', congregation, null, 'shared@example.invalid'),
    'active organization manager required');
end$$;

reset role;
do $$
begin
  if has_function_privilege('anon', 'public.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean)', 'EXECUTE')
     or has_function_privilege('anon', 'public.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE')
    then raise exception 'remediation RPC exposed to anon'; end if;
end$$;
rollback;
