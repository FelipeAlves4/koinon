-- Launch Sprint 03 (pending item of Sprint 02): an anonymous form no longer
-- starts a journey for a person who already had a record. Additive: one wider
-- check constraint and a new body for koinon_forms.submit; grants are kept.

alter table public.signup_submissions drop constraint signup_submissions_review_reason_check;
alter table public.signup_submissions add constraint signup_submissions_review_reason_check
  check (review_reason in ('ambiguous_match', 'consent_confirmation', 'assignee_inactive',
    'journey_unavailable', 'open_journey', 'extra_phone', 'journey_confirmation',
    'consent_and_journey_confirmation'));

create or replace function koinon_forms.submit(
  p_slug text, p_version integer, p_idempotency_key uuid, p_mode text, p_data jsonb,
  p_client_hash text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_system constant uuid := 'f0000000-0000-4000-8000-0000000000f1';
  v_consent_text constant text := 'whatsapp-acolhimento-v1';
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  l public.signup_links%rowtype;
  c jsonb;
  f jsonb;
  v_hits integer;
  v_rule text;
  v_field text;
  v_name text;
  v_phone text;
  v_whatsapp text;
  v_email text;
  v_heard text;
  v_first boolean := false;
  v_consent boolean := false;
  v_choice jsonb;
  v_definition uuid;
  v_version uuid;
  v_step jsonb;
  v_matches uuid[];
  v_person uuid;
  v_new boolean := false;
  v_reason text;
  v_assignee uuid;
  v_journey uuid;
  v_open_definition uuid;
  v_due date;
  v_task uuid;
  v_status text;
begin
  if p_slug is null or p_idempotency_key is null then return 'invalid'; end if;
  -- Serializes submissions of one link: retries and double clicks see each other.
  select * into l from public.signup_links
  where slug = p_slug and active and archived_at is null for no key update;
  if not found or not exists (select 1 from public.organizations o
      where o.id = l.organization_id and o.status = 'active') then
    return 'unavailable';
  end if;
  if exists (select 1 from public.signup_submissions
      where link_id = l.id and idempotency_key = p_idempotency_key) then
    return 'accepted';
  end if;

  delete from koinon_forms.rate_buckets
  where link_id = l.id and window_start < now() - interval '1 hour';
  if p_client_hash ~ '^[0-9a-f]{64}$' then
    insert into koinon_forms.rate_buckets as b (link_id, bucket, window_start)
    values (l.id, p_client_hash, v_window)
    on conflict (link_id, bucket, window_start) do update set hits = b.hits + 1
    returning hits into v_hits;
    if v_hits > 20 then return 'rate_limited'; end if;
  end if;
  insert into koinon_forms.rate_buckets as b (link_id, bucket, window_start)
  values (l.id, '*', v_window)
  on conflict (link_id, bucket, window_start) do update set hits = b.hits + 1
  returning hits into v_hits;
  if v_hits > 200 then return 'rate_limited'; end if;

  if p_version is distinct from l.published_version then return 'outdated'; end if;
  c := l.published;
  if p_mode is null or p_mode not in ('quick', 'full')
     or (p_mode <> c ->> 'defaultMode' and not (c ->> 'allowModeSwitch')::boolean) then
    return 'invalid';
  end if;
  f := case when p_mode = 'quick'
    then '{"phone":"off","whatsapp":"required","email":"off","heardFrom":"off","firstVisit":"off","wantsContact":"optional"}'::jsonb
    else c -> 'fields' end;

  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 4096
     or (p_data - array['name','phone','whatsapp','email','heardFrom','firstVisit',
                        'wantsContact','journey']) <> '{}'::jsonb then
    return 'invalid';
  end if;
  foreach v_field in array array['phone','whatsapp','email','heardFrom','firstVisit','wantsContact'] loop
    v_rule := f ->> v_field;
    if (v_rule = 'off' and p_data ? v_field)
       or (v_rule = 'required' and coalesce(p_data ->> v_field, '') = '') then
      return 'invalid';
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_data -> 'firstVisit'), 'boolean') <> 'boolean'
     or coalesce(jsonb_typeof(p_data -> 'wantsContact'), 'boolean') <> 'boolean' then
    return 'invalid';
  end if;
  v_name := trim(regexp_replace(coalesce(p_data ->> 'name', ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
  v_phone := nullif(p_data ->> 'phone', '');
  v_whatsapp := nullif(p_data ->> 'whatsapp', '');
  v_email := nullif(lower(trim(p_data ->> 'email')), '');
  v_heard := nullif(p_data ->> 'heardFrom', '');
  v_first := coalesce((p_data ->> 'firstVisit')::boolean, false);
  v_consent := coalesce((p_data ->> 'wantsContact')::boolean, false) and v_whatsapp is not null;
  if char_length(v_name) not between 2 and 160 or v_name ~* '(<|>|https?:|www[.])'
     or v_phone !~ '^[+][1-9][0-9]{7,14}$' or v_whatsapp !~ '^[+][1-9][0-9]{7,14}$'
     or (v_email is not null and (char_length(v_email) > 254
         or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$'))
     or v_heard not in ('culto', 'evento', 'celula', 'site', 'redes-sociais', 'convite', 'outro') then
    return 'invalid';
  end if;
  if p_data ? 'journey' then
    if c ->> 'journeyMode' <> 'choice' then return 'invalid'; end if;
    select j.value into v_choice from jsonb_array_elements(c -> 'journeys') j
    where j.value ->> 'key' = p_data ->> 'journey';
    if v_choice is null then return 'invalid'; end if;
  elsif c ->> 'journeyMode' = 'auto' then
    v_choice := c -> 'journeys' -> 0;
  end if;
  if not exists (select 1 from public.congregations g
      where g.id = (c ->> 'congregationId')::uuid and g.organization_id = l.organization_id
        and g.active) then
    return 'unavailable';
  end if;

  -- One identification at a time per organization, across all of its links.
  perform pg_advisory_xact_lock(hashtextextended('signup:' || l.organization_id::text, 0));
  select array_agg(p.id) into v_matches from public.people p
  where p.organization_id = l.organization_id
    and (p.phone in (v_phone, v_whatsapp) or (v_email is not null and lower(p.email) = v_email));
  if v_matches is null then
    insert into public.people (organization_id, congregation_id, name, status, phone, email)
    values (l.organization_id, (c ->> 'congregationId')::uuid, v_name, 'visitante',
            coalesce(v_whatsapp, v_phone), v_email)
    returning id into v_person;
    v_new := true;
  elsif cardinality(v_matches) = 1 then
    -- Contact plus full name identifies; nothing on the record is overwritten.
    select p.id into v_person from public.people p
    where p.id = v_matches[1] and p.organization_id = l.organization_id
      and p.status <> 'arquivado' and lower(trim(p.name)) = lower(v_name);
  end if;
  if v_person is null then v_reason := 'ambiguous_match'; end if;

  if v_new then
    insert into public.people_audit_log (organization_id, person_id, actor_user_id, action, details)
    values (l.organization_id, v_person, v_system, 'person_created',
            jsonb_build_object('source', 'public_signup', 'link_id', l.id, 'origin', c ->> 'origin'));
    if v_first then
      insert into public.visits (organization_id, person_id, congregation_id, visited_at, registered_by)
      values (l.organization_id, v_person, (c ->> 'congregationId')::uuid, v_today, v_system);
    end if;
    if v_consent then
      insert into public.communication_preferences
        (organization_id, person_id, channel, purpose, allowed, recorded_at)
      values (l.organization_id, v_person, 'whatsapp', 'acolhimento', true, now());
      insert into public.people_audit_log (organization_id, person_id, actor_user_id, action, details)
      values (l.organization_id, v_person, v_system, 'communication_consent_updated',
              jsonb_build_object('purpose', 'acolhimento', 'allowed', true,
                'source', 'public_signup', 'link_id', l.id, 'text', v_consent_text));
    end if;
    if v_phone <> v_whatsapp then v_reason := 'extra_phone'; end if;
  elsif v_person is not null and v_consent and not exists (
      select 1 from public.communication_preferences where organization_id = l.organization_id
        and person_id = v_person and purpose = 'acolhimento' and allowed) then
    -- An anonymous form cannot change the preferences of an existing record.
    v_reason := 'consent_confirmation';
  end if;

  -- Name and contact do not prove who is typing. For a record that already
  -- existed, a manager decides whether a follow-up starts.
  if v_person is not null and v_choice is not null and not v_new then
    select definition_id into v_open_definition from public.journeys
    where organization_id = l.organization_id and person_id = v_person
      and definition_version_id is not null and completed_at is null and cancelled_at is null;
    if v_open_definition is null then
      v_reason := case when v_reason = 'consent_confirmation'
        then 'consent_and_journey_confirmation' else 'journey_confirmation' end;
    elsif v_open_definition is distinct from (v_choice ->> 'definitionId')::uuid then
      v_reason := case when v_reason = 'consent_confirmation'
        then 'consent_and_journey_confirmation' else 'open_journey' end;
    end if;
    v_choice := null;
  end if;

  if v_person is not null and v_choice is not null then
    v_definition := (v_choice ->> 'definitionId')::uuid;
    select m.user_id into v_assignee from public.organization_memberships m
    where m.organization_id = l.organization_id and m.user_id = (c ->> 'assigneeId')::uuid
      and m.active;
    select d.current_version_id into v_version from public.care_journey_definitions d
    where d.id = v_definition and d.organization_id = l.organization_id and d.archived_at is null
    for share;
    if v_version is null then
      v_reason := 'journey_unavailable';
    elsif v_assignee is null then
      v_reason := 'assignee_inactive';
    else
      select v.snapshot -> 'steps' -> 0 into strict v_step
      from public.care_journey_versions v where v.id = v_version;
      v_due := v_today + (v_step ->> 'dueDays')::integer;
      insert into public.journeys
        (organization_id, person_id, assigned_user_id, stage, definition_id, definition_version_id,
         current_step_id, due_date, started_at, updated_at, created_by)
      values (l.organization_id, v_person, v_assignee, null, v_definition, v_version,
              (v_step ->> 'id')::uuid, v_due, now(), now(), v_system)
      on conflict (organization_id, person_id)
        where definition_version_id is not null and completed_at is null and cancelled_at is null
        do nothing
      returning id into v_journey;
      if v_journey is null then
        -- The open journey is never replaced or closed.
        select definition_id into v_open_definition from public.journeys
        where organization_id = l.organization_id and person_id = v_person
          and definition_version_id is not null and completed_at is null and cancelled_at is null;
        if v_open_definition is distinct from v_definition then v_reason := 'open_journey'; end if;
      else
        insert into public.care_journey_history
          (organization_id, journey_id, person_id, actor_user_id, action, definition_version_id,
           step_id, details)
        values (l.organization_id, v_journey, v_person, v_system, 'journey_started', v_version,
                (v_step ->> 'id')::uuid,
                jsonb_build_object('source', 'public_signup', 'link_id', l.id));
        if (v_step ->> 'createTask')::boolean then
          insert into public.care_tasks
            (organization_id, person_id, journey_id, title, priority, due_date, assigned_user_id,
             created_by)
          values (l.organization_id, v_person, v_journey, v_step ->> 'title', 'media', v_due,
                  v_assignee, v_system)
          returning id into v_task;
          insert into public.care_task_history (organization_id, task_id, actor_user_id, action, details)
          values (l.organization_id, v_task, v_system, 'task_created',
                  jsonb_build_object('source', 'public_signup', 'link_id', l.id));
        end if;
      end if;
    end if;
  end if;

  v_status := case when v_reason is null then 'accepted' else 'review' end;
  insert into public.signup_submissions
    (organization_id, link_id, idempotency_key, published_version, mode, status, review_reason,
     person_id, journey_id, origin, heard_from, consent, consent_text_version, contact)
  values (l.organization_id, l.id, p_idempotency_key, l.published_version, p_mode, v_status,
          v_reason, v_person, v_journey, c ->> 'origin', v_heard, v_consent,
          case when v_consent then v_consent_text end,
          case when v_reason is not null then jsonb_strip_nulls(jsonb_build_object(
            'name', v_name, 'whatsapp', v_whatsapp, 'phone', v_phone, 'email', v_email)) end);
  update public.signup_links set submission_count = submission_count + 1 where id = l.id;
  return 'accepted';
end$$;
