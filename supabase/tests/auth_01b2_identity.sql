-- AUTH-01B.2 broker checks in one rolled-back transaction. Injected claims are
-- not JWTs; the Firebase issuer is enabled only inside this transaction.
begin;
-- Lets the test owner SET ROLE to the broker; rolled back with the test.
grant koinon_identity_broker to current_user;
select set_config('auth01.manager_a', :'manager_a', false);
select set_config('auth01.manager_b', :'manager_b', false);
select set_config('auth01.collaborator', :'collaborator', false);
select set_config('auth01.platform_admin', :'platform_admin', false);
select set_config('auth01.memberships',
  (select count(*) from public.organization_memberships)::text, false);
select set_config('auth01.administrators',
  (select count(*) from public.platform_administrators)::text, false);

-- Privilege matrix: no client role, and not service_role, reaches the broker;
-- the broker reaches nothing but its functions.
do $$
declare
  fn record;
  client_role text;
begin
  if exists (select 1 from koinon_private.identity_issuers
             where provider = 'firebase' and enabled) then
    raise exception 'a Firebase issuer is enabled outside an operator action';
  end if;
  if exists (select 1 from pg_roles where rolname = 'koinon_identity_broker'
             and (rolsuper or rolbypassrls or rolcanlogin or rolcreaterole)) then
    raise exception 'broker role has unsafe attributes';
  end if;
  foreach client_role in array array['anon', 'authenticated', 'service_role'] loop
    if has_schema_privilege(client_role, 'koinon_identity_broker', 'USAGE') then
      raise exception '% can use the broker schema', client_role;
    end if;
    for fn in select p.oid, p.proname from pg_proc p
      where p.pronamespace = 'koinon_identity_broker'::regnamespace loop
      if has_function_privilege(client_role, fn.oid, 'EXECUTE') then
        raise exception '% can execute broker function %', client_role, fn.proname;
      end if;
    end loop;
    if has_table_privilege(client_role, 'koinon_private.identity_link_challenges', 'SELECT')
       or has_table_privilege(client_role, 'koinon_private.identity_audit_events', 'SELECT') then
      raise exception '% can read identity broker tables', client_role;
    end if;
  end loop;
  if (select count(*) from pg_proc p
      where p.pronamespace = 'koinon_identity_broker'::regnamespace
        and has_function_privilege('koinon_identity_broker', p.oid, 'EXECUTE')
        and p.prosecdef
        and 'search_path=""' = any(p.proconfig)) <> 7 then
    raise exception 'broker functions are not seven pinned SECURITY DEFINER functions';
  end if;
  if has_table_privilege('koinon_identity_broker', 'koinon_private.identities', 'SELECT')
     or has_table_privilege('koinon_identity_broker', 'koinon_private.identity_links', 'INSERT')
     or has_table_privilege('koinon_identity_broker', 'public.organization_memberships', 'INSERT')
     or has_schema_privilege('koinon_identity_broker', 'koinon_private', 'USAGE') then
    raise exception 'broker role has direct table access';
  end if;
end;
$$;

insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('supabase', 'http://127.0.0.1:54321/auth/v1', 'authenticated', true)
on conflict (provider, issuer) do update set enabled = excluded.enabled;
-- Operator configuration for B.2: the Firebase issuer exists but stays disabled.
insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('firebase', 'https://securetoken.google.com/koinon-isolated-e2e',
        'koinon-isolated-e2e', false)
on conflict (provider, issuer) do update set enabled = false;

set local role koinon_identity_broker;
do $$
declare
  iss constant text := 'https://securetoken.google.com/koinon-isolated-e2e';
  manager_a constant uuid := current_setting('auth01.manager_a')::uuid;
  manager_b constant uuid := current_setting('auth01.manager_b')::uuid;
  collaborator constant uuid := current_setting('auth01.collaborator')::uuid;
  session_a constant bytea := sha256('session-a'::bytea);
  session_b constant bytea := sha256('session-b'::bytea);
  r jsonb;
  challenge uuid;
