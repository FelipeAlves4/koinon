-- Launch Sprint 02: public signup links (forms and QR codes).
-- Additive: new tables, one system identity and one least-privilege gateway role.
-- No existing table is altered, so no lock is taken on People or Care tables
-- beyond the short SHARE ROW EXCLUSIVE needed to create the new foreign keys.
-- anon and authenticated receive no write access; the public path is reachable
-- only by a login that is a member of koinon_forms_gateway.

do $$
declare
  existing record;
begin
  select rolsuper, rolbypassrls, rolcanlogin, rolcreaterole, rolcreatedb, rolreplication
    into existing
  from pg_catalog.pg_roles where rolname = 'koinon_forms_gateway';
  if not found then
    create role koinon_forms_gateway
      nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  elsif existing.rolsuper or existing.rolbypassrls or existing.rolcanlogin
     or existing.rolcreaterole or existing.rolcreatedb or existing.rolreplication then
    raise exception 'koinon_forms_gateway exists with unsafe attributes';
  end if;
end;
$$;

create schema koinon_forms;
revoke all on schema koinon_forms from public;
grant usage on schema koinon_forms to koinon_forms_gateway;

-- System actor of public submissions. It has no identity link, so no token of
-- any provider can resolve to it, and it holds no membership.
insert into koinon_private.identities(id) values ('f0000000-0000-4000-8000-0000000000f1');

create table public.signup_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{22}$'),
  draft jsonb not null,
  revision integer not null default 1,
  published jsonb,
  published_version integer not null default 0,
  active boolean not null default false,
  archived_at timestamptz,
  submission_count integer not null default 0,
  created_by uuid not null references koinon_private.identities(id),
  updated_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (not active or (published is not null and archived_at is null))
);

create table public.signup_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  link_id uuid not null,
  idempotency_key uuid not null,
  published_version integer not null,
  mode text not null check (mode in ('quick', 'full')),
  status text not null check (status in ('accepted', 'review', 'resolved')),
  review_reason text check (review_reason in
    ('ambiguous_match', 'consent_confirmation', 'assignee_inactive', 'journey_unavailable',
     'open_journey', 'extra_phone')),
  person_id uuid,
  journey_id uuid,
  origin text not null,
  heard_from text,
  consent boolean not null default false,
  consent_text_version text,
  -- Kept only while a manager still has to act; erased on resolution.
  contact jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references koinon_private.identities(id),
  unique (link_id, idempotency_key),
  foreign key (organization_id, link_id) references public.signup_links(organization_id, id),
  foreign key (organization_id, person_id) references public.people(organization_id, id),
  foreign key (organization_id, journey_id) references public.journeys(organization_id, id)
);
create index signup_submissions_review_idx
  on public.signup_submissions (organization_id, created_at desc) where status = 'review';

create table public.signup_link_audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  link_id uuid not null,
  actor_user_id uuid not null references koinon_private.identities(id),
  action text not null check (action in
    ('link_created', 'draft_saved', 'link_published', 'link_unpublished', 'link_archived',
     'link_restored', 'link_rotated', 'link_duplicated', 'review_resolved')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (organization_id, link_id) references public.signup_links(organization_id, id)
);

create table koinon_forms.rate_buckets (
  link_id uuid not null references public.signup_links(id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (link_id, bucket, window_start)
);

alter table public.signup_links enable row level security;
alter table public.signup_submissions enable row level security;
alter table public.signup_link_audit_log enable row level security;
alter table koinon_forms.rate_buckets enable row level security;
revoke all on public.signup_links, public.signup_submissions, public.signup_link_audit_log
  from public, anon, authenticated;
revoke all on koinon_forms.rate_buckets from public, anon, authenticated;
grant select on public.signup_links, public.signup_submissions, public.signup_link_audit_log
  to authenticated;
create policy signup_link_manager_read on public.signup_links
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy signup_submission_manager_read on public.signup_submissions
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));
create policy signup_audit_manager_read on public.signup_link_audit_log
  for select to authenticated using (koinon_private.has_active_membership(organization_id, 'gestor'));

