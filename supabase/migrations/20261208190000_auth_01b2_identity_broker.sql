-- AUTH-01B.2: least-privilege identity broker for Firebase provisioning and
-- verified account linking. Additive only. No issuer is enabled here, no client
-- role receives access, and no membership or administrative role is granted.
do $$
declare
  existing record;
begin
  select rolsuper, rolbypassrls, rolcanlogin, rolcreaterole, rolcreatedb, rolreplication
    into existing
  from pg_catalog.pg_roles where rolname = 'koinon_identity_broker';
  if not found then
    create role koinon_identity_broker
      nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  elsif existing.rolsuper or existing.rolbypassrls or existing.rolcanlogin
     or existing.rolcreaterole or existing.rolcreatedb or existing.rolreplication then
    raise exception 'koinon_identity_broker exists with unsafe attributes';
  end if;
end;
$$;

-- Only the broker group can resolve this schema. Trusted backends connect with
-- a separate operator-created login role that is a member of the group.
create schema koinon_identity_broker;
revoke all on schema koinon_identity_broker from public;
grant usage on schema koinon_identity_broker to koinon_identity_broker;

create table koinon_private.identity_audit_events (
  id bigint generated always as identity primary key,
  event text not null check (event in (
    'firebase_provision', 'link_challenge', 'link_confirm', 'firebase_unlink',
    'firebase_revoke', 'identity_deactivate')),
  outcome text not null check (outcome in ('success', 'denied')),
  reason text check (reason is null or reason ~ '^[a-z_]{1,48}$'),
  identity_id uuid references koinon_private.identities(id) on delete restrict,
  provider text check (provider is null or provider in ('supabase', 'firebase')),
  issuer text check (issuer is null or length(issuer) between 1 and 512),
  -- The subject is stored only as a digest; tokens and nonces are never stored.
  subject_sha256 bytea check (subject_sha256 is null or octet_length(subject_sha256) = 32),
  request_id uuid,
  database_actor text not null default session_user,
  occurred_at timestamptz not null default now()
);
create index identity_audit_events_identity_idx
  on koinon_private.identity_audit_events(identity_id, occurred_at desc);

