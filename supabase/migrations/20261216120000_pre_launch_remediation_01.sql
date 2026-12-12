-- Pre-launch remediation: observable journey entry and atomic manual contact review.
-- Existing rows are preserved. A contact is a review signal, never a unique identity.

alter table public.journeys add column enrollment_request_id uuid;
create unique index journeys_enrollment_request_unique
  on public.journeys (organization_id, enrollment_request_id)
  where enrollment_request_id is not null;

create function koinon_private.enroll_care_journey_result(
  p_organization_id uuid, p_person_id uuid, p_version_id uuid,
  p_request_id uuid, p_assigned_user_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.care_journey_versions%rowtype;
  v_existing public.journeys%rowtype;
  v_step jsonb;
  v_journey uuid;
  v_assignee uuid;
begin
  perform koinon_private.assert_care_person(p_organization_id, p_person_id);
  if p_request_id is null then raise exception 'enrollment request required'; end if;
  -- Serialize retries of the same key before checking it. A concurrent INSERT
  -- would otherwise also hit the independent request-key unique index.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'journey-request:' || p_organization_id::text || ':' || p_request_id::text, 0));
  -- A retry still refers to its original journey after that journey has completed.
  select * into v_existing from public.journeys
    where organization_id = p_organization_id and enrollment_request_id = p_request_id;
  if found then
    if v_existing.person_id <> p_person_id or v_existing.definition_version_id <> p_version_id
      then raise exception 'enrollment request reused'; end if;
    return jsonb_build_object('id', v_existing.id, 'outcome', 'idempotent_retry');
  end if;

  v_assignee := coalesce(p_assigned_user_id, koinon_private.current_identity_id());
  perform koinon_private.assert_care_assignee(p_organization_id, v_assignee);
  select * into v from public.care_journey_versions
    where id = p_version_id and organization_id = p_organization_id;
  if not found then raise exception 'published journey not found'; end if;
  perform 1 from public.care_journey_definitions
    where id = v.definition_id and organization_id = p_organization_id
      and current_version_id = v.id and archived_at is null for share;
  if not found then raise exception 'published journey not found'; end if;

  v_step := v.snapshot -> 'steps' -> 0;
  insert into public.journeys
    (organization_id, person_id, assigned_user_id, stage, definition_id,
     definition_version_id, current_step_id, started_at, updated_at, created_by,
     enrollment_request_id)
  values (p_organization_id, p_person_id, v_assignee, null, v.definition_id, v.id,
          (v_step ->> 'id')::uuid, now(), now(), koinon_private.current_identity_id(),
          p_request_id)
  on conflict (organization_id, person_id)
    where definition_version_id is not null and completed_at is null and cancelled_at is null
    do nothing
  returning id into v_journey;
  if v_journey is null then
    select * into v_existing from public.journeys
      where organization_id = p_organization_id and person_id = p_person_id
        and definition_version_id is not null and completed_at is null and cancelled_at is null;
    if not found then raise exception 'journey entry conflict'; end if;
    if v_existing.definition_id <> v.definition_id
      then raise exception 'person already has an open journey'; end if;
    return jsonb_build_object('id', v_existing.id, 'outcome',
      case when v_existing.enrollment_request_id = p_request_id
        then 'idempotent_retry' else 'already_enrolled' end);
  end if;
  perform koinon_private.open_journey_step(v_journey, v_step);
  insert into public.care_journey_history
    (organization_id, journey_id, person_id, actor_user_id, action,
     definition_version_id, step_id)
  values (p_organization_id, v_journey, p_person_id,
          koinon_private.current_identity_id(), 'journey_started', v.id,
          (v_step ->> 'id')::uuid);
  return jsonb_build_object('id', v_journey, 'outcome', 'created');
end$$;

-- Keep the original UUID contract for existing callers and SQL tests.
create or replace function koinon_private.enroll_care_journey(
  p_organization_id uuid, p_person_id uuid, p_version_id uuid,
  p_assigned_user_id uuid default null)
returns uuid language sql security definer set search_path = '' as $$
  select (koinon_private.enroll_care_journey_result(
    p_organization_id, p_person_id, p_version_id, pg_catalog.gen_random_uuid(),
    p_assigned_user_id) ->> 'id')::uuid$$;

create function public.enroll_care_journey_result(
  p_organization_id uuid, p_person_id uuid, p_version_id uuid,
  p_request_id uuid, p_assigned_user_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select koinon_private.enroll_care_journey_result(
    p_organization_id, p_person_id, p_version_id, p_request_id, p_assigned_user_id)$$;

revoke all on function koinon_private.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid),
  public.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function koinon_private.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid),
  public.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid) to authenticated;

create function koinon_private.save_person_checked(
  p_person_id uuid, p_organization_id uuid, p_name text, p_status text,
  p_congregation_id uuid, p_phone text default null, p_email text default null,
  p_confirm_duplicate boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := nullif(trim(p_phone), '');
  v_email text := nullif(lower(trim(p_email)), '');
  v_candidate record;
  v_id uuid;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  perform koinon_private.validate_person(p_name, p_status, v_phone, v_email,
    p_congregation_id, p_organization_id);
  -- The public form uses the same organization-scoped lock before identifying a
  -- person. This closes the race across the two creation paths as well.
  if p_person_id is null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('signup:' || p_organization_id::text, 0));
    if not coalesce(p_confirm_duplicate, false) and (v_phone is not null or v_email is not null) then
      select p.id, p.name into v_candidate from public.people p
        where p.organization_id = p_organization_id
          and ((v_phone is not null and p.phone = v_phone)
            or (v_email is not null and lower(p.email) = v_email))
        order by (p.status = 'arquivado'), p.created_at, p.id limit 1;
      if found then
        return jsonb_build_object('kind', 'duplicate', 'id', v_candidate.id,
          'name', v_candidate.name);
      end if;
    end if;
  end if;
  v_id := koinon_private.save_person(p_person_id, p_organization_id, p_name,
    p_status, p_congregation_id, v_phone, v_email, null);
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end$$;

create function public.save_person_checked(
  p_person_id uuid, p_organization_id uuid, p_name text, p_status text,
  p_congregation_id uuid, p_phone text default null, p_email text default null,
  p_confirm_duplicate boolean default false)
returns jsonb language sql security invoker set search_path = '' as $$
  select koinon_private.save_person_checked(p_person_id, p_organization_id,
    p_name, p_status, p_congregation_id, p_phone, p_email, p_confirm_duplicate)$$;

revoke all on function koinon_private.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean),
  public.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean)
  from public, anon, authenticated;
grant execute on function koinon_private.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean),
  public.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean) to authenticated;