create function koinon_private.new_signup_slug() returns text
language sql volatile set search_path = '' as $$
  select translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/=', '-_');
$$;

-- Typed allowlist: unknown keys never reach the stored draft or the public page.
create function koinon_private.normalize_signup_config(p_organization_id uuid, p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  item jsonb;
  journeys jsonb := '[]'::jsonb;
  fields jsonb := '{}'::jsonb;
  field text;
  value text;
  v_congregation uuid;
  v_assignee uuid;
  v_definition uuid;
  v_key uuid;
  keys uuid[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'object'
     or (p - array['title','icon','color','welcome','thanks','congregationId','assigneeId',
                   'origin','defaultMode','allowModeSwitch','fields','journeyMode','journeys'])
        <> '{}'::jsonb
     or char_length(trim(coalesce(p ->> 'title', ''))) not between 1 and 80
     or coalesce(p ->> 'icon', '') not in ('👋', '🙏', '⛪', '💚', '🌱', '📖', '🎉', '🤝')
     or coalesce(p ->> 'color', '') not in ('verde', 'floresta', 'oliva', 'petroleo', 'grafite')
     or char_length(coalesce(p ->> 'welcome', '')) > 300
     or char_length(coalesce(p ->> 'thanks', '')) > 300
     or coalesce(p ->> 'origin', '') not in
        ('culto', 'evento', 'celula', 'site', 'redes-sociais', 'convite', 'outro')
     or coalesce(p ->> 'defaultMode', '') not in ('quick', 'full')
     or coalesce(jsonb_typeof(p -> 'allowModeSwitch'), '') <> 'boolean'
     or coalesce(p ->> 'journeyMode', '') not in ('none', 'auto', 'choice')
     or coalesce(jsonb_typeof(p -> 'fields'), '') <> 'object'
     or ((p -> 'fields') - array['phone','whatsapp','email','heardFrom','firstVisit','wantsContact'])
        <> '{}'::jsonb
     or coalesce(jsonb_typeof(p -> 'journeys'), '') <> 'array'
     or jsonb_array_length(p -> 'journeys') > 6 then
    raise exception 'invalid signup link';
  end if;
  foreach field in array array['phone','whatsapp','email','heardFrom','firstVisit','wantsContact'] loop
    value := coalesce(p -> 'fields' ->> field, 'off');
    if value not in ('off', 'optional', 'required')
       -- A consent or a yes/no answer can never be mandatory.
       or (field in ('firstVisit', 'wantsContact') and value = 'required') then
      raise exception 'invalid signup link';
    end if;
    fields := fields || jsonb_build_object(field, value);
  end loop;
  v_congregation := nullif(p ->> 'congregationId', '')::uuid;
  v_assignee := nullif(p ->> 'assigneeId', '')::uuid;
  if v_congregation is not null and not exists (select 1 from public.congregations c
      where c.id = v_congregation and c.organization_id = p_organization_id and c.active) then
    raise exception 'active congregation required';
  end if;
  perform koinon_private.assert_care_assignee(p_organization_id, v_assignee);
  if p ->> 'journeyMode' <> 'none' then
    for item in select e.value from jsonb_array_elements(p -> 'journeys') e loop
      v_definition := (item ->> 'definitionId')::uuid;
      v_key := (item ->> 'key')::uuid;
      if v_definition is null or v_key is null or v_key = any (keys) or v_key = v_definition
         or char_length(trim(coalesce(item ->> 'title', ''))) not between 1 and 80
         or char_length(coalesce(item ->> 'description', '')) > 200 then
        raise exception 'invalid signup link';
      end if;
      if not exists (select 1 from public.care_journey_definitions d
          where d.id = v_definition and d.organization_id = p_organization_id) then
        raise exception 'journey definition not found';
      end if;
      keys := keys || v_key;
      journeys := journeys || jsonb_build_array(jsonb_build_object(
        'key', v_key, 'definitionId', v_definition, 'title', trim(item ->> 'title'),
        'description', trim(coalesce(item ->> 'description', ''))));
    end loop;
  end if;
  return jsonb_build_object(
    'title', trim(p ->> 'title'), 'icon', p ->> 'icon', 'color', p ->> 'color',
    'welcome', trim(coalesce(p ->> 'welcome', '')), 'thanks', trim(coalesce(p ->> 'thanks', '')),
    'congregationId', v_congregation, 'assigneeId', v_assignee, 'origin', p ->> 'origin',
    'defaultMode', p ->> 'defaultMode', 'allowModeSwitch', (p ->> 'allowModeSwitch')::boolean,
    'fields', fields, 'journeyMode', p ->> 'journeyMode', 'journeys', journeys);
end$$;

create function koinon_private.audit_signup_link(
  p_organization_id uuid, p_link_id uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.signup_link_audit_log
    (organization_id, link_id, actor_user_id, action, details)
  values (p_organization_id, p_link_id, koinon_private.current_identity_id(), p_action, p_details);
$$;

create function koinon_private.save_signup_link(
  p_organization_id uuid, p_link_id uuid, p_config jsonb, p_expected_revision integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_config jsonb;
  v_revision integer;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  v_config := koinon_private.normalize_signup_config(p_organization_id, p_config);
  if p_link_id is null then
    insert into public.signup_links (organization_id, slug, draft, created_by, updated_by)
    values (p_organization_id, koinon_private.new_signup_slug(), v_config,
            koinon_private.current_identity_id(), koinon_private.current_identity_id())
    returning id into v_id;
    perform koinon_private.audit_signup_link(p_organization_id, v_id, 'link_created');
    return v_id;
  end if;
  select revision into v_revision from public.signup_links
  where id = p_link_id and organization_id = p_organization_id and archived_at is null
  for update;
  if not found then raise exception 'signup link not found'; end if;
  if v_revision is distinct from p_expected_revision then
    raise exception 'signup link changed';
  end if;
  update public.signup_links
  set draft = v_config, revision = revision + 1, updated_at = now(),
      updated_by = koinon_private.current_identity_id()
  where id = p_link_id;
  perform koinon_private.audit_signup_link(p_organization_id, p_link_id, 'draft_saved');
  return p_link_id;
end$$;

create function koinon_private.publish_signup_link(
  p_organization_id uuid, p_link_id uuid, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  l public.signup_links%rowtype;
  c jsonb;
  v_version integer;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into l from public.signup_links
  where id = p_link_id and organization_id = p_organization_id and archived_at is null
  for update;
  if not found then raise exception 'signup link not found'; end if;
  if l.revision is distinct from p_expected_revision then
    raise exception 'signup link changed';
  end if;
  c := koinon_private.normalize_signup_config(p_organization_id, l.draft);
  if c ->> 'congregationId' is null then raise exception 'active congregation required'; end if;
  if c ->> 'assigneeId' is null then raise exception 'active organization assignee required'; end if;
  if (c ->> 'defaultMode' = 'full' or (c ->> 'allowModeSwitch')::boolean) then
    if 'required' not in (c -> 'fields' ->> 'whatsapp', c -> 'fields' ->> 'phone',
                          c -> 'fields' ->> 'email') then
      raise exception 'full mode needs a required contact';
    end if;
    if c -> 'fields' ->> 'wantsContact' <> 'off' and c -> 'fields' ->> 'whatsapp' = 'off' then
      raise exception 'contact consent needs whatsapp';
    end if;
  end if;
  if (c ->> 'journeyMode' = 'auto' and jsonb_array_length(c -> 'journeys') <> 1)
     or (c ->> 'journeyMode' = 'choice' and jsonb_array_length(c -> 'journeys') = 0) then
    raise exception 'select the published journeys';
  end if;
  if exists (select 1 from jsonb_array_elements(c -> 'journeys') j
      where not exists (select 1 from public.care_journey_definitions d
        where d.id = (j.value ->> 'definitionId')::uuid and d.organization_id = p_organization_id
          and d.archived_at is null and d.current_version_id is not null)) then
    raise exception 'published journey not found';
  end if;
  v_version := case when l.published = c then l.published_version else l.published_version + 1 end;
  update public.signup_links
  set published = c, published_version = v_version, active = true, updated_at = now(),
      updated_by = koinon_private.current_identity_id()
  where id = p_link_id;
  perform koinon_private.audit_signup_link(p_organization_id, p_link_id, 'link_published',
    jsonb_build_object('version', v_version));
  return v_version;
end$$;

create function koinon_private.set_signup_link_state(
  p_organization_id uuid, p_link_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_action is null or p_action not in ('unpublish', 'archive', 'restore', 'rotate') then
    raise exception 'invalid signup link';
  end if;
  update public.signup_links
  set active = case when p_action in ('unpublish', 'archive') then false else active end,
      archived_at = case p_action when 'archive' then now() when 'restore' then null
                    else archived_at end,
      slug = case when p_action = 'rotate' then koinon_private.new_signup_slug() else slug end,
      updated_at = now(), updated_by = koinon_private.current_identity_id()
  where id = p_link_id and organization_id = p_organization_id
    and (p_action = 'restore' or archived_at is null);
  if not found then raise exception 'signup link not found'; end if;
  perform koinon_private.audit_signup_link(p_organization_id, p_link_id,
    case p_action when 'unpublish' then 'link_unpublished' when 'archive' then 'link_archived'
      when 'restore' then 'link_restored' else 'link_rotated' end);
end$$;

create function koinon_private.duplicate_signup_link(p_organization_id uuid, p_link_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  insert into public.signup_links (organization_id, slug, draft, created_by, updated_by)
  select organization_id, koinon_private.new_signup_slug(),
         jsonb_set(draft, '{title}', to_jsonb(left(draft ->> 'title', 71) || ' (cópia)')),
         koinon_private.current_identity_id(), koinon_private.current_identity_id()
  from public.signup_links
  where id = p_link_id and organization_id = p_organization_id
  returning id into v_id;
  if v_id is null then raise exception 'signup link not found'; end if;
  perform koinon_private.audit_signup_link(p_organization_id, v_id, 'link_duplicated',
    jsonb_build_object('source_link_id', p_link_id));
  return v_id;
end$$;

create function koinon_private.resolve_signup_review(p_organization_id uuid, p_submission_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_link uuid;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  update public.signup_submissions
  set status = 'resolved', contact = null, resolved_at = now(),
      resolved_by = koinon_private.current_identity_id()
  where id = p_submission_id and organization_id = p_organization_id and status = 'review'
  returning link_id into v_link;
  if v_link is null then raise exception 'signup review not found'; end if;
  perform koinon_private.audit_signup_link(p_organization_id, v_link, 'review_resolved',
    jsonb_build_object('submission_id', p_submission_id));
end$$;

-- Managers cannot read other memberships directly; this lists only their team.
create function koinon_private.list_signup_assignees(p_organization_id uuid)
returns table (user_id uuid, label text, role text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  return query
    select m.user_id,
           coalesce(u.email::text, 'Integrante ' || left(m.user_id::text, 8)), m.role
    from public.organization_memberships m
    left join auth.users u on u.id = m.user_id
    where m.organization_id = p_organization_id and m.active
    order by 2;
end$$;

-- Public contract, 1 of 2: only what the visitor's page needs, never an internal ID.
create function koinon_forms.get_public_link(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'churchName', o.name, 'congregationName', c.name, 'version', l.published_version,
    'title', l.published ->> 'title', 'icon', l.published ->> 'icon',
    'color', l.published ->> 'color', 'welcome', l.published ->> 'welcome',
    'thanks', l.published ->> 'thanks', 'defaultMode', l.published ->> 'defaultMode',
    'allowModeSwitch', (l.published ->> 'allowModeSwitch')::boolean,
    'fields', l.published -> 'fields',
    'journeys', case when l.published ->> 'journeyMode' = 'choice' then coalesce((
      select jsonb_agg(jsonb_build_object('key', j.value ->> 'key', 'title', j.value ->> 'title',
        'description', j.value ->> 'description') order by j.ordinality)
      from jsonb_array_elements(l.published -> 'journeys') with ordinality j
      join public.care_journey_definitions d
        on d.id = (j.value ->> 'definitionId')::uuid and d.organization_id = l.organization_id
       and d.archived_at is null and d.current_version_id is not null), '[]'::jsonb)
      else '[]'::jsonb end)
  from public.signup_links l
  join public.organizations o on o.id = l.organization_id and o.status = 'active'
  join public.congregations c
    on c.id = (l.published ->> 'congregationId')::uuid
   and c.organization_id = l.organization_id and c.active
  where l.slug = p_slug and l.active and l.archived_at is null;
$$;

-- Public contract, 2 of 2. Returns an outcome instead of raising, so that the
-- rate-limit counters survive a rejected attempt. Every tenant, congregation,
-- journey and assignee comes from the published configuration, never the caller.
create function koinon_forms.submit(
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

revoke all on function koinon_forms.get_public_link(text),
  koinon_forms.submit(text,integer,uuid,text,jsonb,text) from public, anon, authenticated;
grant execute on function koinon_forms.get_public_link(text),
  koinon_forms.submit(text,integer,uuid,text,jsonb,text) to koinon_forms_gateway;

revoke all on function
  koinon_private.new_signup_slug(),
  koinon_private.normalize_signup_config(uuid,jsonb),
  koinon_private.audit_signup_link(uuid,uuid,text,jsonb),
  koinon_private.save_signup_link(uuid,uuid,jsonb,integer),
  koinon_private.publish_signup_link(uuid,uuid,integer),
  koinon_private.set_signup_link_state(uuid,uuid,text),
  koinon_private.duplicate_signup_link(uuid,uuid),
  koinon_private.resolve_signup_review(uuid,uuid),
  koinon_private.list_signup_assignees(uuid)
  from public, anon, authenticated;
grant execute on function
  koinon_private.save_signup_link(uuid,uuid,jsonb,integer),
  koinon_private.publish_signup_link(uuid,uuid,integer),
  koinon_private.set_signup_link_state(uuid,uuid,text),
  koinon_private.duplicate_signup_link(uuid,uuid),
  koinon_private.resolve_signup_review(uuid,uuid),
  koinon_private.list_signup_assignees(uuid)
  to authenticated;

create function public.save_signup_link(p_organization_id uuid, p_link_id uuid, p_config jsonb,
  p_expected_revision integer default null)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.save_signup_link(p_organization_id, p_link_id, p_config, p_expected_revision)$$;
create function public.publish_signup_link(p_organization_id uuid, p_link_id uuid,
  p_expected_revision integer) returns integer language sql security invoker set search_path = '' as $$
  select koinon_private.publish_signup_link(p_organization_id, p_link_id, p_expected_revision)$$;
create function public.set_signup_link_state(p_organization_id uuid, p_link_id uuid, p_action text)
returns void language sql security invoker set search_path = '' as $$
  select koinon_private.set_signup_link_state(p_organization_id, p_link_id, p_action)$$;
create function public.duplicate_signup_link(p_organization_id uuid, p_link_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select koinon_private.duplicate_signup_link(p_organization_id, p_link_id)$$;
create function public.resolve_signup_review(p_organization_id uuid, p_submission_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select koinon_private.resolve_signup_review(p_organization_id, p_submission_id)$$;
create function public.list_signup_assignees(p_organization_id uuid)
returns table (user_id uuid, label text, role text)
language sql stable security invoker set search_path = '' as $$
  select * from koinon_private.list_signup_assignees(p_organization_id)$$;

revoke all on function
  public.save_signup_link(uuid,uuid,jsonb,integer), public.publish_signup_link(uuid,uuid,integer),
  public.set_signup_link_state(uuid,uuid,text), public.duplicate_signup_link(uuid,uuid),
  public.resolve_signup_review(uuid,uuid), public.list_signup_assignees(uuid)
  from public, anon;
grant execute on function
  public.save_signup_link(uuid,uuid,jsonb,integer), public.publish_signup_link(uuid,uuid,integer),
  public.set_signup_link_state(uuid,uuid,text), public.duplicate_signup_link(uuid,uuid),
  public.resolve_signup_review(uuid,uuid), public.list_signup_assignees(uuid)
  to authenticated;
