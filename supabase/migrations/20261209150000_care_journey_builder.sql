-- Product Evolution 06B (ADR 0014): configurable Care journeys. Additive: legacy
-- journeys keep definition_version_id null and their fixed stages. Care stays the
-- only owner of follow-up instances; no engine, queue or scheduler is added.
-- Lock impact: public.journeys takes ACCESS EXCLUSIVE for the column, constraint
-- and index changes. Apply only in an isolated stack until rollout review.

create table public.care_journey_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  draft_steps jsonb not null default '[]'::jsonb,
  revision integer not null default 1,
  current_version_id uuid,
  archived_at timestamptz,
  created_by uuid not null references koinon_private.identities(id),
  updated_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.care_journey_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  definition_id uuid not null,
  version_number integer not null check (version_number > 0),
  snapshot jsonb not null,
  content_hash text not null,
  published_by uuid not null references koinon_private.identities(id),
  published_at timestamptz not null default now(),
  unique (organization_id, definition_id, id),
  unique (organization_id, definition_id, version_number),
  foreign key (organization_id, definition_id)
    references public.care_journey_definitions(organization_id, id)
);

alter table public.care_journey_definitions
  add constraint care_journey_definitions_current_version_fk
  foreign key (organization_id, id, current_version_id)
  references public.care_journey_versions(organization_id, definition_id, id);

create table public.care_journey_definition_audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  definition_id uuid not null,
  actor_user_id uuid not null references koinon_private.identities(id),
  action text not null check (action in
    ('definition_created','draft_saved','version_published','definition_duplicated',
     'definition_archived','definition_restored')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (organization_id, definition_id)
    references public.care_journey_definitions(organization_id, id)
);

-- Instances stay in public.journeys. One legacy journey per person is preserved,
-- plus at most one open configurable journey per person.
alter table public.journeys
  add column definition_id uuid,
  add column definition_version_id uuid,
  add column current_step_id uuid,
  add column completed_at timestamptz,
  add column cancelled_at timestamptz;
alter table public.journeys alter column stage drop not null;
alter table public.journeys
  add constraint journeys_version_fk
    foreign key (organization_id, definition_id, definition_version_id)
    references public.care_journey_versions(organization_id, definition_id, id),
  add constraint journeys_kind_check check (
    (definition_version_id is null and definition_id is null and current_step_id is null
      and completed_at is null and cancelled_at is null and stage is not null)
    or (definition_version_id is not null and definition_id is not null
      and current_step_id is not null and stage is null));
alter table public.journeys drop constraint journeys_organization_id_person_id_key;
create unique index journeys_one_legacy_per_person
  on public.journeys (organization_id, person_id) where definition_version_id is null;
create unique index journeys_one_open_version_per_person
  on public.journeys (organization_id, person_id)
  where definition_version_id is not null and completed_at is null and cancelled_at is null;
create index journeys_definition_idx
  on public.journeys (organization_id, definition_id) where definition_id is not null;

alter table public.care_journey_history
  add column definition_version_id uuid,
  add column step_id uuid;
alter table public.care_journey_history drop constraint care_journey_history_action_check;
alter table public.care_journey_history add constraint care_journey_history_action_check
  check (action in ('journey_started','stage_changed','responsible_changed','due_date_changed',
                    'step_completed','journey_completed','journey_cancelled'));

alter table public.care_journey_definitions enable row level security;
alter table public.care_journey_versions enable row level security;
alter table public.care_journey_definition_audit_log enable row level security;
revoke all on public.care_journey_definitions, public.care_journey_versions,
  public.care_journey_definition_audit_log from public, anon, authenticated;
grant select on public.care_journey_definitions, public.care_journey_versions,
  public.care_journey_definition_audit_log to authenticated;
create policy care_journey_definition_manager_read on public.care_journey_definitions
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy care_journey_version_manager_read on public.care_journey_versions
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy care_journey_audit_manager_read on public.care_journey_definition_audit_log
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));

create function koinon_private.reject_version_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'published journey versions are immutable';
end$$;
create trigger care_journey_versions_immutable
  before update or delete on public.care_journey_versions
  for each row execute function koinon_private.reject_version_change();

