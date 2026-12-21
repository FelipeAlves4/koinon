-- Transactional checks of SQL authorization only; injected claims are not JWTs.
begin;
select set_config('auth01.manager_a', :'manager_a', false);

do $$
declare
  canonical_fks integer;
  member_fks integer;
  member_tour_fks integer;
  community_fks integer;
  congregation_fks integer;
  scripture_fks integer;
  finance_fks integer;
begin
  select count(*) into canonical_fks
  from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass
    and c.convalidated
    and c.conrelid not in ('public.member_invites'::regclass,
      'public.member_access_requests'::regclass,'public.member_access'::regclass,
      'public.member_access_audit'::regclass,'public.member_tour_progress'::regclass,
      'public.community_announcements'::regclass,'public.community_announcement_audit'::regclass,
      'public.community_announcement_reads'::regclass,'public.community_notification_reads'::regclass,
      'public.community_notification_watermarks'::regclass,
      'public.member_scripture_favorites'::regclass,
      'public.congregation_audit_log'::regclass,
      'public.finance_activation'::regclass,'public.finance_access'::regclass,
      'public.finance_access_audit'::regclass,'public.finance_categories'::regclass,
      'public.finance_entries'::regclass,'public.finance_entry_events'::regclass,
      'public.finance_settings'::regclass,'public.finance_settings_events'::regclass,
      'public.finance_export_audit'::regclass,'public.finance_recovery_requests'::regclass);
  -- AUTH, journeys, signup links, WhatsApp, campaign authorization audit and LEGAL 01C;
  -- member-schema FKs are checked below.
  if canonical_fks <> 34 then
    raise exception 'expected 34 validated canonical FKs outside member tables, got %', canonical_fks;
  end if;
  select count(*) into finance_fks from pg_constraint c
  where c.contype='f' and c.connamespace='public'::regnamespace
    and c.confrelid='koinon_private.identities'::regclass and c.convalidated
    and c.conrelid in ('public.finance_activation'::regclass,'public.finance_access'::regclass,
      'public.finance_access_audit'::regclass,'public.finance_categories'::regclass,
      'public.finance_entries'::regclass,'public.finance_entry_events'::regclass,
      'public.finance_settings'::regclass,'public.finance_settings_events'::regclass,
      'public.finance_export_audit'::regclass,'public.finance_recovery_requests'::regclass);
  if finance_fks <> 17 then
    raise exception 'expected 17 validated finance identity FKs, got %',finance_fks;
  end if;
  select count(*) into member_fks from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass and c.convalidated
    and c.conrelid in ('public.member_invites'::regclass,
      'public.member_access_requests'::regclass,'public.member_access'::regclass,
      'public.member_access_audit'::regclass);
  if member_fks <> 8 then
    raise exception 'expected 8 validated ME01 identity FKs, got %', member_fks;
  end if;
  select count(*) into member_tour_fks from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass and c.convalidated
    and c.conrelid = 'public.member_tour_progress'::regclass;
  if member_tour_fks <> 1 then
    raise exception 'expected 1 validated ME02 tour identity FK, got %', member_tour_fks;
  end if;
  select count(*) into community_fks from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass and c.convalidated
    and c.conrelid in ('public.community_announcements'::regclass,
      'public.community_announcement_audit'::regclass,
      'public.community_announcement_reads'::regclass,
      'public.community_notification_reads'::regclass,
      'public.community_notification_watermarks'::regclass);
  if community_fks <> 7 then
    raise exception 'expected 7 validated ME03 identity FKs, got %', community_fks;
  end if;
  -- Manager congregations: the audit table has exactly ONE identity FK, on actor_id, validated.
  select count(*) into congregation_fks from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass and c.convalidated
    and c.conrelid = 'public.congregation_audit_log'::regclass
    and (select array_agg(a.attname::text) from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey)) = array['actor_id'];
  if congregation_fks <> 1 then
    raise exception 'expected 1 validated congregation audit identity FK on actor_id, got %', congregation_fks;
  end if;
  select count(*) into scripture_fks from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass and c.convalidated
    and c.conrelid = 'public.member_scripture_favorites'::regclass;
  if scripture_fks <> 1 then
    raise exception 'expected 1 validated scripture favorite identity FK, got %', scripture_fks;
  end if;
  if exists (select 1 from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and c.confrelid = 'auth.users'::regclass) then
    raise exception 'operational FK still references auth.users';
  end if;
  if not exists (select 1 from public.organization_memberships m
    join koinon_private.identities i on i.id = m.user_id
    where m.user_id = current_setting('auth01.manager_a')::uuid) then
    raise exception 'preexisting membership was not preserved';
  end if;
end;
$$;