begin
  begin
    perform 1 from koinon_private.identities limit 1;
    raise exception 'broker read the private registry directly';
  exception when insufficient_privilege then null;
  end;

  r := koinon_identity_broker.provision_firebase_identity(
    'https://securetoken.google.com/other-project', 'b2-standalone', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_request' then raise exception 'unknown issuer: %', r; end if;
  r := koinon_identity_broker.provision_firebase_identity(
    iss, 'b2-standalone', now() - interval '11 minutes', gen_random_uuid());
  if r->>'status' <> 'stale_authentication' then raise exception 'stale: %', r; end if;
  r := koinon_identity_broker.provision_firebase_identity(
    iss, 'b2-standalone', now(), gen_random_uuid());
  if r->>'status' <> 'provisioned' then raise exception 'provision: %', r; end if;
  r := koinon_identity_broker.provision_firebase_identity(
    iss, 'b2-standalone', now(), gen_random_uuid());
  if r->>'status' <> 'existing' then raise exception 'idempotency: %', r; end if;

  -- A standalone Firebase identity is never merged into a Supabase account.
  r := koinon_identity_broker.start_firebase_link(manager_a, session_a, now(),
    iss, 'b2-standalone', now(), sha256('nonce-x'::bytea), gen_random_uuid());
  if r->>'status' <> 'conflict' then raise exception 'standalone merge: %', r; end if;
  r := koinon_identity_broker.start_firebase_link(manager_a, session_a,
    now() - interval '11 minutes', iss, 'b2-link-a', now(), sha256('nonce-x'::bytea),
    gen_random_uuid());
  if r->>'status' <> 'stale_authentication' then raise exception 'stale link: %', r; end if;
  r := koinon_identity_broker.start_firebase_link(gen_random_uuid(), session_a, now(),
    iss, 'b2-link-a', now(), sha256('nonce-x'::bytea), gen_random_uuid());
  if r->>'status' <> 'inactive' then raise exception 'arbitrary UUID: %', r; end if;

  r := koinon_identity_broker.start_firebase_link(manager_a, session_a, now(),
    iss, 'b2-link-a', now(), sha256('nonce-a'::bytea), gen_random_uuid());
  if r->>'status' <> 'pending' then raise exception 'start: %', r; end if;
  challenge := (r->>'challenge_id')::uuid;
  -- Other session, other identity or other Firebase account: denied, not burned.
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-a'::bytea),
    manager_a, session_b, now(), iss, 'b2-link-a', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'session bind: %', r; end if;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-a'::bytea),
    manager_b, session_a, now(), iss, 'b2-link-a', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'identity bind: %', r; end if;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-a'::bytea),
    manager_a, session_a, now(), iss, 'b2-other', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'subject bind: %', r; end if;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-a'::bytea),
    manager_a, session_a, now(), iss, 'b2-link-a', now(), gen_random_uuid());
  if r->>'status' <> 'linked' then raise exception 'confirm: %', r; end if;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-a'::bytea),
    manager_a, session_a, now(), iss, 'b2-link-a', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'replay: %', r; end if;

  r := koinon_identity_broker.start_firebase_link(manager_a, session_a, now(),
    iss, 'b2-link-a2', now(), sha256('nonce-a2'::bytea), gen_random_uuid());
  if r->>'status' <> 'conflict' then raise exception 'second Firebase: %', r; end if;
  r := koinon_identity_broker.start_firebase_link(manager_b, session_b, now(),
    iss, 'b2-link-a', now(), sha256('nonce-b0'::bytea), gen_random_uuid());
  if r->>'status' <> 'conflict' then raise exception 'subject takeover: %', r; end if;

  -- A wrong nonce from the bound session burns the challenge.
  r := koinon_identity_broker.start_firebase_link(manager_b, session_b, now(),
    iss, 'b2-link-b', now(), sha256('nonce-b1'::bytea), gen_random_uuid());
  challenge := (r->>'challenge_id')::uuid;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('guess'::bytea),
    manager_b, session_b, now(), iss, 'b2-link-b', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'wrong nonce: %', r; end if;
  r := koinon_identity_broker.confirm_firebase_link(challenge, sha256('nonce-b1'::bytea),
    manager_b, session_b, now(), iss, 'b2-link-b', now(), gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'burned reuse: %', r; end if;
  r := koinon_identity_broker.start_firebase_link(manager_b, session_b, now(),
    iss, 'b2-link-b', now(), sha256('nonce-b2'::bytea), gen_random_uuid());
  r := koinon_identity_broker.confirm_firebase_link((r->>'challenge_id')::uuid,
    sha256('nonce-b2'::bytea), manager_b, session_b, now(), iss, 'b2-link-b', now(),
    gen_random_uuid());
  if r->>'status' <> 'linked' then raise exception 'confirm b: %', r; end if;

  r := koinon_identity_broker.start_firebase_link(collaborator, session_a, now(),
    iss, 'b2-expire', now(), sha256('nonce-e'::bytea), gen_random_uuid());
  perform set_config('auth01.expire_challenge', r->>'challenge_id', true);
end;
$$;
reset role;

-- Force expiry (only the test owner can do this), then confirm as the broker.
update koinon_private.identity_link_challenges
set created_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes'
where id = current_setting('auth01.expire_challenge')::uuid;
set local role koinon_identity_broker;
do $$
declare r jsonb;
begin
  r := koinon_identity_broker.confirm_firebase_link(
    current_setting('auth01.expire_challenge')::uuid, sha256('nonce-e'::bytea),
    current_setting('auth01.collaborator')::uuid, sha256('session-a'::bytea), now(),
    'https://securetoken.google.com/koinon-isolated-e2e', 'b2-expire', now(),
    gen_random_uuid());
  if r->>'status' <> 'invalid_challenge' then raise exception 'expired: %', r; end if;
end;
$$;
reset role;

-- Registry state, no automatic privilege, and audit without secrets.
do $$
declare
  iss constant text := 'https://securetoken.google.com/koinon-isolated-e2e';
  standalone uuid;
begin
  select identity_id into strict standalone from koinon_private.identity_links
  where provider = 'firebase' and issuer = iss and subject = 'b2-standalone';
  if standalone in (current_setting('auth01.manager_a')::uuid,
                    current_setting('auth01.manager_b')::uuid) then
    raise exception 'standalone identity reused a Supabase UUID';
  end if;
  if (select identity_id from koinon_private.identity_links
      where provider = 'firebase' and subject = 'b2-link-a')
      is distinct from current_setting('auth01.manager_a')::uuid
     or (select identity_id from koinon_private.identity_links
      where provider = 'firebase' and subject = 'b2-link-b')
      is distinct from current_setting('auth01.manager_b')::uuid then
    raise exception 'verified links resolved to the wrong identity';
  end if;
  if (select count(*) from public.organization_memberships)
       <> current_setting('auth01.memberships')::bigint
     or (select count(*) from public.platform_administrators)
       <> current_setting('auth01.administrators')::bigint then
    raise exception 'provisioning or linking granted membership or administration';
  end if;
  if (select state from koinon_private.identity_link_challenges
      where id = current_setting('auth01.expire_challenge')::uuid) <> 'expired' then
    raise exception 'expired challenge was not closed';
  end if;
  if not exists (select 1 from koinon_private.identity_audit_events
      where event = 'link_confirm' and outcome = 'success'
        and subject_sha256 = sha256('b2-link-a'::bytea)
        and database_actor is not null)
     or not exists (select 1 from koinon_private.identity_audit_events
      where event = 'link_confirm' and reason = 'challenge_nonce_mismatch')
     or not exists (select 1 from koinon_private.identity_audit_events
      where event = 'link_challenge' and reason = 'firebase_subject_in_use') then
    raise exception 'identity events were not audited';
  end if;
  if exists (select 1 from koinon_private.identity_audit_events a
      where a.reason like '%b2-%' or a.issuer like '%nonce%') then
    raise exception 'audit stored a subject or secret';
  end if;
  begin
    update koinon_private.identity_audit_events set reason = 'tampered';
    raise exception 'audit was mutable';
  exception when raise_exception then
    if sqlerrm <> 'identity audit events are append-only' then raise; end if;
  end;
end;
$$;

-- Tenant isolation through the canonical resolver with the issuer enabled only
-- in this transaction.
update koinon_private.identity_issuers set enabled = true
where issuer = 'https://securetoken.google.com/koinon-isolated-e2e';
select set_config('request.jwt.claims', jsonb_build_object('sub', 'b2-link-b',
  'iss', 'https://securetoken.google.com/koinon-isolated-e2e',
  'aud', 'koinon-isolated-e2e', 'role', 'authenticated',
  'auth_time', extract(epoch from now())::bigint)::text, true);
set local role authenticated;
do $$
begin
  if koinon_private.current_identity_id() is distinct from
     current_setting('auth01.manager_b')::uuid then
    raise exception 'linked Firebase account did not resolve to its Supabase UUID';
  end if;
  if (select array_agg(id::text order by id) from public.organizations)
     is distinct from array['22222222-2222-4222-8222-222222222222'] then
    raise exception 'linked Firebase account crossed organizations';
  end if;
end;
$$;
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', 'b2-standalone',
  'iss', 'https://securetoken.google.com/koinon-isolated-e2e',
  'aud', 'koinon-isolated-e2e', 'role', 'authenticated',
  'auth_time', extract(epoch from now())::bigint)::text, true);