create table koinon_private.identity_link_challenges (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references koinon_private.identities(id) on delete restrict,
  provider text not null default 'firebase' check (provider = 'firebase'),
  issuer text not null check (length(issuer) between 1 and 512),
  subject text not null check (length(subject) between 1 and 128),
  nonce_sha256 bytea not null unique check (octet_length(nonce_sha256) = 32),
  session_sha256 bytea not null check (octet_length(session_sha256) = 32),
  state text not null default 'pending'
    check (state in ('pending', 'consumed', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '10 minutes'),
  check ((state = 'pending') = (closed_at is null))
);
create unique index identity_link_challenges_one_pending_idx
  on koinon_private.identity_link_challenges(identity_id) where state = 'pending';
create index identity_link_challenges_rate_idx
  on koinon_private.identity_link_challenges(identity_id, created_at desc);

alter table koinon_private.identity_audit_events enable row level security;
alter table koinon_private.identity_link_challenges enable row level security;
revoke all on koinon_private.identity_audit_events, koinon_private.identity_link_challenges
  from public, anon, authenticated, service_role;

create function koinon_private.prevent_identity_audit_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'identity audit events are append-only';
end;
$$;
revoke all on function koinon_private.prevent_identity_audit_mutation()
  from public, anon, authenticated, service_role;
create trigger koinon_identity_audit_append_only
before update or delete on koinon_private.identity_audit_events
for each row execute function koinon_private.prevent_identity_audit_mutation();

create function koinon_private.identity_subject_sha256(p_subject text)
returns bytea language sql immutable set search_path = '' as $$
  select extensions.digest(pg_catalog.convert_to(p_subject, 'UTF8'), 'sha256')
$$;

create function koinon_private.record_identity_event(
  p_event text, p_outcome text, p_reason text, p_identity_id uuid,
  p_provider text, p_issuer text, p_subject text, p_request_id uuid
) returns void language sql security definer set search_path = '' as $$
  insert into koinon_private.identity_audit_events
    (event, outcome, reason, identity_id, provider, issuer, subject_sha256, request_id)
  values (p_event, p_outcome, p_reason, p_identity_id, p_provider, p_issuer,
    case when p_subject is null then null
      else koinon_private.identity_subject_sha256(p_subject) end,
    p_request_id)
$$;

-- A Firebase issuer must be configured by an operator (it may stay disabled for
-- the Data API) and its audience must be the exact project id.
create function koinon_private.is_configured_firebase_issuer(p_issuer text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_issuer ~ '^https://securetoken\.google\.com/[a-z][a-z0-9-]{4,28}[a-z0-9]$', false)
    and exists (
      select 1 from koinon_private.identity_issuers i
      where i.provider = 'firebase' and i.issuer = p_issuer
        and i.audience = substr(p_issuer, length('https://securetoken.google.com/') + 1))
$$;

create function koinon_private.is_recent_authentication(p_auth_time timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select p_auth_time is not null
    and p_auth_time <= pg_catalog.now() + interval '1 minute'
    and p_auth_time >= pg_catalog.now() - interval '10 minutes'
$$;

create function koinon_private.lock_firebase_subject(p_issuer text, p_subject text)
returns void language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('koinon.identity.firebase:' || p_issuer || ':' || p_subject, 0))
$$;

-- An identity is linkable only with an active Supabase account and link.
create function koinon_private.is_active_supabase_identity(p_identity_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from koinon_private.identities i
    join koinon_private.identity_links l on l.identity_id = i.id
    join auth.users u on u.id = i.id
    where i.id = p_identity_id and i.state = 'active'
      and l.provider = 'supabase' and l.issuer = 'auth.users'
      and l.subject = p_identity_id::text and l.state = 'active')
$$;

revoke all on function koinon_private.identity_subject_sha256(text),
  koinon_private.record_identity_event(text, text, text, uuid, text, text, text, uuid),
  koinon_private.is_configured_firebase_issuer(text),
  koinon_private.is_recent_authentication(timestamptz),
  koinon_private.lock_firebase_subject(text, text),
  koinon_private.is_active_supabase_identity(uuid)
  from public, anon, authenticated, service_role;

-- Pending challenges die with the identity or with any link that is disabled.
create function koinon_private.cancel_challenges_for_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.state <> 'active' then
    update koinon_private.identity_link_challenges
    set state = 'cancelled', closed_at = now()
    where identity_id = new.id and state = 'pending';
  end if;
  return new;
end;
$$;
create function koinon_private.cancel_challenges_for_link()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.state <> 'active' then
    update koinon_private.identity_link_challenges
    set state = 'cancelled', closed_at = now()
    where identity_id = new.identity_id and state = 'pending';
  end if;
  return new;
end;
$$;
revoke all on function koinon_private.cancel_challenges_for_identity(),
  koinon_private.cancel_challenges_for_link()
  from public, anon, authenticated, service_role;
create trigger koinon_cancel_challenges_for_identity
after update of state on koinon_private.identities
for each row when (new.state is distinct from old.state)
execute function koinon_private.cancel_challenges_for_identity();
create trigger koinon_cancel_challenges_for_link
after update of state on koinon_private.identity_links
for each row when (new.state is distinct from old.state)
execute function koinon_private.cancel_challenges_for_link();

-- Provisioning is idempotent per (issuer, subject): the first verified call
-- creates a new random UUID with no membership; later calls return 'existing'.
-- Disabled links or inactive identities are never resurrected.
create function koinon_identity_broker.provision_firebase_identity(
  p_issuer text, p_subject text, p_auth_time timestamptz, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_identity_id uuid;
  v_link_state text;
  v_identity_state text;
begin
  if p_request_id is null or p_subject is null or length(p_subject) not between 1 and 128
     or not koinon_private.is_configured_firebase_issuer(p_issuer) then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if not koinon_private.is_recent_authentication(p_auth_time) then
    perform koinon_private.record_identity_event('firebase_provision', 'denied',
      'stale_authentication', null, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'stale_authentication');
  end if;

  perform koinon_private.lock_firebase_subject(p_issuer, p_subject);
  select l.identity_id, l.state, i.state
    into v_identity_id, v_link_state, v_identity_state
  from koinon_private.identity_links l
  join koinon_private.identities i on i.id = l.identity_id
  where l.provider = 'firebase' and l.issuer = p_issuer and l.subject = p_subject
  for update of l, i;
  if found then
    if v_link_state = 'active' and v_identity_state = 'active' then
      perform koinon_private.record_identity_event('firebase_provision', 'success',
        'already_provisioned', v_identity_id, 'firebase', p_issuer, p_subject, p_request_id);
      return jsonb_build_object('status', 'existing');
    end if;
    perform koinon_private.record_identity_event('firebase_provision', 'denied',
      'inactive_identity', v_identity_id, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'inactive');
  end if;

  insert into koinon_private.identities default values returning id into v_identity_id;
  insert into koinon_private.identity_links
    (provider, issuer, subject, identity_id, verified_at)
  values ('firebase', p_issuer, p_subject, v_identity_id, now());
  perform koinon_private.record_identity_event('firebase_provision', 'success', null,
    v_identity_id, 'firebase', p_issuer, p_subject, p_request_id);
  return jsonb_build_object('status', 'provisioned');
end;
$$;

-- Step 1 of linking. The caller has verified both tokens; this re-checks
-- recency, account state and conflicts, then stores only digests.
create function koinon_identity_broker.start_firebase_link(
  p_supabase_subject uuid, p_session_sha256 bytea, p_supabase_auth_time timestamptz,
  p_issuer text, p_subject text, p_firebase_auth_time timestamptz,
  p_nonce_sha256 bytea, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_challenge_id uuid;
  v_expires_at timestamptz := now() + interval '5 minutes';
begin
  if p_request_id is null or p_supabase_subject is null
     or p_session_sha256 is null or octet_length(p_session_sha256) <> 32
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_subject is null or length(p_subject) not between 1 and 128
     or not koinon_private.is_configured_firebase_issuer(p_issuer) then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if not koinon_private.is_recent_authentication(p_supabase_auth_time)
     or not koinon_private.is_recent_authentication(p_firebase_auth_time) then
    perform koinon_private.record_identity_event('link_challenge', 'denied',
      'stale_authentication', null, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'stale_authentication');
  end if;

  -- Lock order everywhere: Firebase subject, then canonical identity row.
  perform koinon_private.lock_firebase_subject(p_issuer, p_subject);
  perform 1 from koinon_private.identities where id = p_supabase_subject for update;
  if not koinon_private.is_active_supabase_identity(p_supabase_subject) then
    perform koinon_private.record_identity_event('link_challenge', 'denied',
      'inactive_identity', null, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'inactive');
  end if;
  if exists (select 1 from koinon_private.identity_links l
      where l.provider = 'firebase' and l.issuer = p_issuer and l.subject = p_subject) then
    perform koinon_private.record_identity_event('link_challenge', 'denied',
      'firebase_subject_in_use', p_supabase_subject, 'firebase', p_issuer, p_subject,
      p_request_id);
    return jsonb_build_object('status', 'conflict');
  end if;
  if exists (select 1 from koinon_private.identity_links l
      where l.provider = 'firebase' and l.identity_id = p_supabase_subject) then
    perform koinon_private.record_identity_event('link_challenge', 'denied',
      'identity_has_firebase_link', p_supabase_subject, 'firebase', p_issuer, p_subject,
      p_request_id);
    return jsonb_build_object('status', 'conflict');
  end if;
  if (select count(*) from koinon_private.identity_link_challenges c
      where c.identity_id = p_supabase_subject
        and c.created_at > now() - interval '1 hour') >= 5 then
    perform koinon_private.record_identity_event('link_challenge', 'denied',
      'rate_limited', p_supabase_subject, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'rate_limited');
  end if;

  update koinon_private.identity_link_challenges
  set state = 'cancelled', closed_at = now()
  where identity_id = p_supabase_subject and state = 'pending';
  insert into koinon_private.identity_link_challenges
    (identity_id, issuer, subject, nonce_sha256, session_sha256, expires_at)
  values (p_supabase_subject, p_issuer, p_subject, p_nonce_sha256, p_session_sha256,
    v_expires_at)
  returning id into v_challenge_id;
  perform koinon_private.record_identity_event('link_challenge', 'success', null,
    p_supabase_subject, 'firebase', p_issuer, p_subject, p_request_id);
  return jsonb_build_object('status', 'pending', 'challenge_id', v_challenge_id,
    'expires_at', v_expires_at);
end;
$$;

-- Step 2: explicit confirmation consumes the single-use challenge. Any reuse,
-- expiry or binding mismatch is denied; a wrong nonce from the bound session
-- burns the challenge.
create function koinon_identity_broker.confirm_firebase_link(
  p_challenge_id uuid, p_nonce_sha256 bytea,
  p_supabase_subject uuid, p_session_sha256 bytea, p_supabase_auth_time timestamptz,
  p_issuer text, p_subject text, p_firebase_auth_time timestamptz, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_challenge koinon_private.identity_link_challenges%rowtype;
  v_reason text;
begin
  if p_request_id is null or p_challenge_id is null or p_supabase_subject is null
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_session_sha256 is null or octet_length(p_session_sha256) <> 32
     or p_subject is null or length(p_subject) not between 1 and 128
     or not koinon_private.is_configured_firebase_issuer(p_issuer) then
    return jsonb_build_object('status', 'invalid_request');
  end if;

  perform koinon_private.lock_firebase_subject(p_issuer, p_subject);
  select * into v_challenge from koinon_private.identity_link_challenges
  where id = p_challenge_id for update;
  if not found or v_challenge.state <> 'pending' then
    perform koinon_private.record_identity_event('link_confirm', 'denied',
      'challenge_not_pending', v_challenge.identity_id, 'firebase', p_issuer, p_subject,
      p_request_id);
    return jsonb_build_object('status', 'invalid_challenge');
  end if;
  if v_challenge.identity_id <> p_supabase_subject
     or v_challenge.session_sha256 <> p_session_sha256
     or v_challenge.issuer <> p_issuer or v_challenge.subject <> p_subject then
    -- Not the bound session: deny without letting a third party burn it.
    perform koinon_private.record_identity_event('link_confirm', 'denied',
      'challenge_binding_mismatch', v_challenge.identity_id, 'firebase', p_issuer,
      p_subject, p_request_id);
    return jsonb_build_object('status', 'invalid_challenge');
  end if;
  if v_challenge.expires_at <= now() then
    update koinon_private.identity_link_challenges
    set state = 'expired', closed_at = now() where id = p_challenge_id;
    v_reason := 'challenge_expired';
  elsif v_challenge.nonce_sha256 <> p_nonce_sha256 then
    update koinon_private.identity_link_challenges
    set state = 'cancelled', closed_at = now() where id = p_challenge_id;
    v_reason := 'challenge_nonce_mismatch';
  end if;
  if v_reason is not null then
    perform koinon_private.record_identity_event('link_confirm', 'denied', v_reason,
      v_challenge.identity_id, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', 'invalid_challenge');
  end if;

  perform 1 from koinon_private.identities where id = p_supabase_subject for update;
  if not koinon_private.is_recent_authentication(p_supabase_auth_time)
     or not koinon_private.is_recent_authentication(p_firebase_auth_time) then
    v_reason := 'stale_authentication';
  elsif not koinon_private.is_active_supabase_identity(p_supabase_subject) then
    v_reason := 'inactive_identity';
  elsif exists (select 1 from koinon_private.identity_links l
      where (l.provider = 'firebase' and l.issuer = p_issuer and l.subject = p_subject)
         or (l.provider = 'firebase' and l.identity_id = p_supabase_subject)) then
    v_reason := 'link_conflict';
  end if;
  if v_reason is not null then
    update koinon_private.identity_link_challenges
    set state = 'cancelled', closed_at = now()
    where id = p_challenge_id and state = 'pending';
    perform koinon_private.record_identity_event('link_confirm', 'denied', v_reason,
      p_supabase_subject, 'firebase', p_issuer, p_subject, p_request_id);
    return jsonb_build_object('status', case v_reason
      when 'stale_authentication' then 'stale_authentication'
      when 'inactive_identity' then 'inactive'
      else 'conflict' end);
  end if;

  insert into koinon_private.identity_links
    (provider, issuer, subject, identity_id, verified_at)
  values ('firebase', p_issuer, p_subject, p_supabase_subject, now());
  update koinon_private.identity_link_challenges
  set state = 'consumed', closed_at = now() where id = p_challenge_id;
  perform koinon_private.record_identity_event('link_confirm', 'success', null,
    p_supabase_subject, 'firebase', p_issuer, p_subject, p_request_id);
  return jsonb_build_object('status', 'linked');
end;
$$;

-- Self-service unlink of the Firebase method from a Supabase-backed identity.
-- The Supabase link stays active, so this never removes the last method.
create function koinon_identity_broker.unlink_firebase_identity(
  p_supabase_subject uuid, p_supabase_auth_time timestamptz, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_issuer text;
  v_subject text;
begin
  if p_request_id is null or p_supabase_subject is null then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  select l.issuer, l.subject into v_issuer, v_subject
  from koinon_private.identity_links l
  where l.provider = 'firebase' and l.identity_id = p_supabase_subject and l.state = 'active';
  if not found then
    return jsonb_build_object('status', 'not_linked');
  end if;
  if not koinon_private.is_recent_authentication(p_supabase_auth_time) then
    perform koinon_private.record_identity_event('firebase_unlink', 'denied',
      'stale_authentication', p_supabase_subject, 'firebase', v_issuer, v_subject, p_request_id);
    return jsonb_build_object('status', 'stale_authentication');
  end if;
  perform koinon_private.lock_firebase_subject(v_issuer, v_subject);
  perform 1 from koinon_private.identities where id = p_supabase_subject for update;
  if not koinon_private.is_active_supabase_identity(p_supabase_subject) then
    perform koinon_private.record_identity_event('firebase_unlink', 'denied',
      'inactive_identity', p_supabase_subject, 'firebase', v_issuer, v_subject, p_request_id);
    return jsonb_build_object('status', 'inactive');
  end if;
  update koinon_private.identity_links set state = 'disabled'
  where provider = 'firebase' and issuer = v_issuer and subject = v_subject
    and identity_id = p_supabase_subject and state = 'active';
  if not found then
    return jsonb_build_object('status', 'not_linked');
  end if;
  perform koinon_private.record_identity_event('firebase_unlink', 'success', null,
    p_supabase_subject, 'firebase', v_issuer, v_subject, p_request_id);
  return jsonb_build_object('status', 'unlinked', 'issuer', v_issuer, 'subject', v_subject);
end;
$$;

-- Operator revocation of one Firebase account. The identity is deactivated when
-- no other active method remains. Idempotent so Firebase revocation can retry.
create function koinon_identity_broker.revoke_firebase_identity(
  p_issuer text, p_subject text, p_reason text, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_identity_id uuid;
  v_link_state text;
  v_deactivated boolean := false;
begin
  if p_request_id is null or p_issuer is null or length(p_issuer) not between 1 and 512
     or p_subject is null or length(p_subject) not between 1 and 128
     or p_reason is null or p_reason !~ '^[a-z_]{1,48}$' then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  perform koinon_private.lock_firebase_subject(p_issuer, p_subject);
  select l.identity_id, l.state into v_identity_id, v_link_state
  from koinon_private.identity_links l
  where l.provider = 'firebase' and l.issuer = p_issuer and l.subject = p_subject
  for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  perform 1 from koinon_private.identities where id = v_identity_id for update;
  update koinon_private.identity_links set state = 'disabled'
  where provider = 'firebase' and issuer = p_issuer and subject = p_subject
    and state = 'active';
  update koinon_private.identities i set state = 'deactivated', updated_at = now()
  where i.id = v_identity_id and i.state = 'active' and not exists (
    select 1 from koinon_private.identity_links l
    where l.identity_id = i.id and l.state = 'active');
  v_deactivated := found;
  perform koinon_private.record_identity_event('firebase_revoke', 'success', p_reason,
    v_identity_id, 'firebase', p_issuer, p_subject, p_request_id);
  return jsonb_build_object(
    'status', case when v_link_state = 'active' then 'revoked' else 'already_revoked' end,
    'identity_deactivated', v_deactivated);
end;
$$;

-- Operator deactivation of a canonical identity (every method stops resolving).
-- Returns the Firebase subjects so the backend can revoke their sessions.
create function koinon_identity_broker.deactivate_identity(
  p_identity_id uuid, p_reason text, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_firebase jsonb;
begin
  if p_request_id is null or p_identity_id is null
     or p_reason is null or p_reason !~ '^[a-z_]{1,48}$' then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  select state into v_state from koinon_private.identities
  where id = p_identity_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update koinon_private.identities set state = 'deactivated', updated_at = now()
  where id = p_identity_id and state <> 'deactivated';
  select coalesce(jsonb_agg(jsonb_build_object('issuer', l.issuer, 'subject', l.subject)
      order by l.issuer, l.subject), '[]'::jsonb)
    into v_firebase
  from koinon_private.identity_links l
  where l.identity_id = p_identity_id and l.provider = 'firebase';
  perform koinon_private.record_identity_event('identity_deactivate', 'success', p_reason,
    p_identity_id, null, null, null, p_request_id);
  return jsonb_build_object(
    'status', case when v_state = 'deactivated' then 'already_deactivated' else 'deactivated' end,
    'firebase_accounts', v_firebase);
end;
$$;

revoke all on all functions in schema koinon_identity_broker
  from public, anon, authenticated, service_role;
grant execute on function
  koinon_identity_broker.provision_firebase_identity(text, text, timestamptz, uuid),
  koinon_identity_broker.start_firebase_link(uuid, bytea, timestamptz, text, text,
    timestamptz, bytea, uuid),
  koinon_identity_broker.confirm_firebase_link(uuid, bytea, uuid, bytea, timestamptz,
    text, text, timestamptz, uuid),
  koinon_identity_broker.unlink_firebase_identity(uuid, timestamptz, uuid),
  koinon_identity_broker.revoke_firebase_identity(text, text, text, uuid),
  koinon_identity_broker.deactivate_identity(uuid, text, uuid)
  to koinon_identity_broker;
