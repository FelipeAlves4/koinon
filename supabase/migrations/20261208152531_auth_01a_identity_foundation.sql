-- AUTH-01A: private identity registry. Operational authorization remains on
-- Supabase Auth until every UUID reference and policy is migrated in AUTH-01B.
create table koinon_private.identities (
  id uuid primary key default gen_random_uuid(),
  state text not null default 'active' check (state in ('active', 'suspended', 'deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table koinon_private.identity_links (
  provider text not null check (provider in ('supabase', 'firebase')),
  issuer text not null check (length(issuer) between 1 and 512),
  subject text not null check (length(subject) between 1 and 128),
  identity_id uuid not null references koinon_private.identities(id) on delete restrict,
  state text not null default 'active' check (state in ('active', 'disabled')),
  verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (provider, issuer, subject),
  unique (provider, identity_id),
  check (provider <> 'supabase' or issuer = 'auth.users')
);
create index identity_links_identity_id_idx on koinon_private.identity_links(identity_id);

-- Issuers are configured per environment. No Firebase issuer is trusted by
-- this migration, and there is deliberately no public enrollment RPC.
create table koinon_private.identity_issuers (
  provider text not null check (provider in ('supabase', 'firebase')),
  issuer text not null,
  audience text not null,
  enabled boolean not null default false,
  primary key (provider, issuer)
);

alter table koinon_private.identities enable row level security;
alter table koinon_private.identity_links enable row level security;
alter table koinon_private.identity_issuers enable row level security;
revoke all on koinon_private.identities, koinon_private.identity_links,
  koinon_private.identity_issuers from public, anon, authenticated;

-- Keep existing Supabase UUIDs. Backfill is intentionally idempotent so a
-- disposable stack can verify it after synthetic accounts are created.
insert into koinon_private.identities(id)
select id from auth.users
on conflict (id) do nothing;
insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
select 'supabase', 'auth.users', id::text, id, now() from auth.users
on conflict (provider, issuer, subject) do nothing;

create function koinon_private.register_supabase_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into koinon_private.identities(id) values (new.id)
    on conflict (id) do nothing;
  insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
  values ('supabase', 'auth.users', new.id::text, new.id, now())
    on conflict (provider, issuer, subject) do nothing;
  return new;
end;
$$;
revoke all on function koinon_private.register_supabase_identity() from public, anon, authenticated;
create trigger koinon_register_supabase_identity
after insert on auth.users for each row
execute function koinon_private.register_supabase_identity();

-- Preview of the canonical resolver. It is safe for UUID-shaped Firebase UIDs:
-- the issuer must be explicitly trusted as Supabase before the subject is cast.
-- No operational policy invokes this function until AUTH-01B.
create function koinon_private.current_identity_id()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  claims jsonb := auth.jwt();
  v_subject text := claims ->> 'sub';
  resolved uuid;
begin
  raise notice 'AUTH-01A diagnostic: role_bad=%, anon=%, subject=%, uuid_format=%, allowed=%',
    claims ->> 'role' is distinct from 'authenticated',
    claims ->> 'is_anonymous' = 'true',
    v_subject,
    v_subject ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    (select count(*) from koinon_private.identity_issuers i
     where i.provider = 'supabase' and i.enabled
       and i.issuer = claims ->> 'iss' and i.audience = claims ->> 'aud');
  if claims ->> 'role' is distinct from 'authenticated'
     or claims ->> 'is_anonymous' = 'true'
     or v_subject is null
     or v_subject !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or not exists (
       select 1 from koinon_private.identity_issuers i
       where i.provider = 'supabase' and i.enabled
         and i.issuer = claims ->> 'iss'
         and i.audience = claims ->> 'aud'
     ) then
    return null;
  end if;

  raise notice 'AUTH-01A diagnostic: subject=%, identity_count=%, auth_count=%',
    v_subject,
    (select count(*) from koinon_private.identity_links l
     join koinon_private.identities i on i.id = l.identity_id
     where l.provider = 'supabase' and l.issuer = 'auth.users'
       and l.subject = v_subject and l.state = 'active' and i.state = 'active'),
    (select count(*) from auth.users u where u.id::text = v_subject);

  select l.identity_id into resolved
  from koinon_private.identity_links l
  join koinon_private.identities i on i.id = l.identity_id
  join auth.users u on u.id = l.identity_id
  where l.provider = 'supabase' and l.issuer = 'auth.users'
    and l.subject = v_subject and l.state = 'active' and i.state = 'active';
  return resolved;
end;
$$;
revoke all on function koinon_private.current_identity_id() from public, anon, authenticated;
grant execute on function koinon_private.current_identity_id() to authenticated;
