-- AUTH-01B.1: fail closed on account reuse, retain deletion history, and
-- resolve explicitly enabled Firebase issuers without casting their UIDs.
create table koinon_private.identity_issuer_audit (
  id bigint generated always as identity primary key,
  provider text not null,
  issuer text not null,
  old_audience text,
  new_audience text,
  old_enabled boolean,
  new_enabled boolean,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  database_actor text not null,
  occurred_at timestamptz not null default now()
);
alter table koinon_private.identity_issuer_audit enable row level security;
revoke all on koinon_private.identity_issuer_audit from public, anon, authenticated;
alter table koinon_private.identity_issuers
  add constraint identity_issuers_issuer_unique unique (issuer);

create function koinon_private.audit_identity_issuer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into koinon_private.identity_issuer_audit
      (provider, issuer, new_audience, new_enabled, operation, database_actor)
    values (new.provider, new.issuer, new.audience, new.enabled, tg_op, session_user);
    return new;
  elsif tg_op = 'UPDATE' then
    insert into koinon_private.identity_issuer_audit
      (provider, issuer, old_audience, new_audience, old_enabled, new_enabled,
       operation, database_actor)
    values (new.provider, new.issuer, old.audience, new.audience,
            old.enabled, new.enabled, tg_op, session_user);
    return new;
  else
    insert into koinon_private.identity_issuer_audit
      (provider, issuer, old_audience, old_enabled, operation, database_actor)
    values (old.provider, old.issuer, old.audience, old.enabled, tg_op, session_user);
    return old;
  end if;
end;
$$;
revoke all on function koinon_private.audit_identity_issuer() from public, anon, authenticated;
create trigger koinon_audit_identity_issuer
after insert or update or delete on koinon_private.identity_issuers
for each row execute function koinon_private.audit_identity_issuer();

-- A reused auth.users UUID is never silently attached to an existing identity.
create or replace function koinon_private.register_supabase_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into koinon_private.identities(id) values (new.id);
  insert into koinon_private.identity_links
    (provider, issuer, subject, identity_id, verified_at)
  values ('supabase', 'auth.users', new.id::text, new.id, now());
  return new;
end;
$$;

-- Keep the canonical row and links for historical FKs and audit. A second
-- active provider link remains usable; otherwise the identity is deactivated.
create function koinon_private.retire_supabase_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update koinon_private.identity_links
  set state = 'disabled'
  where provider = 'supabase' and issuer = 'auth.users'
    and subject = old.id::text and identity_id = old.id;
  update koinon_private.identities i
  set state = 'deactivated', updated_at = now()
  where i.id = old.id and not exists (
    select 1 from koinon_private.identity_links l
    where l.identity_id = i.id and l.state = 'active'
  );
  return old;
end;
$$;
revoke all on function koinon_private.retire_supabase_identity() from public, anon, authenticated;
create trigger koinon_retire_supabase_identity
after delete on auth.users for each row
execute function koinon_private.retire_supabase_identity();

create or replace function koinon_private.current_identity_id()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  claims jsonb := auth.jwt();
  v_subject text := claims ->> 'sub';
  v_provider text;
  resolved uuid;
begin
  if coalesce(claims ->> 'role', '') <> 'authenticated'
     or coalesce(claims ->> 'is_anonymous', 'false') = 'true'
     or v_subject is null or length(v_subject) not between 1 and 128 then
    return null;
  end if;

  select i.provider into v_provider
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
    select l.identity_id into resolved
    from koinon_private.identity_links l
    join koinon_private.identities i on i.id = l.identity_id
    where l.provider = 'firebase' and l.issuer = claims ->> 'iss'
      and l.subject = v_subject and l.state = 'active' and i.state = 'active';
  end if;
  return resolved;
end;
$$;
