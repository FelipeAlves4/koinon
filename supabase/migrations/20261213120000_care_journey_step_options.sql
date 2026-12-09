-- Per-step options of configurable journeys: default responsible and permission
-- for messages. Additive: both keys are optional and absent from 06B drafts and
-- versions. A journey sends nothing; sending stays in Communication, which checks
-- consent per channel and purpose. No engine, queue or scheduler is added.

create or replace function koinon_private.normalize_journey_steps(p_steps jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  step jsonb;
  item jsonb;
  result jsonb := '[]'::jsonb;
  ids text[] := '{}';
  v_id uuid;
begin
  if p_steps is null or jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 20 then
    raise exception 'invalid journey steps';
  end if;
  for step in select value from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(step) <> 'object'
       or (step - array['id','title','instructions','dueDays','createTask',
                        'assigneeId','allowMessages']) <> '{}'::jsonb
       or coalesce(jsonb_typeof(step -> 'title'), '') <> 'string'
       or char_length(trim(step ->> 'title')) not between 1 and 120
       or coalesce(jsonb_typeof(step -> 'instructions'), 'string') <> 'string'
       or char_length(coalesce(step ->> 'instructions', '')) > 600
       or coalesce(jsonb_typeof(step -> 'createTask'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(step -> 'allowMessages'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(step -> 'assigneeId'), 'null') not in ('null', 'string')
       or coalesce(jsonb_typeof(step -> 'dueDays'), 'null') not in ('null', 'number')
       or (jsonb_typeof(step -> 'dueDays') = 'number'
           and (step ->> 'dueDays' !~ '^[0-9]{1,3}$' or (step ->> 'dueDays')::integer > 365)) then
      raise exception 'invalid journey step';
    end if;
    v_id := (step ->> 'id')::uuid;
    if v_id is null or v_id::text = any (ids) then
      raise exception 'invalid journey step';
    end if;
    ids := ids || v_id::text;
    item := jsonb_build_object(
      'id', v_id,
      'title', trim(step ->> 'title'),
      'instructions', trim(coalesce(step ->> 'instructions', '')),
      'dueDays', (step ->> 'dueDays')::integer,
      'createTask', coalesce((step ->> 'createTask')::boolean, false));
    if step ->> 'assigneeId' is not null then
      item := item || jsonb_build_object('assigneeId', (step ->> 'assigneeId')::uuid);
    end if;
    if (step ->> 'allowMessages')::boolean then
      item := item || '{"allowMessages": true}'::jsonb;
    end if;
    result := result || jsonb_build_array(item);
  end loop;
  return result;
end$$;

-- A draft only accepts members of its own organization. Inactive members are
-- tolerated here, so a journey can still be duplicated and corrected.
create function koinon_private.check_journey_draft_assignees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.draft_steps) s
    where s.value ->> 'assigneeId' is not null and not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = new.organization_id
        and m.user_id = (s.value ->> 'assigneeId')::uuid)) then
    raise exception 'active organization assignee required';
  end if;
  return new;
end$$;
create trigger care_journey_draft_assignees
  before insert or update of draft_steps on public.care_journey_definitions
  for each row execute function koinon_private.check_journey_draft_assignees();

-- Publication requires every default responsible to be active.
create function koinon_private.check_journey_version_assignees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_care_assignee(new.organization_id, (s.value ->> 'assigneeId')::uuid)
  from jsonb_array_elements(new.snapshot -> 'steps') s;
  return new;
end$$;
create trigger care_journey_version_assignees
  before insert on public.care_journey_versions
  for each row execute function koinon_private.check_journey_version_assignees();

-- Entering a step hands the journey to its default responsible, when that member
-- is still active; otherwise whoever already follows the person keeps it.
create or replace function koinon_private.open_journey_step(p_journey_id uuid, p_step jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.journeys%rowtype;
  v_due date;
  v_assignee uuid;
  v_step_assignee uuid;
begin
  v_due := (now() at time zone 'America/Sao_Paulo')::date + (p_step ->> 'dueDays')::integer;
  update public.journeys
  set current_step_id = (p_step ->> 'id')::uuid, due_date = v_due, updated_at = now()
  where id = p_journey_id
  returning * into j;
  select user_id into v_step_assignee from public.organization_memberships
  where organization_id = j.organization_id
    and user_id = (p_step ->> 'assigneeId')::uuid and active;
  if v_step_assignee is not null and v_step_assignee is distinct from j.assigned_user_id then
    update public.journeys set assigned_user_id = v_step_assignee where id = j.id
    returning * into j;
    insert into public.care_journey_history
      (organization_id, journey_id, person_id, actor_user_id, action, details,
       definition_version_id, step_id)
    values (j.organization_id, j.id, j.person_id, koinon_private.current_identity_id(),
            'responsible_changed', jsonb_build_object('assigned_user_id', v_step_assignee),
            j.definition_version_id, j.current_step_id);
  end if;
  if (p_step ->> 'createTask')::boolean then
    select user_id into v_assignee from public.organization_memberships
    where organization_id = j.organization_id and user_id = j.assigned_user_id and active;
    perform koinon_private.save_care_task(null, j.organization_id, j.person_id, j.id,
      p_step ->> 'title', 'media', v_due,
      coalesce(v_assignee, koinon_private.current_identity_id()));
  end if;
end$$;

revoke all on function
  koinon_private.check_journey_draft_assignees(),
  koinon_private.check_journey_version_assignees()
  from public, anon, authenticated;
