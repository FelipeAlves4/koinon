-- Per-step responsible and message permission, in one rolled-back transaction
-- over the synthetic E2E seed.
begin;
select set_config('jo.manager_a', :'manager_a', true);
select set_config('request.jwt.claims', json_build_object(
  'sub', :'manager_a', 'role', 'authenticated',
  'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  person_one constant uuid := '41111111-1111-4111-8111-111111111111';
  step_a constant uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  step_b constant uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  owner uuid;
  def uuid; v1 uuid; journey uuid; stored jsonb;
begin
  -- An active member of tenant one other than the manager who enters the person.
  select user_id into strict owner from public.list_signup_assignees(org_one)
  where user_id <> current_setting('jo.manager_a')::uuid
  order by user_id limit 1;

  def := public.save_care_journey_definition(org_one, null, 'Opções', '', jsonb_build_array(
    jsonb_build_object('id', step_a, 'title', 'Contato', 'allowMessages', false),
    jsonb_build_object('id', step_b, 'title', 'Visita', 'createTask', true,
                       'assigneeId', owner, 'allowMessages', true)));
  v1 := public.publish_care_journey(org_one, def, 1);
  select snapshot -> 'steps' into strict stored from public.care_journey_versions where id = v1;
  if stored -> 0 ? 'allowMessages' or stored -> 0 ? 'assigneeId'
     or not (stored -> 1 ->> 'allowMessages')::boolean then
    raise exception 'step options were not normalized';
  end if;

  journey := public.enroll_care_journey(org_one, person_one, v1);
  perform public.complete_care_journey_step(org_one, journey, step_a);
  if (select assigned_user_id from public.journeys where id = journey) <> owner
     or (select assigned_user_id from public.care_tasks where journey_id = journey) <> owner then
    raise exception 'the step responsible did not receive the journey and its task';
  end if;

  begin
    perform public.save_care_journey_definition(org_one, null, 'X', '', jsonb_build_array(
      jsonb_build_object('id', step_a, 'title', 'T', 'assigneeId', gen_random_uuid())));
    raise exception 'unknown responsible accepted';
  exception when others then
    if position('active organization assignee required' in sqlerrm) = 0 then raise; end if;
  end;
end$$;
rollback;
