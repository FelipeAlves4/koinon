-- AUTH-01C.1: canonical Firebase session revocation and maximum age, enforced by
-- the resolver so that direct Data API calls obey them too. Additive; constant
-- defaults, so no table rewrite. Supabase resolution is unchanged.
alter table koinon_private.identity_links
  add column tokens_valid_after timestamptz;
alter table koinon_private.identity_issuers
  add column max_session_age interval not null default interval '12 hours'
    check (max_session_age between interval '10 minutes' and interval '14 days');

alter table koinon_private.identity_audit_events
  drop constraint identity_audit_events_event_check;
alter table koinon_private.identity_audit_events
  add constraint identity_audit_events_event_check check (event in (
    'firebase_provision', 'link_challenge', 'link_confirm', 'firebase_unlink',
    'firebase_revoke', 'identity_deactivate', 'firebase_sessions_revoke'));

create or replace function koinon_private.current_identity_id()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  claims jsonb := auth.jwt();
  v_subject text := claims ->> 'sub';
  v_provider text;
  v_max_age interval;
  v_auth_time timestamptz;
  resolved uuid;
begin
  if coalesce(claims ->> 'role', '') <> 'authenticated'
     or coalesce(claims ->> 'is_anonymous', 'false') = 'true'
     or v_subject is null or length(v_subject) not between 1 and 128 then
    return null;
  end if;

  select i.provider, i.max_session_age into v_provider, v_max_age
  from koinon_private.identity_issuers i
  where i.enabled and i.issuer = claims ->> 'iss'
    and i.audience = claims ->> 'aud'
    and i.provider in ('supabase', 'firebase');
  if v_provider is null then return null; end if;

  if v_provider = 'supabase' then
    if v_subject !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return null;
    end if;
    select l.identity_id into resolved
    from koinon_private.identity_links l
    join koinon_private.identities i on i.id = l.identity_id
    join auth.users u on u.id = l.identity_id
    where l.provider = 'supabase' and l.issuer = 'auth.users'
      and l.subject = v_subject and l.identity_id = v_subject::uuid
      and l.state = 'active' and i.state = 'active';
  else
    -- auth_time is the real sign-in and survives every token refresh.
    if coalesce(claims ->> 'auth_time', '') !~ '^[0-9]{1,11}$' then return null; end if;
    v_auth_time := to_timestamp((claims ->> 'auth_time')::bigint);
    if v_auth_time < now() - v_max_age or v_auth_time > now() + interval '1 minute' then
      return null;
    end if;
    select l.identity_id into resolved
    from koinon_private.identity_links l
    join koinon_private.identities i on i.id = l.identity_id
    where l.provider = 'firebase' and l.issuer = claims ->> 'iss'
      and l.subject = v_subject and l.state = 'active' and i.state = 'active'
      and (l.tokens_valid_after is null or v_auth_time > l.tokens_valid_after);
  end if;
  return resolved;
end;
$$;

-- Global logout (or operator action): every ID token whose sign-in happened up to
-- now stops resolving. The link stays active, so a new sign-in works.
create function koinon_identity_broker.revoke_firebase_sessions(
  p_issuer text, p_subject text, p_reason text, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_identity_id uuid;
begin
  if p_request_id is null or p_issuer is null or length(p_issuer) not between 1 and 512
     or p_subject is null or length(p_subject) not between 1 and 128
     or p_reason is null or p_reason !~ '^[a-z_]{1,48}$' then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  perform koinon_private.lock_firebase_subject(p_issuer, p_subject);
  update koinon_private.identity_links
  set tokens_valid_after = date_trunc('second', clock_timestamp())
  where provider = 'firebase' and issuer = p_issuer and subject = p_subject
  returning identity_id into v_identity_id;
  if v_identity_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  perform koinon_private.record_identity_event('firebase_sessions_revoke', 'success',
    p_reason, v_identity_id, 'firebase', p_issuer, p_subject, p_request_id);
  return jsonb_build_object('status', 'sessions_revoked');
end;
$$;
revoke all on function koinon_identity_broker.revoke_firebase_sessions(text, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  koinon_identity_broker.revoke_firebase_sessions(text, text, text, uuid)
  to koinon_identity_broker;