set local role authenticated;
do $$
begin
  if koinon_private.current_identity_id() is null then
    raise exception 'standalone Firebase identity did not resolve';
  end if;
  if exists (select 1 from public.organizations)
     or exists (select 1 from public.organization_memberships) then
    raise exception 'standalone Firebase identity saw tenant data';
  end if;
end;
$$;
reset role;

-- Lifecycle: unlink, revocation and deactivation.
set local role koinon_identity_broker;
do $$
declare
  iss constant text := 'https://securetoken.google.com/koinon-isolated-e2e';
  r jsonb;
  i integer;
begin
  r := koinon_identity_broker.unlink_firebase_identity(
    current_setting('auth01.manager_b')::uuid, now() - interval '11 minutes',
    gen_random_uuid());
  if r->>'status' <> 'stale_authentication' then raise exception 'stale unlink: %', r; end if;
  r := koinon_identity_broker.unlink_firebase_identity(
    current_setting('auth01.manager_b')::uuid, now(), gen_random_uuid());
  if r->>'status' <> 'unlinked' or r->>'subject' <> 'b2-link-b' then
    raise exception 'unlink: %', r;
  end if;
  r := koinon_identity_broker.revoke_firebase_identity(iss, 'b2-standalone',
    'account_compromised', gen_random_uuid());
  if r->>'status' <> 'revoked' or (r->>'identity_deactivated')::boolean is not true then
    raise exception 'revoke: %', r;
  end if;
  r := koinon_identity_broker.revoke_firebase_identity(iss, 'b2-standalone',
    'account_compromised', gen_random_uuid());
  if r->>'status' <> 'already_revoked' then raise exception 'revoke retry: %', r; end if;
  r := koinon_identity_broker.provision_firebase_identity(
    iss, 'b2-standalone', now(), gen_random_uuid());
  if r->>'status' <> 'inactive' then raise exception 'revoked re-provision: %', r; end if;

  r := koinon_identity_broker.start_firebase_link(
    current_setting('auth01.collaborator')::uuid, sha256('session-c'::bytea), now(),
    iss, 'b2-pending', now(), sha256('nonce-p'::bytea), gen_random_uuid());
  r := koinon_identity_broker.deactivate_identity(
    current_setting('auth01.collaborator')::uuid, 'offboarded', gen_random_uuid());
  if r->>'status' <> 'deactivated' then raise exception 'deactivate: %', r; end if;
  r := koinon_identity_broker.start_firebase_link(
    current_setting('auth01.collaborator')::uuid, sha256('session-c'::bytea), now(),
    iss, 'b2-pending', now(), sha256('nonce-q'::bytea), gen_random_uuid());
  if r->>'status' <> 'inactive' then raise exception 'deactivated link: %', r; end if;

  for i in 1..5 loop
    r := koinon_identity_broker.start_firebase_link(
      current_setting('auth01.platform_admin')::uuid, sha256('session-p'::bytea), now(),
      iss, 'b2-rate-' || i, now(), sha256(('nonce-r' || i)::bytea), gen_random_uuid());
    if r->>'status' <> 'pending' then raise exception 'rate %: %', i, r; end if;
  end loop;
  r := koinon_identity_broker.start_firebase_link(
    current_setting('auth01.platform_admin')::uuid, sha256('session-p'::bytea), now(),
    iss, 'b2-rate-6', now(), sha256('nonce-r6'::bytea), gen_random_uuid());
  if r->>'status' <> 'rate_limited' then raise exception 'rate limit: %', r; end if;
