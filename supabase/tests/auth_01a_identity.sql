-- Run after auth_e2e_users.mjs with manager_a passed as a psql variable.
-- Transactional synthetic checks; this file changes no persistent state.
begin;
select set_config('auth01.manager_a', :'manager_a', false);
insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('supabase', 'http://127.0.0.1:54321/auth/v1', 'authenticated', true);

do $$
declare
  manager_id uuid := current_setting('auth01.manager_a')::uuid;
  other_id uuid := gen_random_uuid();
  claims jsonb;
begin
  if not exists (
    select 1 from koinon_private.identity_links
    where provider = 'supabase' and issuer = 'auth.users'
      and subject = manager_id::text and identity_id = manager_id
  ) then raise exception 'Supabase UUID was not preserved'; end if;
  if has_table_privilege('authenticated', 'koinon_private.identity_links', 'INSERT')
     or has_table_privilege('authenticated', 'koinon_private.identity_links', 'SELECT') then
    raise exception 'identity links are accessible to authenticated';
  end if;

  claims := jsonb_build_object(
    'sub', manager_id::text, 'iss', 'http://127.0.0.1:54321/auth/v1',
    'aud', 'authenticated', 'role', 'authenticated'
  );
  perform set_config('request.jwt.claims', claims::text, true);
  if koinon_private.current_identity_id() is distinct from manager_id then
    raise exception 'valid Supabase identity did not resolve: jwt=%, allowed=%, link=%',
      auth.jwt(),
      (select count(*) from koinon_private.identity_issuers
       where provider = 'supabase' and issuer = claims ->> 'iss'
         and audience = claims ->> 'aud' and enabled),
      (select count(*) from koinon_private.identity_links
       where provider = 'supabase' and subject = manager_id::text and state = 'active');
  end if;

  perform set_config('request.jwt.claims',
    (claims || jsonb_build_object('iss', 'https://securetoken.google.com/koinon-projeto'))::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'Firebase subject claimed a Supabase UUID';
  end if;
  perform set_config('request.jwt.claims',
    (claims || jsonb_build_object('aud', 'other-project'))::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'wrong audience resolved';
  end if;
  perform set_config('request.jwt.claims',
    (claims - 'role')::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'missing role resolved';
  end if;
  perform set_config('request.jwt.claims',
    (claims || jsonb_build_object('sub', other_id::text))::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'unknown identity resolved';
  end if;
  perform set_config('request.jwt.claims', claims::text, true);
  update koinon_private.identities set state = 'suspended' where id = manager_id;
  if koinon_private.current_identity_id() is not null then
    raise exception 'suspended identity resolved';
  end if;
  update koinon_private.identities set state = 'active' where id = manager_id;
  update koinon_private.identity_links set state = 'disabled'
  where provider = 'supabase' and subject = manager_id::text;
  if koinon_private.current_identity_id() is not null then
    raise exception 'disabled link resolved';
  end if;
  update koinon_private.identity_links set state = 'active'
  where provider = 'supabase' and subject = manager_id::text;
  perform set_config('request.jwt.claims',
    (claims || jsonb_build_object('is_anonymous', true))::text, true);
  if koinon_private.current_identity_id() is not null then
    raise exception 'anonymous token resolved';
  end if;
  perform set_config('request.jwt.claims', claims::text, true);

  insert into koinon_private.identities(id) values (other_id);
  insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
  values ('firebase', 'https://securetoken.google.com/koinon-projeto', 'synthetic-firebase', other_id, now());
  begin
    insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
    values ('firebase', 'https://securetoken.google.com/koinon-projeto', 'synthetic-firebase', manager_id, now());
    raise exception 'duplicate external identity was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
    values ('firebase', 'https://securetoken.google.com/koinon-projeto', 'another-firebase', other_id, now());
    raise exception 'two Firebase subjects linked to one identity';
  exception when unique_violation then null;
  end;
end;
$$;
rollback;