create function koinon_private.reject_version_rebinding() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.definition_version_id is distinct from new.definition_version_id
     or old.definition_id is distinct from new.definition_id then
    raise exception 'a journey keeps the version it started with';
  end if;
  return new;
end$$;
create trigger journeys_version_binding
  before update on public.journeys
  for each row execute function koinon_private.reject_version_rebinding();

-- Typed allowlist: unknown keys never reach the stored draft or snapshot.
create function koinon_private.normalize_journey_steps(p_steps jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  step jsonb;
  result jsonb := '[]'::jsonb;
  ids text[] := '{}';
  v_id uuid;
begin
  if p_steps is null or jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 20 then
    raise exception 'invalid journey steps';
  end if;
  for step in select value from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(step) <> 'object'
       or (step - array['id','title','instructions','dueDays','createTask']) <> '{}'::jsonb
       or coalesce(jsonb_typeof(step -> 'title'), '') <> 'string'
       or char_length(trim(step ->> 'title')) not between 1 and 120
       or coalesce(jsonb_typeof(step -> 'instructions'), 'string') <> 'string'
       or char_length(coalesce(step ->> 'instructions', '')) > 600
       or coalesce(jsonb_typeof(step -> 'createTask'), 'boolean') <> 'boolean'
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
    result := result || jsonb_build_array(jsonb_build_object(
      'id', v_id,
      'title', trim(step ->> 'title'),
      'instructions', trim(coalesce(step ->> 'instructions', '')),
      'dueDays', (step ->> 'dueDays')::integer,
      'createTask', coalesce((step ->> 'createTask')::boolean, false)));
  end loop;
  return result;
end$$;

create function koinon_private.audit_journey_definition(
  p_organization_id uuid, p_definition_id uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.care_journey_definition_audit_log
    (organization_id, definition_id, actor_user_id, action, details)
  values (p_organization_id, p_definition_id, koinon_private.current_identity_id(),
          p_action, p_details);
$$;

create function koinon_private.save_care_journey_definition(
  p_organization_id uuid, p_definition_id uuid, p_name text, p_description text,
  p_steps jsonb, p_expected_revision integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_revision integer;
  v_steps jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_name is null or char_length(trim(p_name)) not between 1 and 120
     or char_length(coalesce(p_description, '')) > 600 then
    raise exception 'invalid journey definition';
  end if;
  v_steps := koinon_private.normalize_journey_steps(p_steps);
  if p_definition_id is null then
    insert into public.care_journey_definitions
      (organization_id, name, description, draft_steps, created_by, updated_by)
    values (p_organization_id, trim(p_name), trim(coalesce(p_description, '')), v_steps,
            koinon_private.current_identity_id(), koinon_private.current_identity_id())
    returning id into v_id;
    perform koinon_private.audit_journey_definition(p_organization_id, v_id, 'definition_created');
    return v_id;
  end if;
  select revision into v_revision from public.care_journey_definitions
  where id = p_definition_id and organization_id = p_organization_id and archived_at is null
  for update;
  if not found then raise exception 'journey definition not found'; end if;
  if v_revision is distinct from p_expected_revision then
    raise exception 'journey draft changed';
  end if;
  update public.care_journey_definitions
  set name = trim(p_name), description = trim(coalesce(p_description, '')), draft_steps = v_steps,
      revision = revision + 1, updated_by = koinon_private.current_identity_id(), updated_at = now()
  where id = p_definition_id;
  perform koinon_private.audit_journey_definition(p_organization_id, p_definition_id, 'draft_saved');
  return p_definition_id;
end$$;

create function koinon_private.publish_care_journey(
  p_organization_id uuid, p_definition_id uuid, p_expected_revision integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.care_journey_definitions%rowtype;
  v_snapshot jsonb;
  v_hash text;
  v_version uuid;
  v_number integer;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into d from public.care_journey_definitions
  where id = p_definition_id and organization_id = p_organization_id and archived_at is null
  for update;
  if not found then raise exception 'journey definition not found'; end if;
  if d.revision is distinct from p_expected_revision then
    raise exception 'journey draft changed';
  end if;
  if jsonb_array_length(d.draft_steps) = 0 then
    raise exception 'journey needs at least one step';
  end if;
  v_snapshot := jsonb_build_object('name', d.name, 'description', d.description,
                                   'steps', d.draft_steps);
  v_hash := encode(sha256(convert_to(v_snapshot::text, 'UTF8')), 'hex');
  -- Publishing the same content twice returns the existing version.
  select id into v_version from public.care_journey_versions
  where id = d.current_version_id and content_hash = v_hash;
  if found then return v_version; end if;
  select coalesce(max(version_number), 0) + 1 into v_number
  from public.care_journey_versions
  where organization_id = p_organization_id and definition_id = p_definition_id;
  insert into public.care_journey_versions
    (organization_id, definition_id, version_number, snapshot, content_hash, published_by)
  values (p_organization_id, p_definition_id, v_number, v_snapshot, v_hash,
          koinon_private.current_identity_id())
  returning id into v_version;
  update public.care_journey_definitions
  set current_version_id = v_version, updated_at = now(),
      updated_by = koinon_private.current_identity_id()
  where id = p_definition_id;
  perform koinon_private.audit_journey_definition(p_organization_id, p_definition_id,
    'version_published', jsonb_build_object('version', v_number));
  return v_version;
end$$;

create function koinon_private.duplicate_care_journey(p_organization_id uuid, p_definition_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  insert into public.care_journey_definitions
    (organization_id, name, description, draft_steps, created_by, updated_by)
  select organization_id, left(name, 111) || ' (cópia)', description, draft_steps,
         koinon_private.current_identity_id(), koinon_private.current_identity_id()
  from public.care_journey_definitions
  where id = p_definition_id and organization_id = p_organization_id
  returning id into v_id;
  if v_id is null then raise exception 'journey definition not found'; end if;
  perform koinon_private.audit_journey_definition(p_organization_id, v_id,
    'definition_duplicated', jsonb_build_object('source_definition_id', p_definition_id));
  return v_id;
end$$;

create function koinon_private.set_care_journey_archived(
  p_organization_id uuid, p_definition_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_archived is null then raise exception 'invalid journey definition'; end if;
  update public.care_journey_definitions
  set archived_at = case when p_archived then now() end, updated_at = now(),
      updated_by = koinon_private.current_identity_id()
  where id = p_definition_id and organization_id = p_organization_id;
  if not found then raise exception 'journey definition not found'; end if;
  perform koinon_private.audit_journey_definition(p_organization_id, p_definition_id,
    case when p_archived then 'definition_archived' else 'definition_restored' end);
end$$;

-- Internal: due date of the step the journey is entering, plus its optional task.
create function koinon_private.open_journey_step(p_journey_id uuid, p_step jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.journeys%rowtype;
  v_due date;
  v_assignee uuid;
begin
  v_due := (now() at time zone 'America/Sao_Paulo')::date + (p_step ->> 'dueDays')::integer;
  update public.journeys
  set current_step_id = (p_step ->> 'id')::uuid, due_date = v_due, updated_at = now()
  where id = p_journey_id
  returning * into j;
  if (p_step ->> 'createTask')::boolean then
    select user_id into v_assignee from public.organization_memberships
    where organization_id = j.organization_id and user_id = j.assigned_user_id and active;
    perform koinon_private.save_care_task(null, j.organization_id, j.person_id, j.id,
      p_step ->> 'title', 'media', v_due,
      coalesce(v_assignee, koinon_private.current_identity_id()));
  end if;
end$$;

-- Manual entry. p_version_id must be the version the operator saw as current.
create function koinon_private.enroll_care_journey(
  p_organization_id uuid, p_person_id uuid, p_version_id uuid, p_assigned_user_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v public.care_journey_versions%rowtype;
  v_step jsonb;
  v_journey uuid;
  v_open_definition uuid;
  v_assignee uuid;
begin
  perform koinon_private.assert_care_person(p_organization_id, p_person_id);
  v_assignee := coalesce(p_assigned_user_id, koinon_private.current_identity_id());
  perform koinon_private.assert_care_assignee(p_organization_id, v_assignee);
  select * into v from public.care_journey_versions
  where id = p_version_id and organization_id = p_organization_id;
  if not found then raise exception 'published journey not found'; end if;
  -- Share lock: publication and archiving wait until this entry commits.
  perform 1 from public.care_journey_definitions
  where id = v.definition_id and organization_id = p_organization_id
    and current_version_id = v.id and archived_at is null
  for share;
  if not found then raise exception 'published journey not found'; end if;
  v_step := v.snapshot -> 'steps' -> 0;
  insert into public.journeys
    (organization_id, person_id, assigned_user_id, stage, definition_id, definition_version_id,
     current_step_id, started_at, updated_at, created_by)
  values (p_organization_id, p_person_id, v_assignee, null, v.definition_id, v.id,
          (v_step ->> 'id')::uuid, now(), now(), koinon_private.current_identity_id())
  on conflict (organization_id, person_id)
    where definition_version_id is not null and completed_at is null and cancelled_at is null
    do nothing
  returning id into v_journey;
  if v_journey is null then
    select id, definition_id into v_journey, v_open_definition from public.journeys
    where organization_id = p_organization_id and person_id = p_person_id
      and definition_version_id is not null and completed_at is null and cancelled_at is null;
    -- A retry of the same entry is harmless; another open journey is a conflict.
    if v_open_definition = v.definition_id then return v_journey; end if;
    raise exception 'person already has an open journey';
  end if;
  perform koinon_private.open_journey_step(v_journey, v_step);
  insert into public.care_journey_history
    (organization_id, journey_id, person_id, actor_user_id, action, definition_version_id, step_id)
  values (p_organization_id, v_journey, p_person_id, koinon_private.current_identity_id(),
          'journey_started', v.id, (v_step ->> 'id')::uuid);
  return v_journey;
end$$;

-- p_step_id is the step the operator saw: a repeated or stale click cannot skip one.
create function koinon_private.complete_care_journey_step(
  p_organization_id uuid, p_journey_id uuid, p_step_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.journeys%rowtype;
  v_steps jsonb;
  v_index integer;
  v_next jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into j from public.journeys
  where id = p_journey_id and organization_id = p_organization_id
    and definition_version_id is not null and completed_at is null and cancelled_at is null
  for update;
  if not found then raise exception 'open journey not found'; end if;
  perform koinon_private.assert_care_person(p_organization_id, j.person_id);
  if j.current_step_id is distinct from p_step_id then raise exception 'journey step changed'; end if;
  select snapshot -> 'steps' into strict v_steps from public.care_journey_versions
  where id = j.definition_version_id;
  select s.ord::integer into strict v_index
  from jsonb_array_elements(v_steps) with ordinality as s(value, ord)
  where s.value ->> 'id' = j.current_step_id::text;
  v_next := v_steps -> v_index;
  insert into public.care_journey_history
    (organization_id, journey_id, person_id, actor_user_id, action, definition_version_id, step_id)
  values (p_organization_id, j.id, j.person_id, koinon_private.current_identity_id(),
          'step_completed', j.definition_version_id, j.current_step_id);
  if v_next is null then
    update public.journeys
    set completed_at = now(), due_date = null, updated_at = now(), last_interaction_at = now()
    where id = j.id;
    insert into public.care_journey_history
      (organization_id, journey_id, person_id, actor_user_id, action, definition_version_id, step_id)
    values (p_organization_id, j.id, j.person_id, koinon_private.current_identity_id(),
            'journey_completed', j.definition_version_id, j.current_step_id);
  else
    update public.journeys set last_interaction_at = now() where id = j.id;
    perform koinon_private.open_journey_step(j.id, v_next);
  end if;
end$$;

-- Existing tasks are left for the team to finish or cancel.
create function koinon_private.cancel_care_journey_instance(p_organization_id uuid, p_journey_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.journeys%rowtype;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  update public.journeys set cancelled_at = now(), due_date = null, updated_at = now()
  where id = p_journey_id and organization_id = p_organization_id
    and definition_version_id is not null and completed_at is null and cancelled_at is null
  returning * into j;
  if not found then raise exception 'open journey not found'; end if;
  insert into public.care_journey_history
    (organization_id, journey_id, person_id, actor_user_id, action, definition_version_id, step_id)
  values (p_organization_id, j.id, j.person_id, koinon_private.current_identity_id(),
          'journey_cancelled', j.definition_version_id, j.current_step_id);
end$$;

-- Legacy stage functions, now restricted to legacy rows.
create or replace function koinon_private.start_care_journey(
  p_person_id uuid, p_organization_id uuid, p_assigned_user_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_journey_id uuid; v_assignee uuid;
begin
  perform koinon_private.assert_care_person(p_organization_id, p_person_id);
  v_assignee := coalesce(p_assigned_user_id, koinon_private.current_identity_id());
  perform koinon_private.assert_care_assignee(p_organization_id, v_assignee);
  select id into v_journey_id from public.journeys
  where organization_id = p_organization_id and person_id = p_person_id
    and definition_version_id is null for update;
  if v_journey_id is not null then return v_journey_id; end if;
  insert into public.journeys
    (organization_id, person_id, assigned_user_id, stage, started_at, updated_at, created_by)
  values (p_organization_id, p_person_id, v_assignee, 'primeira-visita', now(), now(),
          koinon_private.current_identity_id())
  on conflict (organization_id, person_id) where definition_version_id is null do nothing
  returning id into v_journey_id;
  if v_journey_id is null then
    select id into strict v_journey_id from public.journeys
    where organization_id = p_organization_id and person_id = p_person_id
      and definition_version_id is null;
    return v_journey_id;
  end if;
  insert into public.care_journey_history
    (organization_id, journey_id, person_id, actor_user_id, action, to_stage)
  values (p_organization_id, v_journey_id, p_person_id, koinon_private.current_identity_id(),
          'journey_started', 'primeira-visita');
  return v_journey_id;
end$$;

create or replace function koinon_private.move_care_journey(
  p_journey_id uuid, p_organization_id uuid, p_stage text,
  p_due_date date default null, p_assigned_user_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old_stage text; v_person_id uuid; v_old_assignee uuid; v_old_due_date date;
        v_new_due_date date; v_new_assignee uuid;
begin
  if p_stage is null or p_stage not in ('primeira-visita','contato-pendente','contato-realizado',
      'integracao','discipulado','integrado') then
    raise exception 'invalid care stage';
  end if;
  perform koinon_private.assert_people_manager(p_organization_id);
  select j.stage, j.person_id, j.assigned_user_id, j.due_date
    into v_old_stage, v_person_id, v_old_assignee, v_old_due_date
  from public.journeys j
  where j.id = p_journey_id and j.organization_id = p_organization_id
    and j.definition_version_id is null
  for update;
  if not found then raise exception 'journey not found'; end if;
  v_new_assignee := coalesce(p_assigned_user_id, v_old_assignee, koinon_private.current_identity_id());
  perform koinon_private.assert_care_assignee(p_organization_id, v_new_assignee);
  perform koinon_private.assert_care_person(p_organization_id, v_person_id);
  v_new_due_date := coalesce(p_due_date, v_old_due_date);
  update public.journeys
  set stage = p_stage, due_date = v_new_due_date, assigned_user_id = v_new_assignee,
      updated_at = now(), last_interaction_at = now()
  where id = p_journey_id and organization_id = p_organization_id;
  if v_old_stage is distinct from p_stage then
    insert into public.care_journey_history
      (organization_id, journey_id, person_id, actor_user_id, action, from_stage, to_stage)
    values (p_organization_id, p_journey_id, v_person_id, koinon_private.current_identity_id(),
            'stage_changed', v_old_stage, p_stage);
  end if;
  if v_old_assignee is distinct from v_new_assignee then
    insert into public.care_journey_history
      (organization_id, journey_id, person_id, actor_user_id, action, details)
    values (p_organization_id, p_journey_id, v_person_id, koinon_private.current_identity_id(),
            'responsible_changed', jsonb_build_object('assigned_user_id', v_new_assignee));
  end if;
  if v_old_due_date is distinct from v_new_due_date then
    insert into public.care_journey_history
      (organization_id, journey_id, person_id, actor_user_id, action, details)
    values (p_organization_id, p_journey_id, v_person_id, koinon_private.current_identity_id(),
            'due_date_changed', jsonb_build_object('due_date', v_new_due_date));
  end if;
end$$;

revoke all on function
  koinon_private.reject_version_change(), koinon_private.reject_version_rebinding(),
  koinon_private.normalize_journey_steps(jsonb),
  koinon_private.audit_journey_definition(uuid,uuid,text,jsonb),
  koinon_private.open_journey_step(uuid,jsonb),
  koinon_private.save_care_journey_definition(uuid,uuid,text,text,jsonb,integer),
  koinon_private.publish_care_journey(uuid,uuid,integer),
  koinon_private.duplicate_care_journey(uuid,uuid),
  koinon_private.set_care_journey_archived(uuid,uuid,boolean),
  koinon_private.enroll_care_journey(uuid,uuid,uuid,uuid),
  koinon_private.complete_care_journey_step(uuid,uuid,uuid),
  koinon_private.cancel_care_journey_instance(uuid,uuid)
  from public, anon, authenticated;
grant execute on function
  koinon_private.save_care_journey_definition(uuid,uuid,text,text,jsonb,integer),
  koinon_private.publish_care_journey(uuid,uuid,integer),
  koinon_private.duplicate_care_journey(uuid,uuid),
  koinon_private.set_care_journey_archived(uuid,uuid,boolean),
  koinon_private.enroll_care_journey(uuid,uuid,uuid,uuid),
  koinon_private.complete_care_journey_step(uuid,uuid,uuid),
  koinon_private.cancel_care_journey_instance(uuid,uuid)
  to authenticated;

create function public.save_care_journey_definition(p_organization_id uuid, p_definition_id uuid,
  p_name text, p_description text, p_steps jsonb, p_expected_revision integer default null)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.save_care_journey_definition(p_organization_id, p_definition_id, p_name,
    p_description, p_steps, p_expected_revision)$$;
create function public.publish_care_journey(p_organization_id uuid, p_definition_id uuid,
  p_expected_revision integer) returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.publish_care_journey(p_organization_id, p_definition_id, p_expected_revision)$$;
create function public.duplicate_care_journey(p_organization_id uuid, p_definition_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.duplicate_care_journey(p_organization_id, p_definition_id)$$;
create function public.set_care_journey_archived(p_organization_id uuid, p_definition_id uuid,
  p_archived boolean) returns void language sql security invoker set search_path = '' as $$
  select koinon_private.set_care_journey_archived(p_organization_id, p_definition_id, p_archived)$$;
create function public.enroll_care_journey(p_organization_id uuid, p_person_id uuid,
  p_version_id uuid, p_assigned_user_id uuid default null)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.enroll_care_journey(p_organization_id, p_person_id, p_version_id,
    p_assigned_user_id)$$;
create function public.complete_care_journey_step(p_organization_id uuid, p_journey_id uuid,
  p_step_id uuid) returns void language sql security invoker set search_path = '' as $$
  select koinon_private.complete_care_journey_step(p_organization_id, p_journey_id, p_step_id)$$;
create function public.cancel_care_journey_instance(p_organization_id uuid, p_journey_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select koinon_private.cancel_care_journey_instance(p_organization_id, p_journey_id)$$;

revoke all on function
  public.save_care_journey_definition(uuid,uuid,text,text,jsonb,integer),
  public.publish_care_journey(uuid,uuid,integer), public.duplicate_care_journey(uuid,uuid),
  public.set_care_journey_archived(uuid,uuid,boolean), public.enroll_care_journey(uuid,uuid,uuid,uuid),
  public.complete_care_journey_step(uuid,uuid,uuid), public.cancel_care_journey_instance(uuid,uuid)
  from public, anon;
grant execute on function
  public.save_care_journey_definition(uuid,uuid,text,text,jsonb,integer),
  public.publish_care_journey(uuid,uuid,integer), public.duplicate_care_journey(uuid,uuid),
  public.set_care_journey_archived(uuid,uuid,boolean), public.enroll_care_journey(uuid,uuid,uuid,uuid),
  public.complete_care_journey_step(uuid,uuid,uuid), public.cancel_care_journey_instance(uuid,uuid)
  to authenticated;
