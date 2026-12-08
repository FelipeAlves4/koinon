-- Transactional checks of SQL authorization only; injected claims are not JWTs.
begin;
select set_config('auth01.manager_a', :'manager_a', false);

do $$
declare
  canonical_fks integer;
begin
  select count(*) into canonical_fks
  from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and c.confrelid = 'koinon_private.identities'::regclass
    and c.convalidated;
  if canonical_fks <> 21 then
    raise exception 'expected 21 validated canonical FKs, got %', canonical_fks;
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
    'aud', 'koinon-isolated-e2e', 'role', 'authenticated');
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
end;
$$;
rollback;
