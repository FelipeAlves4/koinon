-- AUTH-01B.3 checks in one rolled-back transaction. Injected claims are not
-- JWTs; the Firebase issuer is enabled only inside this transaction.
begin;
select set_config('auth01.manager_a', :'manager_a', false);
select set_config('auth01.manager_b', :'manager_b', false);
select set_config('auth01.collaborator', :'collaborator', false);
select set_config('auth01.platform_admin', :'platform_admin', false);

do $$
begin
  if has_function_privilege('anon', 'public.current_identity_id()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.current_identity_id()', 'EXECUTE') then
    raise exception 'current_identity_id is exposed beyond authenticated';
  end if;
end;
$$;

insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('firebase', 'https://securetoken.google.com/koinon-isolated-b3',
        'koinon-isolated-b3', true);

-- Synthetic Firebase links to existing identities, plus one without membership
-- and one deactivated.
insert into koinon_private.identities(id) values
  ('b3000000-0000-4000-8000-000000000001'),
  ('b3000000-0000-4000-8000-000000000002');
insert into koinon_private.identity_links
  (provider, issuer, subject, identity_id, verified_at)
select 'firebase', 'https://securetoken.google.com/koinon-isolated-b3', v.subject, v.id, now()
from (values
  ('b3-manager-a', current_setting('auth01.manager_a')::uuid),
  ('b3-manager-b', current_setting('auth01.manager_b')::uuid),
  ('b3-collaborator', current_setting('auth01.collaborator')::uuid),
  ('b3-admin', current_setting('auth01.platform_admin')::uuid),
  ('b3-pending', 'b3000000-0000-4000-8000-000000000001'::uuid),
  ('b3-disabled', 'b3000000-0000-4000-8000-000000000002'::uuid)) as v(subject, id);
update koinon_private.identities set state = 'deactivated'
where id = 'b3000000-0000-4000-8000-000000000002';

create function pg_temp.become(p_subject text, p_age interval default interval '1 minute')
returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_subject, 'role', 'authenticated',
    'iss', 'https://securetoken.google.com/koinon-isolated-b3',
    'aud', 'koinon-isolated-b3',
    'auth_time', extract(epoch from clock_timestamp() - p_age)::bigint)::text, true);
$$;
grant execute on function pg_temp.become(text, interval) to authenticated;

set local role authenticated;
do $$
declare
  -- Seed: manager A manages both tenants; manager B only the second one.
  org_one constant uuid := '11111111-1111-4111-8111-111111111111';
  org_two constant uuid := '22222222-2222-4222-8222-222222222222';
begin
  perform pg_temp.become('b3-manager-a');
  if public.current_identity_id() is distinct from current_setting('auth01.manager_a')::uuid
     or not exists (select 1 from public.people where organization_id = org_one) then
    raise exception 'manager A did not resolve';
  end if;

  perform pg_temp.become('b3-manager-b');
  if not exists (select 1 from public.organizations where id = org_two)
     or exists (select 1 from public.organizations where id = org_one)
     or exists (select 1 from public.people where organization_id = org_one) then
    raise exception 'tenant isolation failed for manager B';
  end if;

  perform pg_temp.become('b3-collaborator');
  if public.current_identity_id() is distinct from current_setting('auth01.collaborator')::uuid
     or exists (select 1 from public.platform_administrators) then
    raise exception 'collaborator resolution or privilege is wrong';
  end if;

  perform pg_temp.become('b3-admin');
  if not exists (select 1 from public.platform_administrators
                 where user_id = public.current_identity_id()) then
    raise exception 'administrator did not resolve';
  end if;

  perform pg_temp.become('b3-pending');
  if public.current_identity_id() is null
     or exists (select 1 from public.organization_memberships)
     or exists (select 1 from public.organizations)
     or exists (select 1 from public.people) then
    raise exception 'identity without membership sees tenant data';
  end if;

  perform pg_temp.become('b3-disabled');
  if public.current_identity_id() is not null
     or exists (select 1 from public.organizations) then
    raise exception 'deactivated identity still resolves';
  end if;

  perform pg_temp.become('b3-unknown');
  if public.current_identity_id() is not null then
    raise exception 'unknown subject resolved';
  end if;
end;
$$;
reset role;

-- AUTH-01C.1: maximum session age also applies to direct Data API calls.
set local role authenticated;
do $$
begin
  perform pg_temp.become('b3-manager-b', interval '11 hours');
  if public.current_identity_id() is null then
    raise exception 'session within the maximum age was denied';
  end if;
  perform pg_temp.become('b3-manager-b', interval '13 hours');
  if public.current_identity_id() is not null
     or exists (select 1 from public.organizations) then
    raise exception 'session older than the maximum age still reads data';
  end if;
  perform set_config('request.jwt.claims', json_build_object(
    'sub', 'b3-manager-b', 'role', 'authenticated',
    'iss', 'https://securetoken.google.com/koinon-isolated-b3',
    'aud', 'koinon-isolated-b3')::text, true);
  if public.current_identity_id() is not null then
    raise exception 'token without auth_time resolved';
  end if;
end;
$$;
reset role;

-- Global logout: earlier sign-ins stop resolving, a new sign-in works.
grant koinon_identity_broker to current_user;
set local role koinon_identity_broker;
do $$
declare
  r jsonb;
begin
  r := koinon_identity_broker.revoke_firebase_sessions(
    'https://securetoken.google.com/koinon-isolated-b3', 'b3-manager-b',
    'user_global_logout', gen_random_uuid());
  if r->>'status' <> 'sessions_revoked' then raise exception 'revoke sessions: %', r; end if;
end;
$$;
reset role;
set local role authenticated;
do $$
begin
  perform pg_temp.become('b3-manager-b');
  if public.current_identity_id() is not null
     or exists (select 1 from public.organizations) then
    raise exception 'previously issued token survived global logout';
  end if;
  perform pg_temp.become('b3-manager-b', interval '-5 seconds');
  if public.current_identity_id() is null then
    raise exception 'new sign-in after global logout was denied';
  end if;
end;
$$;
reset role;

-- A token issued before a registry revocation stops resolving immediately.
update koinon_private.identity_links set state = 'disabled'
where provider = 'firebase' and subject = 'b3-manager-a';
set local role authenticated;
do $$
begin
  perform pg_temp.become('b3-manager-a');
  if public.current_identity_id() is not null
     or exists (select 1 from public.organizations) then
    raise exception 'revoked link still grants access';
  end if;
end;
$$;
rollback;