do $$
declare
  manager_id uuid := current_setting('auth01.manager_a')::uuid;
  firebase_id uuid := gen_random_uuid();
  uuid_shaped_uid text := gen_random_uuid()::text;
  v_issuer text := 'https://securetoken.google.com/koinon-isolated-e2e';
  claims jsonb;
begin
  insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
  values ('supabase', 'http://127.0.0.1:54321/auth/v1', 'authenticated', true)
  on conflict (provider, issuer) do update set enabled = excluded.enabled;

  claims := jsonb_build_object('sub', manager_id::text,
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated',
    'role', 'authenticated');
  perform set_config('request.jwt.claims', claims::text, true);
  if koinon_private.current_identity_id() is distinct from manager_id then
    raise exception 'existing Supabase account no longer resolves';
  end if;

  insert into koinon_private.identities(id) values (firebase_id);
  insert into koinon_private.identity_links
    (provider, issuer, subject, identity_id, verified_at)
  values ('firebase', v_issuer, uuid_shaped_uid, firebase_id, now());
  claims := jsonb_build_object('sub', uuid_shaped_uid, 'iss', v_issuer,
    'aud', 'koinon-isolated-e2e', 'role', 'authenticated',
    'auth_time', extract(epoch from now())::bigint);
  perform set_config('request.jwt.claims', claims::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'unconfigured Firebase issuer resolved';
  end if;

  insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
  values ('firebase', v_issuer, 'koinon-isolated-e2e', false);
  if koinon_private.current_identity_id() is not null then
    raise exception 'disabled Firebase issuer resolved';
  end if;
  update koinon_private.identity_issuers set enabled = true
  where provider = 'firebase' and issuer = v_issuer;
  if koinon_private.current_identity_id() is distinct from firebase_id then
    raise exception 'enabled Firebase identity did not resolve';
  end if;
  if not exists (select 1 from koinon_private.identity_issuer_audit
    where provider = 'firebase' and operation = 'UPDATE'
      and old_enabled = false and new_enabled = true) then
    raise exception 'issuer enablement was not audited';
  end if;

  perform set_config('request.jwt.claims',
    (claims || jsonb_build_object('aud', 'other-project'))::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'wrong Firebase audience resolved';
  end if;
  perform set_config('request.jwt.claims', claims::text, true);
  update koinon_private.identity_links set state = 'disabled'
  where provider = 'firebase' and subject = uuid_shaped_uid;
  if koinon_private.current_identity_id() is not null then
    raise exception 'disabled Firebase link resolved';
  end if;
  update koinon_private.identity_links set state = 'active'
  where provider = 'firebase' and subject = uuid_shaped_uid;
  update koinon_private.identities set state = 'suspended' where id = firebase_id;
  if koinon_private.current_identity_id() is not null then
    raise exception 'suspended Firebase identity resolved';
  end if;
  if has_table_privilege('authenticated', 'koinon_private.identity_issuer_audit', 'SELECT')
     or has_table_privilege('authenticated', 'koinon_private.identity_issuers', 'UPDATE') then
    raise exception 'private issuer configuration is exposed';
  end if;
  update koinon_private.identities set state = 'active' where id = firebase_id;
  perform set_config('request.jwt.claims', claims::text, true);
end;
$$;

set local role authenticated;
do $$
begin
  if (select count(*) from public.organizations) <> 0 then
    raise exception 'Firebase identity without membership saw an organization';
  end if;
end;
$$;
reset role;

-- Deletion and attempted UUID reuse are rolled back with this test transaction.
create temporary table auth01_user_backup on commit drop as
select * from auth.users
where id = current_setting('auth01.manager_a')::uuid;

do $$
declare
  manager_id uuid := current_setting('auth01.manager_a')::uuid;
  failed_constraint text;
  writable_columns text;
begin
  if (select count(*) from auth01_user_backup) <> 1 then
    raise exception 'missing synthetic account for lifecycle test';
  end if;
  delete from auth.users where id = manager_id;
  if not exists (select 1 from koinon_private.identity_links
    where provider = 'supabase' and subject = manager_id::text
      and state = 'disabled') then
    raise exception 'deleted Supabase link remained active';
  end if;
  if not exists (select 1 from koinon_private.identities
    where id = manager_id and state = 'deactivated') then
    raise exception 'orphaned identity remained active';
  end if;
  select string_agg(format('%I', attname), ', ' order by attnum)
    into writable_columns
  from pg_attribute
  where attrelid = 'auth.users'::regclass and attnum > 0
    and not attisdropped and attgenerated = '' and attidentity = '';
  begin
    execute format('insert into auth.users (%s) select %s from auth01_user_backup',
      writable_columns, writable_columns);
    raise exception 'reused auth.users UUID was accepted';
  exception when unique_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    if failed_constraint <> 'identities_pkey' then
      raise exception 'unexpected UUID reuse failure: %', failed_constraint;
    end if;
  end;
end;
$$;
rollback;