end;
$$;
reset role;

do $$
begin
  if exists (select 1 from koinon_private.identity_link_challenges c
      join koinon_private.identities i on i.id = c.identity_id
      where c.state = 'pending' and i.state <> 'active') then
    raise exception 'pending challenge survived deactivation';
  end if;
  if (select count(*) from koinon_private.identity_link_challenges
      where identity_id = current_setting('auth01.platform_admin')::uuid
        and state = 'pending') <> 1 then
    raise exception 'more than one pending challenge per identity';
  end if;
end;
$$;

select set_config('request.jwt.claims', jsonb_build_object('sub', 'b2-link-b',
  'iss', 'https://securetoken.google.com/koinon-isolated-e2e',
  'aud', 'koinon-isolated-e2e', 'role', 'authenticated',
  'auth_time', extract(epoch from now())::bigint)::text, true);
set local role authenticated;
do $$
begin
  if koinon_private.current_identity_id() is not null then
    raise exception 'unlinked Firebase account still resolves';
  end if;
end;
$$;
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', 'b2-standalone',
  'iss', 'https://securetoken.google.com/koinon-isolated-e2e',
  'aud', 'koinon-isolated-e2e', 'role', 'authenticated',
  'auth_time', extract(epoch from now())::bigint)::text, true);
set local role authenticated;
do $$
begin
  if koinon_private.current_identity_id() is not null then
    raise exception 'revoked Firebase identity still resolves';
  end if;
end;
$$;
reset role;
-- Supabase sessions of unaffected accounts keep resolving (regression).
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', current_setting('auth01.manager_b'),
  'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated',
  'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  if koinon_private.current_identity_id() is distinct from
     current_setting('auth01.manager_b')::uuid then
    raise exception 'Supabase session stopped resolving after unlink';
  end if;
end;
$$;
reset role;
rollback;
